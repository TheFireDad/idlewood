#!/usr/bin/env node
/**
 * Idlewood Headless Prompt Runner & Usage Logger
 *
 * Mirrors the headless `agy` + 3-tier routing + quota-aware failover workflow from
 * `vite.config.ts` / `devPromptRouter.ts` / `devQuota.ts`, runnable directly from the CLI.
 *
 * Usage:
 *   npm run prompt -- "Add a wooden bench near the Blacksmith forge"
 *   npm run prompt -- --route gemini --verify "Build a 2.0m modular bakery landmark"
 *   npm run prompt -- --server "Check the HUD spacing"
 *   npm run prompt -- --dry-run "Fix player collision clipping through the Inn door"
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchQuotaViaCli, resolveAgyBinary } from './check-quota.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

const LOW_QUOTA_THRESHOLD_PCT = 15;
const CLAUDE_SONNET_MODEL = process.env.CLAUDE_SONNET_MODEL || 'claude-sonnet-5-5-medium';
const CLAUDE_OPUS_MODEL = process.env.CLAUDE_OPUS_MODEL || 'claude-opus-5-5-high';
const DEV_SERVER_URL = process.env.IDLEWOOD_DEV_URL || 'http://localhost:5173';

const IDLEWOOD_CONTEXT_PREAMBLE = [
  '[Idlewood Project Context]',
  '- Tech stack: Three.js + Vite + TypeScript.',
  '- Read DESIGN.md for architecture and guardrails.',
  '- Single source of truth for world placement: world/worldLayout.json (do not overwrite unrelated layout entries).',
  '- Visual style guide: docs/art-style.md (chunky faceted low-poly medieval PBR, matte weathered surfaces, 8-12 sided rounds, 3D rivets, Box3-grounded .glb decor).',
  '- Modular building standard: snap building walls, openings, floors, and interiors to the 2.0m x 2.0m horizontal grid.',
  '- Verification: run `npm run build` (`tsc && vite build`) and ensure it passes cleanly before finishing.',
  '',
  '[Task]',
].join('\n');

const CLAUDE_HEAVY_PATTERNS = [
  /\b(architect(?:ure|ural)?|refactor\w*|restructur\w*|decoupl\w*|redesign|rewrite|state\s*machine|migrat\w*)\b/i,
  /\b(physics|collision|collider|colliders|clipping|clip\s+through|fall(?:ing)?\s+through|hitbox|aabb|capsule|raycaster|camera\s+occlu\w*)\b/i,
  /\b(race\s*condition|memory\s*leak|deadlock|root\s*cause|stubborn|multi[- ]?system\s+bug|crash(?:es|ing)?|freeze|infinite\s+loop|investigat\w*)\b/i,
  /\b(vite\.config|tsconfig|package\.json|build\s+pipeline)\b/i,
];

const CLAUDE_STANDARD_PATTERNS = [
  /\b(bug|bugs|broken|debug(?:ging)?|fix\s+(?:the|this|a|why)|doesn'?t\s+work|not\s+working|glitch(?:es|ing)?|flicker(?:ing)?|jitter(?:ing)?|error\s+in|exception)\b/i,
];

function printHelp() {
  console.log(
    [
      'Idlewood Headless Prompt Runner',
      '',
      'Usage:',
      '  npm run prompt -- [options] "<prompt text>"',
      '',
      'Options:',
      '  --route <mode>         auto | local | gemini | claude (default: auto)',
      '  --server               Enqueue via running Vite dev server (/api/prompt)',
      '  --direct               Run headless `agy -p` directly without Vite server',
      '  --conversation <id>    Continue a specific Antigravity conversation ID',
      '  -c, --continue         Continue the most recent conversation',
      '  --new                  Start a fresh conversation',
      '  --raw                  Do not prepend the Idlewood context preamble',
      '  --verify               Run `npm run build` after completion to verify build',
      '  --dry-run              Print resolved route, quota, and prompt without running',
      '  -h, --help             Show this help message',
    ].join('\n')
  );
}

function parseCliArgs(argv) {
  const opts = {
    routeMode: 'auto',
    preferServer: false,
    forceDirect: false,
    conversationId: undefined,
    continueSession: false,
    resetConversation: false,
    raw: false,
    verify: false,
    dryRun: false,
    help: false,
    promptParts: [],
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '--route' && argv[i + 1]) {
      opts.routeMode = argv[++i].toLowerCase();
    } else if (arg === '--server') {
      opts.preferServer = true;
    } else if (arg === '--direct') {
      opts.forceDirect = true;
    } else if (arg === '--conversation' && argv[i + 1]) {
      opts.conversationId = argv[++i];
    } else if (arg === '-c' || arg === '--continue') {
      opts.continueSession = true;
    } else if (arg === '--new') {
      opts.resetConversation = true;
    } else if (arg === '--raw') {
      opts.raw = true;
    } else if (arg === '--verify') {
      opts.verify = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else {
      opts.promptParts.push(arg);
    }
  }

  return opts;
}

function poolMin(pool) {
  if (!pool) return null;
  const vals = [pool.fiveHour, pool.weekly].filter(v => typeof v === 'number');
  return vals.length > 0 ? Math.min(...vals) : null;
}

function pickDirectRoute(routeMode, promptText, quota) {
  const isHeavy = CLAUDE_HEAVY_PATTERNS.some(r => r.test(promptText));
  const isBug = CLAUDE_STANDARD_PATTERNS.some(r => r.test(promptText));

  const claudePick = isHeavy
    ? { model: CLAUDE_OPUS_MODEL, modelLabel: 'Claude Opus 5.5' }
    : { model: CLAUDE_SONNET_MODEL, modelLabel: 'Claude Sonnet 5.5' };

  let decision;
  if (routeMode === 'claude') {
    decision = { route: 'claude', ...claudePick, reason: 'Manual CLAUDE override' };
  } else if (routeMode === 'gemini') {
    decision = { route: 'gemini', model: undefined, modelLabel: 'Gemini (default)', reason: 'Manual GEMINI override' };
  } else if (isHeavy) {
    decision = { route: 'claude', ...claudePick, reason: 'Heavy architecture/collision/debug task' };
  } else if (isBug) {
    decision = { route: 'claude', ...claudePick, reason: 'Bug investigation / fix' };
  } else {
    decision = { route: 'gemini', model: undefined, modelLabel: 'Gemini (default)', reason: 'General / feature task' };
  }

  if (routeMode === 'auto' && quota?.available) {
    const gMin = poolMin(quota.gemini);
    const cMin = poolMin(quota.claude);
    if (decision.route === 'gemini' && gMin !== null && gMin < LOW_QUOTA_THRESHOLD_PCT && (cMin === null || cMin >= LOW_QUOTA_THRESHOLD_PCT)) {
      return {
        route: 'claude',
        ...claudePick,
        reason: decision.reason,
        fallbackReason: `Gemini quota low (${gMin}% < ${LOW_QUOTA_THRESHOLD_PCT}%) -> routed to ${claudePick.modelLabel}`,
      };
    }
    if (decision.route === 'claude' && cMin !== null && cMin < LOW_QUOTA_THRESHOLD_PCT && (gMin === null || gMin >= LOW_QUOTA_THRESHOLD_PCT)) {
      return {
        route: 'gemini',
        model: undefined,
        modelLabel: 'Gemini (default)',
        reason: decision.reason,
        fallbackReason: `Claude quota low (${cMin}% < ${LOW_QUOTA_THRESHOLD_PCT}%) -> fell back to Gemini`,
      };
    }
  }

  return decision;
}

function parseAgyJson(stdout) {
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    const first = trimmed.indexOf('{');
    const last = trimmed.lastIndexOf('}');
    if (first !== -1 && last > first) {
      try {
        return JSON.parse(trimmed.slice(first, last + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function appendUsageLog(entry) {
  try {
    const logsDir = path.resolve(PROJECT_ROOT, 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    fs.appendFileSync(path.join(logsDir, 'prompt-usage.jsonl'), `${JSON.stringify(entry)}\n`, 'utf8');
  } catch {
    // Non-fatal
  }
}

function runNpmBuild() {
  return new Promise(resolve => {
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const child = spawn(npmCmd, ['run', 'build'], {
      cwd: PROJECT_ROOT,
      shell: false,
      stdio: 'inherit',
      env: { ...process.env },
    });
    child.on('error', err => resolve({ ok: false, code: 1, error: err.message }));
    child.on('close', code => resolve({ ok: code === 0, code: code ?? 1 }));
  });
}

async function isDevServerReachable() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`${DEV_SERVER_URL}/api/prompt/status`, { signal: controller.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

async function runViaDevServer(opts, fullPrompt, displayPrompt) {
  const enqueueRes = await fetch(`${DEV_SERVER_URL}/api/prompt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: fullPrompt,
      displayPrompt,
      routeMode: opts.routeMode,
      conversationId: opts.conversationId,
      continueSession: opts.continueSession,
      resetConversation: opts.resetConversation,
    }),
  });

  const enqueueData = await enqueueRes.json();
  if (!enqueueRes.ok || !enqueueData.ok) {
    throw new Error(enqueueData.error || `Failed to enqueue prompt (HTTP ${enqueueRes.status})`);
  }

  const jobId = enqueueData.job.id;
  console.log(
    `[server] Queued ${jobId} -> ${enqueueData.job.routeTarget.toUpperCase()} (${enqueueData.job.modelLabel || enqueueData.job.routeReason})`
  );

  while (true) {
    await new Promise(r => setTimeout(r, 1500));
    const statusRes = await fetch(`${DEV_SERVER_URL}/api/prompt/status`);
    if (!statusRes.ok) continue;
    const statusData = await statusRes.json();
    const finished = (statusData.completed || []).find(j => j.id === jobId);
    if (finished) {
      return finished;
    }
  }
}

function runDirectAgy(opts, fullPrompt, decision) {
  return new Promise(resolve => {
    const agyBin = resolveAgyBinary();
    const args = [
      '--output-format',
      'json',
      '--mode',
      'auto',
      '--dangerously-skip-permissions',
      '--print-timeout',
      '0s',
    ];

    if (decision.route === 'claude' && decision.model) {
      args.push('--model', decision.model);
    }
    if (!opts.resetConversation) {
      if (opts.conversationId) {
        args.push('--conversation', opts.conversationId);
      } else if (opts.continueSession) {
        args.push('-c');
      }
    }
    args.push('-p', fullPrompt);

    const startedAt = Date.now();
    const child = spawn(agyBin, args, {
      cwd: PROJECT_ROOT,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    });

    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', chunk => {
      stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', chunk => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', err => {
      resolve({
        status: 'error',
        error: `Failed to launch agy CLI (${agyBin}): ${err.message}`,
        durationSeconds: Number(((Date.now() - startedAt) / 1000).toFixed(2)),
      });
    });

    child.on('close', code => {
      const durationSeconds = Number(((Date.now() - startedAt) / 1000).toFixed(2));
      const parsed = parseAgyJson(stdout);
      const response =
        parsed?.response ?? parsed?.result ?? parsed?.text ?? parsed?.output ?? stdout.trim();
      const conversationId =
        parsed?.conversation_id ?? parsed?.conversationId ?? parsed?.session_id ?? opts.conversationId;
      const reportedError = typeof parsed?.status === 'string' && parsed.status.toUpperCase() === 'ERROR';

      if (code !== 0 || reportedError) {
        resolve({
          status: 'error',
          conversationId,
          durationSeconds: parsed?.duration_seconds ?? durationSeconds,
          error: stderr.trim() || response || `agy exited with code ${code ?? 'unknown'}`,
        });
        return;
      }

      resolve({
        status: 'done',
        conversationId,
        durationSeconds: parsed?.duration_seconds ?? durationSeconds,
        response: response || 'Completed with no text output.',
      });
    });
  });
}

const opts = parseCliArgs(process.argv.slice(2));
if (opts.help || opts.promptParts.length === 0) {
  printHelp();
  process.exit(opts.help ? 0 : 1);
}

const displayPrompt = opts.promptParts.join(' ').trim();
const fullPrompt = opts.raw ? displayPrompt : `${IDLEWOOD_CONTEXT_PREAMBLE}\n${displayPrompt}`;

const serverUp = !opts.forceDirect && (opts.preferServer || (await isDevServerReachable()));
if (opts.preferServer && !serverUp) {
  console.error(`[error] Vite dev server is not reachable at ${DEV_SERVER_URL}. Start it with start-dev.bat or npm run dev.`);
  process.exit(1);
}

if (opts.dryRun) {
  const quota = await fetchQuotaViaCli();
  const decision = pickDirectRoute(opts.routeMode, displayPrompt, quota);
  console.log(
    JSON.stringify(
      {
        mode: serverUp ? 'vite-bridge' : 'direct-agy',
        routeMode: opts.routeMode,
        decision,
        quota: quota.available ? { gemini: quota.gemini, claude: quota.claude } : { available: false, error: quota.error },
        verifyBuild: opts.verify,
        prompt: fullPrompt,
      },
      null,
      2
    )
  );
  process.exit(0);
}

if (serverUp) {
  const result = await runViaDevServer(opts, fullPrompt, displayPrompt);
  if (result.status === 'done') {
    console.log(result.response || 'Done.');
    if (result.conversationId) {
      console.log(`\n[conversation] ${result.conversationId} (${result.durationSeconds ?? '?'}s via ${result.executedBy || result.routeTarget})`);
    }
  } else {
    console.error(`[error] ${result.error || 'Prompt failed'}`);
    process.exit(1);
  }
} else {
  const quotaBefore = await fetchQuotaViaCli();
  const decision = pickDirectRoute(opts.routeMode, displayPrompt, quotaBefore);
  console.log(
    `[direct] Running via ${decision.route.toUpperCase()} (${decision.modelLabel})${decision.fallbackReason ? ` • ${decision.fallbackReason}` : ''}...`
  );
  const jobId = `cli-${Date.now()}`;
  const result = await runDirectAgy(opts, fullPrompt, decision);
  const quotaAfter = await fetchQuotaViaCli();

  appendUsageLog({
    timestamp: new Date().toISOString(),
    source: 'cli',
    jobId,
    status: result.status,
    routeMode: opts.routeMode,
    routeTarget: decision.route,
    executedBy: decision.route,
    targetModel: decision.model,
    modelLabel: decision.modelLabel,
    routeReason: decision.reason,
    fallbackReason: decision.fallbackReason,
    durationSeconds: result.durationSeconds,
    conversationId: result.conversationId,
    promptPreview: displayPrompt.slice(0, 180),
    error: result.error ? String(result.error).slice(0, 300) : undefined,
    quotaBefore: quotaBefore.available ? { gemini: quotaBefore.gemini, claude: quotaBefore.claude } : null,
    quotaAfter: quotaAfter.available ? { gemini: quotaAfter.gemini, claude: quotaAfter.claude } : null,
  });

  if (result.status !== 'done') {
    console.error(`[error] ${result.error}`);
    process.exit(1);
  }

  console.log(result.response);
  if (result.conversationId) {
    console.log(`\n[conversation] ${result.conversationId} (${result.durationSeconds}s)`);
  }
}

if (opts.verify) {
  console.log('\n[verify] Running `npm run build`...');
  const buildRes = await runNpmBuild();
  if (!buildRes.ok) {
    console.error(`[verify] Build failed (exit code ${buildRes.code}).`);
    process.exit(buildRes.code || 1);
  }
  console.log('[verify] Build passed cleanly.');
}
