import { defineConfig, type Plugin } from 'vite';
import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  applyQuotaFailover,
  normalizeRouteMode,
  resolveLocalEscalationTarget,
  resolvePromptRoute,
  runLocalOllamaJob,
  type ResolvedRoute,
  type RouteMode,
} from './devPromptRouter.ts';
import {
  appendPromptUsageLog,
  createQuotaTracker,
  type PromptTokenUsage,
  type QuotaSnapshot,
} from './devQuota.ts';

const PROJECT_ROOT = path.resolve(import.meta.dirname);
const PUBLIC_ROOT = path.resolve(import.meta.dirname, 'public');

const IDLEWOOD_AGENT_PREAMBLE = [
  '[Idlewood Project Context]',
  '- Repo: Idlewood (Three.js + Vite + TypeScript medieval fantasy RPG overworld).',
  '- Read DESIGN.md for architecture and guardrails.',
  '- Single source of truth for world placement: world/worldLayout.json (do not overwrite unrelated entries).',
  '- Visual art style guide: docs/art-style.md (chunky faceted low-poly medieval PBR, matte weathered surfaces, 8-12 sided rounds, 3D rivets, Box3-grounded .glb decor).',
  '- Modular building standard: snap walls, openings, floors, and interiors to the 2.0m x 2.0m horizontal grid.',
  '- Build verification: whenever code changes are made, run `npm run build` (`tsc && vite build`) and ensure it passes cleanly before finishing.',
  '',
].join('\n');

const UPLOAD_DEST_BY_EXT: Record<string, { subdir: string; category: 'model' | 'texture' | 'audio' }> = {
  '.glb': { subdir: 'models/decor', category: 'model' },
  '.gltf': { subdir: 'models/decor', category: 'model' },
  '.png': { subdir: 'textures', category: 'texture' },
  '.jpg': { subdir: 'textures', category: 'texture' },
  '.jpeg': { subdir: 'textures', category: 'texture' },
  '.webp': { subdir: 'textures', category: 'texture' },
  '.mp3': { subdir: 'audio', category: 'audio' },
  '.wav': { subdir: 'audio', category: 'audio' },
  '.ogg': { subdir: 'audio', category: 'audio' },
};

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB dev asset limit

interface PromptJob {
  id: string;
  prompt: string;
  displayPrompt: string;
  selectionSummary?: string;
  attachmentPaths?: string[];
  routeMode: RouteMode;
  routeTarget: ResolvedRoute;
  executedBy?: ResolvedRoute;
  targetModel?: string;
  modelLabel?: string;
  routeReason?: string;
  fallbackReason?: string;
  status: 'queued' | 'running' | 'done' | 'error';
  queuedAt: number;
  startedAt?: number;
  finishedAt?: number;
  response?: string;
  conversationId?: string;
  continueSession?: boolean;
  resetConversation?: boolean;
  durationSeconds?: number;
  stderr?: string;
  error?: string;
  tokenUsage?: PromptTokenUsage;
  quotaBefore?: QuotaSnapshot | null;
}

const PROXY_AND_TUNNEL_HEADERS = [
  'cf-connecting-ip',
  'cf-ray',
  'cf-visitor',
  'cf-ipcountry',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-real-ip',
  'forwarded',
] as const;

function isStrictlyLocalRequest(req: IncomingMessage): boolean {
  const remote = req.socket.remoteAddress || '';
  const isLoopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
  if (!isLoopback) return false;

  for (const header of PROXY_AND_TUNNEL_HEADERS) {
    if (req.headers[header] !== undefined) {
      return false;
    }
  }

  const host = (req.headers.host || '').trim();
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)) {
    return false;
  }

  const origin = req.headers.origin;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const okHost =
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '::1' ||
        parsed.hostname === '[::1]';
      if (!okHost) return false;
    } catch {
      return false;
    }
  }

  const referer = req.headers.referer;
  if (referer) {
    try {
      const parsed = new URL(referer);
      const okHost =
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '::1' ||
        parsed.hostname === '[::1]';
      if (!okHost) return false;
    } catch {
      return false;
    }
  }

  return true;
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  if (res.writableEnded) return;
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readRequestBuffer(req: IncomingMessage, maxBytes = MAX_UPLOAD_BYTES): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error(`File exceeds max upload size (${Math.round(maxBytes / (1024 * 1024))} MB)`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sanitizeUploadFilename(rawName: string): { safeName: string; ext: string } | null {
  let decoded = rawName;
  try {
    decoded = decodeURIComponent(rawName);
  } catch {
    // Keep rawName if malformed URI sequence
  }
  const base = path.basename(decoded).trim();
  if (!base || base.startsWith('.')) return null;

  const ext = path.extname(base).toLowerCase();
  const stem = path
    .basename(base, path.extname(base))
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .replace(/\.+/g, '.')
    .replace(/^[-.]+|[-.]+$/g, '');

  if (!stem || !ext) return null;
  return { safeName: `${stem}${ext}`, ext };
}

function readRequestBody(req: IncomingMessage, maxBytes = 65536): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function resolveAgyBinary(): string {
  if (process.env.AGY_BIN) return process.env.AGY_BIN;
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const localAgy = path.join(process.env.LOCALAPPDATA, 'agy', 'bin', 'agy.exe');
    if (fs.existsSync(localAgy)) {
      return localAgy;
    }
  }
  return 'agy';
}

function extractTokenUsage(obj: Record<string, unknown>): PromptTokenUsage | undefined {
  const usageObj =
    (obj.usage as Record<string, unknown> | undefined) ??
    (obj.token_usage as Record<string, unknown> | undefined) ??
    (obj.tokenUsage as Record<string, unknown> | undefined) ??
    (obj.stats as Record<string, unknown> | undefined) ??
    obj;

  const num = (v: unknown): number | undefined =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined;

  const inputTokens =
    num(usageObj.input_tokens) ??
    num(usageObj.inputTokens) ??
    num(usageObj.prompt_tokens) ??
    num(usageObj.promptTokens);
  const outputTokens =
    num(usageObj.output_tokens) ??
    num(usageObj.outputTokens) ??
    num(usageObj.completion_tokens) ??
    num(usageObj.completionTokens);
  const totalTokens =
    num(usageObj.total_tokens) ??
    num(usageObj.totalTokens) ??
    (inputTokens !== undefined || outputTokens !== undefined
      ? (inputTokens ?? 0) + (outputTokens ?? 0)
      : undefined);

  if (inputTokens === undefined && outputTokens === undefined && totalTokens === undefined) {
    return undefined;
  }
  return { inputTokens, outputTokens, totalTokens };
}

function parseAgyJsonOutput(stdout: string): {
  response?: string;
  conversationId?: string;
  durationSeconds?: number;
  status?: string;
  tokenUsage?: PromptTokenUsage;
} | null {
  const trimmed = stdout.trim();
  if (!trimmed) return null;

  const tryParse = (candidate: string) => {
    try {
      const obj = JSON.parse(candidate) as Record<string, unknown>;
      if (obj && typeof obj === 'object') {
        const responseVal =
          obj.response ?? obj.result ?? obj.text ?? obj.output ?? obj.message ?? obj.content;
        const convVal =
          obj.conversation_id ?? obj.conversationId ?? obj.session_id ?? obj.sessionId;
        const durationVal = obj.duration_seconds ?? obj.durationSeconds;
        return {
          response: typeof responseVal === 'string' ? responseVal : undefined,
          conversationId: typeof convVal === 'string' ? convVal : undefined,
          durationSeconds: typeof durationVal === 'number' ? durationVal : undefined,
          status: typeof obj.status === 'string' ? obj.status : undefined,
          tokenUsage: extractTokenUsage(obj),
        };
      }
    } catch {
      return null;
    }
    return null;
  };

  const direct = tryParse(trimmed);
  if (direct) return direct;

  const lines = trimmed.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line.startsWith('{') || !line.endsWith('}')) continue;
    const parsedLine = tryParse(line);
    if (parsedLine && (parsedLine.response || parsedLine.conversationId)) {
      return parsedLine;
    }
  }

  const lastBrace = trimmed.lastIndexOf('\n{');
  if (lastBrace !== -1) {
    const sliced = tryParse(trimmed.slice(lastBrace + 1));
    if (sliced) return sliced;
  }
  const firstBrace = trimmed.indexOf('{');
  const endBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && endBrace > firstBrace) {
    const sliced = tryParse(trimmed.slice(firstBrace, endBrace + 1));
    if (sliced) return sliced;
  }

  return null;
}

function summarizeQuota(snapshot: QuotaSnapshot | null | undefined) {
  if (!snapshot || !snapshot.available) return null;
  return {
    gemini: snapshot.gemini,
    claude: snapshot.claude,
  };
}

/**
 * Dev-only Vite middleware bridging `POST /api/prompt`, `GET /api/prompt/status`,
 * `DELETE /api/prompt?id=<jobId>`, `GET /api/quota`, and `POST /api/upload` to
 * local Ollama + Antigravity CLI (`agy`) with strict FIFO queuing and usage logging.
 * Never included in production builds (`apply: 'serve'`).
 */
function agyPromptBridgePlugin(): Plugin {
  let activeJob: PromptJob | null = null;
  const pendingQueue: PromptJob[] = [];
  const completedJobs: PromptJob[] = [];
  let lastConversationId: string | undefined;
  let jobCounter = 0;

  const MAX_COMPLETED_HISTORY = 30;
  const quotaTracker = createQuotaTracker({
    resolveAgyBinary,
    projectRoot: PROJECT_ROOT,
    cacheTtlMs: 60_000,
    timeoutMs: 12_000,
  });

  const recordFinishedJob = (job: PromptJob) => {
    const logAfterQuota = (afterSnap: QuotaSnapshot | null) => {
      appendPromptUsageLog(PROJECT_ROOT, {
        timestamp: new Date(job.finishedAt ?? Date.now()).toISOString(),
        source: 'vite-bridge',
        jobId: job.id,
        status: job.status === 'done' ? 'done' : 'error',
        routeMode: job.routeMode,
        routeTarget: job.routeTarget,
        executedBy: job.executedBy,
        targetModel: job.targetModel,
        modelLabel: job.modelLabel,
        routeReason: job.routeReason,
        fallbackReason: job.fallbackReason,
        durationSeconds: job.durationSeconds,
        conversationId: job.conversationId,
        promptPreview: job.displayPrompt.slice(0, 180),
        error: job.error ? job.error.slice(0, 300) : undefined,
        tokenUsage: job.tokenUsage,
        quotaBefore: summarizeQuota(job.quotaBefore),
        quotaAfter: summarizeQuota(afterSnap),
      });
    };

    if (job.executedBy === 'gemini' || job.executedBy === 'claude') {
      quotaTracker.invalidateCache();
      void quotaTracker.getQuota(false).then(
        snap => logAfterQuota(snap),
        () => logAfterQuota(null)
      );
    } else {
      logAfterQuota(quotaTracker.getCachedSnapshot());
    }

    completedJobs.push(job);
    if (completedJobs.length > MAX_COMPLETED_HISTORY) {
      completedJobs.splice(0, completedJobs.length - MAX_COMPLETED_HISTORY);
    }
    activeJob = null;
    pumpQueue();
  };

  const executeWithAgy = (job: PromptJob) => {
    const cloudTier: 'gemini' | 'claude' = job.routeTarget === 'claude' ? 'claude' : 'gemini';
    job.routeTarget = cloudTier;
    job.executedBy = cloudTier;

    const agyBin = resolveAgyBinary();
    const args: string[] = [
      '--output-format',
      'json',
      '--mode',
      'auto',
      '--dangerously-skip-permissions',
      '--print-timeout',
      '0s',
    ];

    if (cloudTier === 'claude' && job.targetModel) {
      args.push('--model', job.targetModel);
    }

    let effectiveConvId: string | undefined;
    if (job.resetConversation) {
      lastConversationId = undefined;
    } else {
      effectiveConvId = job.conversationId?.trim() || lastConversationId;
      if (effectiveConvId) {
        args.push('--conversation', effectiveConvId);
      } else if (job.continueSession) {
        args.push('-c');
      }
    }
    const promptWithContext = job.prompt.includes('[Idlewood Project Context]')
      ? job.prompt
      : `${IDLEWOOD_AGENT_PREAMBLE}${job.prompt}`;
    args.push('-p', promptWithContext);

    const child = spawn(agyBin, args, {
      cwd: PROJECT_ROOT,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    });

    let stdout = '';
    let stderr = '';

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', err => {
      if (job.status !== 'running') return;
      job.status = 'error';
      job.finishedAt = Date.now();
      job.stderr = stderr.trim() || undefined;
      job.error = `Failed to launch agy CLI (${agyBin}): ${err.message}`;
      recordFinishedJob(job);
    });

    child.on('close', code => {
      if (job.status !== 'running') return;
      job.finishedAt = Date.now();
      const trimmedStderr = stderr.trim();
      const trimmedStdout = stdout.trim();
      job.stderr = trimmedStderr || undefined;

      const parsed = parseAgyJsonOutput(trimmedStdout);
      const agyReportedError = parsed?.status && parsed.status.toUpperCase() === 'ERROR';
      const resolvedConvId = parsed?.conversationId || effectiveConvId || undefined;
      if (resolvedConvId) {
        job.conversationId = resolvedConvId;
        lastConversationId = resolvedConvId;
      }

      if ((code !== 0 || agyReportedError) && !parsed?.response) {
        job.status = 'error';
        const parts: string[] = [];
        if (trimmedStderr) parts.push(`stderr: ${trimmedStderr}`);
        if (trimmedStdout) parts.push(`stdout: ${trimmedStdout}`);
        job.error = parts.join('\n') || `agy exited with status code ${code ?? 'unknown'}`;
        recordFinishedJob(job);
        return;
      }

      if (code !== 0 || agyReportedError) {
        job.status = 'error';
        job.error = trimmedStderr
          ? `${parsed?.response || 'agy reported an error'}\n\n[stderr]\n${trimmedStderr}`
          : parsed?.response || `agy exited with status code ${code ?? 'unknown'}`;
        recordFinishedJob(job);
        return;
      }

      job.status = 'done';
      job.response = parsed?.response?.trim() || trimmedStdout || 'Completed with no text output.';
      job.tokenUsage = parsed?.tokenUsage;
      job.durationSeconds =
        parsed?.durationSeconds ??
        Number(((job.finishedAt - (job.startedAt ?? job.queuedAt)) / 1000).toFixed(2));
      recordFinishedJob(job);
    });
  };

  const executeWithLocalThenFallback = async (job: PromptJob) => {
    try {
      const localResult = await runLocalOllamaJob({
        prompt: job.prompt,
        displayPrompt: job.displayPrompt,
        selectionSummary: job.selectionSummary,
        attachmentPaths: job.attachmentPaths,
        projectRoot: PROJECT_ROOT,
      });

      if (job.status !== 'running') return;

      if (localResult.ok) {
        job.status = 'done';
        job.executedBy = 'local';
        job.finishedAt = Date.now();
        job.response = localResult.response || 'Completed locally via Ollama.';
        job.tokenUsage = localResult.tokenUsage;
        job.durationSeconds = Number(
          ((job.finishedAt - (job.startedAt ?? job.queuedAt)) / 1000).toFixed(2)
        );
        recordFinishedJob(job);
        return;
      }

      const escalated = resolveLocalEscalationTarget(
        job.displayPrompt,
        quotaTracker.getCachedSnapshot()
      );
      const localReason = localResult.fallbackReason || 'Local Ollama unavailable';
      job.routeTarget = escalated.route;
      job.executedBy = escalated.route;
      job.targetModel = escalated.model;
      job.modelLabel = escalated.modelLabel;
      job.fallbackReason = escalated.quotaFailoverReason
        ? `${localReason} • ${escalated.quotaFailoverReason}`
        : `${localReason} -> escalated to ${escalated.route.toUpperCase()}`;
      executeWithAgy(job);
    } catch (err) {
      if (job.status !== 'running') return;
      const msg = err instanceof Error ? err.message : String(err);
      const escalated = resolveLocalEscalationTarget(
        job.displayPrompt,
        quotaTracker.getCachedSnapshot()
      );
      job.routeTarget = escalated.route;
      job.executedBy = escalated.route;
      job.targetModel = escalated.model;
      job.modelLabel = escalated.modelLabel;
      job.fallbackReason = escalated.quotaFailoverReason
        ? `Local router error (${msg}) • ${escalated.quotaFailoverReason}`
        : `Local router error (${msg}) -> escalated to ${escalated.route.toUpperCase()}`;
      executeWithAgy(job);
    }
  };

  const pumpQueue = () => {
    if (activeJob || pendingQueue.length === 0) return;

    const job = pendingQueue.shift()!;
    job.status = 'running';
    job.startedAt = Date.now();
    job.quotaBefore = quotaTracker.getCachedSnapshot();
    activeJob = job;

    if (job.routeTarget === 'local') {
      void executeWithLocalThenFallback(job);
      return;
    }

    if (job.routeMode === 'auto') {
      const checked = applyQuotaFailover(
        {
          route: job.routeTarget,
          model: job.targetModel,
          modelLabel: job.modelLabel,
          reason: job.routeReason || 'Auto route',
        },
        job.displayPrompt,
        quotaTracker.getCachedSnapshot(),
        true
      );
      if (checked.route !== job.routeTarget) {
        job.routeTarget = checked.route;
        job.targetModel = checked.model;
        job.modelLabel = checked.modelLabel;
        if (checked.quotaFailoverReason) {
          job.fallbackReason = checked.quotaFailoverReason;
        }
      }
    }

    executeWithAgy(job);
  };

  const toPublicJob = (job: PromptJob) => ({
    id: job.id,
    displayPrompt: job.displayPrompt,
    selectionSummary: job.selectionSummary,
    attachmentPaths: job.attachmentPaths,
    routeMode: job.routeMode,
    routeTarget: job.routeTarget,
    executedBy: job.executedBy,
    targetModel: job.targetModel,
    modelLabel: job.modelLabel,
    routeReason: job.routeReason,
    fallbackReason: job.fallbackReason,
    status: job.status,
    queuedAt: job.queuedAt,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    response: job.response,
    conversationId: job.conversationId,
    durationSeconds: job.durationSeconds,
    tokenUsage: job.tokenUsage,
    stderr: job.stderr,
    error: job.error,
  });

  return {
    name: 'idlewood-agy-prompt-bridge',
    apply: 'serve',
    configureServer(server) {
      // Warm the 60s quota cache non-blockingly at dev server startup
      void quotaTracker.getQuota(false);

      server.middlewares.use(async (req, res, next) => {
        const parsedUrl = new URL(req.url || '/', 'http://localhost');
        const urlPath = parsedUrl.pathname;
        if (
          urlPath !== '/api/prompt' &&
          urlPath !== '/api/prompt/status' &&
          urlPath !== '/api/upload' &&
          urlPath !== '/api/quota'
        ) {
          next();
          return;
        }

        // Strict local-only security gate
        if (!isStrictlyLocalRequest(req)) {
          sendJson(res, 403, {
            ok: false,
            error: 'Forbidden: Dev endpoints are restricted to localhost only.',
          });
          return;
        }

        if (urlPath === '/api/upload' && req.method === 'POST') {
          const headerName = req.headers['x-upload-filename'];
          const rawFilename = Array.isArray(headerName) ? headerName[0] : headerName || '';
          const sanitized = sanitizeUploadFilename(rawFilename);
          if (!sanitized) {
            sendJson(res, 400, { ok: false, error: 'Missing or invalid upload filename.' });
            return;
          }

          const routeInfo = UPLOAD_DEST_BY_EXT[sanitized.ext];
          if (!routeInfo) {
            sendJson(res, 400, {
              ok: false,
              error: `Unsupported file type "${sanitized.ext}". Supported: .glb, .gltf, .png, .jpg, .webp, .mp3, .wav, .ogg`,
            });
            return;
          }

          try {
            const fileBuffer = await readRequestBuffer(req, MAX_UPLOAD_BYTES);
            if (fileBuffer.length === 0) {
              sendJson(res, 400, { ok: false, error: 'Uploaded file is empty.' });
              return;
            }

            const targetDir = path.resolve(PUBLIC_ROOT, routeInfo.subdir);
            const destPath = path.resolve(targetDir, sanitized.safeName);
            if (!destPath.startsWith(targetDir + path.sep)) {
              sendJson(res, 400, { ok: false, error: 'Invalid upload destination path.' });
              return;
            }

            fs.mkdirSync(targetDir, { recursive: true });
            fs.writeFileSync(destPath, fileBuffer);

            const publicPath = `/${routeInfo.subdir}/${sanitized.safeName}`;
            const repoPath = `public/${routeInfo.subdir}/${sanitized.safeName}`;

            sendJson(res, 200, {
              ok: true,
              filename: sanitized.safeName,
              category: routeInfo.category,
              publicPath,
              repoPath,
              sizeBytes: fileBuffer.length,
            });
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Upload failed';
            sendJson(res, 500, { ok: false, error: msg });
          }
          return;
        }

        if (urlPath === '/api/quota' && req.method === 'GET') {
          const forceRefresh =
            parsedUrl.searchParams.get('refresh') === '1' ||
            parsedUrl.searchParams.get('refresh') === 'true';
          try {
            const snapshot = await quotaTracker.getQuota(forceRefresh);
            sendJson(res, 200, snapshot);
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Quota check failed';
            sendJson(res, 200, {
              ok: false,
              available: false,
              cached: false,
              fetchedAt: Date.now(),
              gemini: null,
              claude: null,
              groups: [],
              error: msg,
            });
          }
          return;
        }

        if (urlPath === '/api/prompt/status' && req.method === 'GET') {
          sendJson(res, 200, {
            ok: true,
            activeJob: activeJob ? toPublicJob(activeJob) : null,
            queue: pendingQueue.map(toPublicJob),
            completed: completedJobs.map(toPublicJob),
            lastConversationId: lastConversationId ?? null,
          });
          return;
        }

        if (urlPath === '/api/prompt' && req.method === 'DELETE') {
          const targetId = parsedUrl.searchParams.get('id')?.trim();
          if (!targetId) {
            sendJson(res, 400, { ok: false, error: 'Missing queued job id.' });
            return;
          }
          const idx = pendingQueue.findIndex(j => j.id === targetId);
          if (idx === -1) {
            sendJson(res, 404, { ok: false, error: 'Queued job not found or already started.' });
            return;
          }
          pendingQueue.splice(idx, 1);
          sendJson(res, 200, {
            ok: true,
            removedId: targetId,
            activeJob: activeJob ? toPublicJob(activeJob) : null,
            queue: pendingQueue.map(toPublicJob),
          });
          return;
        }

        if (urlPath === '/api/prompt' && req.method === 'POST') {
          let body: {
            prompt?: string;
            displayPrompt?: string;
            selectionSummary?: string;
            attachmentPaths?: string[];
            routeMode?: RouteMode;
            conversationId?: string;
            continueSession?: boolean;
            resetConversation?: boolean;
          };
          try {
            const raw = await readRequestBody(req);
            body = JSON.parse(raw) as typeof body;
          } catch {
            sendJson(res, 400, { ok: false, error: 'Invalid JSON request body.' });
            return;
          }

          const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
          if (!prompt) {
            sendJson(res, 400, { ok: false, error: 'Prompt cannot be empty.' });
            return;
          }

          const displayPrompt =
            typeof body.displayPrompt === 'string' && body.displayPrompt.trim()
              ? body.displayPrompt.trim()
              : prompt;

          const selectionSummary =
            typeof body.selectionSummary === 'string' ? body.selectionSummary : undefined;
          const attachmentPaths = Array.isArray(body.attachmentPaths)
            ? body.attachmentPaths.filter((p): p is string => typeof p === 'string')
            : undefined;
          const routeMode = normalizeRouteMode(body.routeMode);
          const cachedQuota = quotaTracker.getCachedSnapshot();
          if (!cachedQuota) {
            void quotaTracker.getQuota(false);
          }
          const routeDecision = resolvePromptRoute({
            routeMode,
            displayPrompt,
            selectionSummary,
            attachmentPaths,
            quotaSnapshot: cachedQuota,
          });

          const job: PromptJob = {
            id: `job-${Date.now()}-${++jobCounter}`,
            prompt,
            displayPrompt,
            selectionSummary,
            attachmentPaths,
            routeMode,
            routeTarget: routeDecision.route,
            targetModel: routeDecision.model,
            modelLabel: routeDecision.modelLabel,
            routeReason: routeDecision.reason,
            fallbackReason: routeDecision.quotaFailoverReason,
            status: 'queued',
            queuedAt: Date.now(),
            conversationId:
              typeof body.conversationId === 'string' && body.conversationId.trim()
                ? body.conversationId.trim()
                : undefined,
            continueSession: Boolean(body.continueSession),
            resetConversation: Boolean(body.resetConversation),
          };

          pendingQueue.push(job);
          pumpQueue();

          sendJson(res, 202, {
            ok: true,
            job: toPublicJob(job),
            activeJob: activeJob ? toPublicJob(activeJob) : null,
            queue: pendingQueue.map(toPublicJob),
            lastConversationId: lastConversationId ?? null,
          });
          return;
        }

        sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [agyPromptBridgePlugin()],
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  server: {
    port: 5173,
    strictPort: true,
    host: true,
    fs: {
      allow: [PROJECT_ROOT],
    },
  },
});
