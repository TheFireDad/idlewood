import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface QuotaWindowInfo {
  remainingPercent: number;
  remainingFraction: number;
  resetTime?: string;
  description?: string;
}

export interface QuotaGroupInfo {
  name: string;
  description?: string;
  fiveHour?: QuotaWindowInfo;
  weekly?: QuotaWindowInfo;
}

export interface PoolQuotaSummary {
  fiveHour: number | null;
  weekly: number | null;
  fiveHourReset: string | null;
  weeklyReset: string | null;
}

export interface QuotaSnapshot {
  ok: boolean;
  available: boolean;
  cached: boolean;
  fetchedAt: number;
  expiresAt?: number;
  gemini: PoolQuotaSummary | null;
  claude: PoolQuotaSummary | null;
  activeGroup?: QuotaGroupInfo;
  groups: QuotaGroupInfo[];
  error?: string;
}

export interface PromptTokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface PromptUsageLogEntry {
  timestamp: string;
  source: 'vite-bridge' | 'cli';
  jobId: string;
  status: 'done' | 'error';
  routeMode: string;
  routeTarget: string;
  executedBy?: string;
  targetModel?: string;
  modelLabel?: string;
  routeReason?: string;
  fallbackReason?: string;
  durationSeconds?: number;
  conversationId?: string;
  promptPreview: string;
  error?: string;
  tokenUsage?: PromptTokenUsage;
  quotaBefore?: {
    gemini: PoolQuotaSummary | null;
    claude: PoolQuotaSummary | null;
  } | null;
  quotaAfter?: {
    gemini: PoolQuotaSummary | null;
    claude: PoolQuotaSummary | null;
  } | null;
}

interface RawBucket {
  id?: string;
  name?: string;
  description?: string;
  window?: string;
  remaining_fraction?: number;
  reset_time?: string;
}

interface RawGroup {
  name?: string;
  description?: string;
  buckets?: RawBucket[];
}

const DEFAULT_CACHE_TTL_MS = 60_000;
const DEFAULT_CLI_TIMEOUT_MS = 12_000;

function clampPercent(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, Math.round(val)));
}

function clampFraction(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

function classifyWindow(bucket: RawBucket): 'fiveHour' | 'weekly' | null {
  const win = (bucket.window || '').toLowerCase();
  const id = (bucket.id || '').toLowerCase();
  const name = (bucket.name || '').toLowerCase();
  if (
    win === '5h' ||
    win.includes('5') ||
    id.includes('5h') ||
    name.includes('five hour') ||
    name.includes('5-hour') ||
    name.includes('5 hour')
  ) {
    return 'fiveHour';
  }
  if (win === 'weekly' || win.includes('week') || id.includes('weekly') || name.includes('weekly')) {
    return 'weekly';
  }
  return null;
}

function parseTextQuota(text: string): QuotaGroupInfo[] {
  const byName = new Map<string, QuotaGroupInfo>();
  const lines = text.split(/\r?\n/);
  let currentSection: string | null = null;

  const upsertBucket = (
    groupName: string,
    kind: 'fiveHour' | 'weekly',
    pctNum: number,
    resetTime?: string
  ) => {
    let group = byName.get(groupName);
    if (!group) {
      group = { name: groupName };
      byName.set(groupName, group);
    }
    group[kind] = {
      remainingPercent: clampPercent(pctNum),
      remainingFraction: clampFraction(pctNum / 100),
      resetTime: resetTime?.trim() || undefined,
    };
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // 1. Tab- or multi-space-separated rows: `Gemini Models\tWeekly Limit Remaining\t87%\t2026-12-24T01:26:20Z`
    const cols = line.includes('\t') ? line.split('\t') : line.split(/\s{2,}/);
    if (cols.length >= 3) {
      const groupName = cols[0].trim();
      const bucketLabel = cols[1].trim();
      const pctMatch = cols[2].trim().match(/(\d+(?:\.\d+)?)\s*%/);
      const windowKind = classifyWindow({ name: bucketLabel });
      if (groupName && pctMatch && windowKind) {
        const pctNum = Number(pctMatch[1]);
        if (Number.isFinite(pctNum)) {
          upsertBucket(groupName, windowKind, pctNum, cols[3]);
          continue;
        }
      }
    }

    // 2. Sectioned text output headers (e.g. `GEMINI MODELS`, `CLAUDE AND GPT MODELS`)
    if (/^gemini\s+models\b/i.test(line) && !/%/.test(line)) {
      currentSection = 'Gemini Models';
      continue;
    }
    if (/^claude\s+(?:and|&)\s+gpt\s+models\b/i.test(line) && !/%/.test(line)) {
      currentSection = 'Claude and GPT models';
      continue;
    }

    // 3. Bucket lines under a section header (e.g. `Five Hour Limit Remaining  93%  resets ...`)
    if (currentSection) {
      const pctMatch = line.match(/(\d+(?:\.\d+)?)\s*%/);
      const windowKind = classifyWindow({ name: line });
      if (pctMatch && windowKind) {
        const pctNum = Number(pctMatch[1]);
        if (Number.isFinite(pctNum)) {
          const isoMatch = line.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?/);
          const resetsMatch = line.match(/(?:resets?|refresh(?:es)?)\s+(?:in\s+|at\s+)?(.+?)(?:\)|$)/i);
          const resetTime = isoMatch?.[0] ?? resetsMatch?.[1]?.trim();
          upsertBucket(currentSection, windowKind, pctNum, resetTime);
        }
      }
    }
  }

  return Array.from(byName.values());
}

/**
 * Parses `agy usage --json` (and falls back to tab-separated/sectioned text output if needed).
 */
export function parseAgyUsageOutput(stdout: string): QuotaGroupInfo[] | null {
  const trimmed = stdout.trim();
  if (!trimmed) return null;

  const extractJsonCandidate = (): Record<string, unknown> | null => {
    try {
      const direct = JSON.parse(trimmed);
      if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
        return direct as Record<string, unknown>;
      }
    } catch {
      // Try finding the final JSON object block after any CLI log preamble
    }
    const lines = trimmed.split(/\r?\n/);
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (!line.startsWith('{') || !line.endsWith('}')) continue;
      try {
        const obj = JSON.parse(line);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          return obj as Record<string, unknown>;
        }
      } catch {
        // continue scanning
      }
    }
    const first = trimmed.indexOf('{');
    const last = trimmed.lastIndexOf('}');
    if (first !== -1 && last > first) {
      try {
        const obj = JSON.parse(trimmed.slice(first, last + 1));
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          return obj as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
    return null;
  };

  const jsonObj = extractJsonCandidate();
  if (jsonObj) {
    const command = jsonObj.command as { data?: { groups?: RawGroup[] } } | undefined;
    const rawGroups = command?.data?.groups;
    if (Array.isArray(rawGroups) && rawGroups.length > 0) {
      const parsedGroups: QuotaGroupInfo[] = [];
      for (const rg of rawGroups) {
        if (!rg || typeof rg.name !== 'string') continue;
        const groupInfo: QuotaGroupInfo = {
          name: rg.name.trim(),
          description: typeof rg.description === 'string' ? rg.description.trim() : undefined,
        };
        if (Array.isArray(rg.buckets)) {
          for (const bucket of rg.buckets) {
            if (!bucket || typeof bucket !== 'object') continue;
            const kind = classifyWindow(bucket);
            if (!kind) continue;
            if (typeof bucket.remaining_fraction !== 'number') continue;
            const frac = clampFraction(bucket.remaining_fraction);
            groupInfo[kind] = {
              remainingPercent: clampPercent(frac * 100),
              remainingFraction: frac,
              resetTime:
                typeof bucket.reset_time === 'string' && bucket.reset_time.trim()
                  ? bucket.reset_time.trim()
                  : undefined,
              description:
                typeof bucket.description === 'string' && bucket.description.trim()
                  ? bucket.description.trim()
                  : undefined,
            };
          }
        }
        if (groupInfo.fiveHour || groupInfo.weekly) {
          parsedGroups.push(groupInfo);
        }
      }
      if (parsedGroups.length > 0) {
        return parsedGroups;
      }
    }

    // Fallback: parse `response` TSV/text string inside the JSON envelope
    if (typeof jsonObj.response === 'string') {
      const fromResp = parseTextQuota(jsonObj.response);
      if (fromResp.length > 0) return fromResp;
    }
  }

  // Fallback: plain text `agy usage` output (TSV or sectioned `GEMINI MODELS` / `CLAUDE AND GPT MODELS`)
  const fromPlain = parseTextQuota(trimmed);
  return fromPlain.length > 0 ? fromPlain : null;
}

function selectActiveGroup(groups: QuotaGroupInfo[]): QuotaGroupInfo | undefined {
  if (groups.length === 0) return undefined;
  const gemini = groups.find(g => /gemini/i.test(g.name));
  return gemini ?? groups[0];
}

function toPoolSummary(group: QuotaGroupInfo | undefined): PoolQuotaSummary | null {
  if (!group) return null;
  const fiveHour =
    typeof group.fiveHour?.remainingPercent === 'number' ? group.fiveHour.remainingPercent : null;
  const weekly =
    typeof group.weekly?.remainingPercent === 'number' ? group.weekly.remainingPercent : null;
  if (fiveHour === null && weekly === null) return null;
  return {
    fiveHour,
    weekly,
    fiveHourReset: group.fiveHour?.resetTime ?? null,
    weeklyReset: group.weekly?.resetTime ?? null,
  };
}

export function extractNamedPools(groups: QuotaGroupInfo[]): {
  gemini: PoolQuotaSummary | null;
  claude: PoolQuotaSummary | null;
} {
  const geminiGroup = groups.find(g => /gemini/i.test(g.name));
  const claudeGroup = groups.find(g => /claude|gpt|3p/i.test(g.name));
  return {
    gemini: toPoolSummary(geminiGroup),
    claude: toPoolSummary(claudeGroup),
  };
}

export type CloudQuotaPool = 'gemini' | 'claude';

/**
 * Returns the lowest remaining percentage (across 5-hour and weekly buckets)
 * for the requested cloud quota pool, or `null` if unavailable.
 */
export function getPoolMinRemainingPercent(
  snapshot: QuotaSnapshot | null | undefined,
  pool: CloudQuotaPool
): number | null {
  if (!snapshot || !snapshot.available) {
    return null;
  }

  const direct = pool === 'claude' ? snapshot.claude : snapshot.gemini;
  if (direct) {
    const pcts: number[] = [];
    if (typeof direct.fiveHour === 'number') pcts.push(direct.fiveHour);
    if (typeof direct.weekly === 'number') pcts.push(direct.weekly);
    if (pcts.length > 0) return Math.min(...pcts);
  }

  if (!Array.isArray(snapshot.groups)) {
    return null;
  }

  const group =
    pool === 'claude'
      ? snapshot.groups.find(g => /claude|gpt|3p/i.test(g.name))
      : snapshot.groups.find(g => /gemini/i.test(g.name)) ?? snapshot.activeGroup;

  if (!group) return null;

  const pcts: number[] = [];
  if (typeof group.fiveHour?.remainingPercent === 'number') {
    pcts.push(group.fiveHour.remainingPercent);
  }
  if (typeof group.weekly?.remainingPercent === 'number') {
    pcts.push(group.weekly.remainingPercent);
  }
  if (pcts.length === 0) return null;
  return Math.min(...pcts);
}

/**
 * Appends a structured usage/run entry to `logs/prompt-usage.jsonl` (gitignored).
 * Silently ignores filesystem errors so dev tooling never crashes on log writes.
 */
export function appendPromptUsageLog(projectRoot: string, entry: PromptUsageLogEntry): void {
  try {
    const logsDir = path.resolve(projectRoot, 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    const logFile = path.join(logsDir, 'prompt-usage.jsonl');
    fs.appendFileSync(logFile, `${JSON.stringify(entry)}\n`, 'utf8');
  } catch {
    // Non-fatal: usage logging must never interrupt dev prompt execution
  }
}

export function createQuotaTracker(opts: {
  resolveAgyBinary: () => string;
  projectRoot: string;
  cacheTtlMs?: number;
  timeoutMs?: number;
}) {
  const cacheTtlMs = opts.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_CLI_TIMEOUT_MS;

  let cachedSnapshot: QuotaSnapshot | null = null;
  let inFlightPromise: Promise<QuotaSnapshot> | null = null;

  const runCliFetch = (): Promise<QuotaSnapshot> =>
    new Promise(resolve => {
      const agyBin = opts.resolveAgyBinary();
      const child = spawn(agyBin, ['usage', '--json'], {
        cwd: opts.projectRoot,
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env },
      });

      let stdout = '';
      let stderr = '';
      let settled = false;

      const finish = (snapshot: QuotaSnapshot) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (snapshot.ok && snapshot.available) {
          cachedSnapshot = snapshot;
        }
        resolve(snapshot);
      };

      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // ignore kill error
        }
        finish({
          ok: false,
          available: false,
          cached: false,
          fetchedAt: Date.now(),
          gemini: null,
          claude: null,
          groups: [],
          error: `agy usage timed out after ${Math.round(timeoutMs / 1000)}s`,
        });
      }, timeoutMs);

      child.stdout?.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });

      child.on('error', err => {
        finish({
          ok: false,
          available: false,
          cached: false,
          fetchedAt: Date.now(),
          gemini: null,
          claude: null,
          groups: [],
          error: `Failed to run agy usage: ${err.message}`,
        });
      });

      child.on('close', code => {
        const fetchedAt = Date.now();
        const groups = parseAgyUsageOutput(stdout);
        if (code !== 0 || !groups || groups.length === 0) {
          const detail = stderr.trim() || stdout.trim();
          finish({
            ok: false,
            available: false,
            cached: false,
            fetchedAt,
            gemini: null,
            claude: null,
            groups: [],
            error: detail
              ? detail.split(/\r?\n/).slice(-2).join(' ')
              : `agy usage exited with code ${code ?? 'unknown'}`,
          });
          return;
        }

        const pools = extractNamedPools(groups);
        finish({
          ok: true,
          available: true,
          cached: false,
          fetchedAt,
          expiresAt: fetchedAt + cacheTtlMs,
          gemini: pools.gemini,
          claude: pools.claude,
          activeGroup: selectActiveGroup(groups),
          groups,
        });
      });
    });

  return {
    async getQuota(forceRefresh = false): Promise<QuotaSnapshot> {
      const now = Date.now();
      if (
        !forceRefresh &&
        cachedSnapshot &&
        cachedSnapshot.expiresAt &&
        now < cachedSnapshot.expiresAt
      ) {
        return {
          ...cachedSnapshot,
          cached: true,
        };
      }

      if (!inFlightPromise) {
        inFlightPromise = runCliFetch().finally(() => {
          inFlightPromise = null;
        });
      }
      return inFlightPromise;
    },
    getCachedSnapshot(): QuotaSnapshot | null {
      if (!cachedSnapshot) return null;
      return {
        ...cachedSnapshot,
        cached: true,
      };
    },
    invalidateCache(): void {
      cachedSnapshot = null;
    },
  };
}
