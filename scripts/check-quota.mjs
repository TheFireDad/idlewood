#!/usr/bin/env node
/**
 * Idlewood Antigravity Quota & Usage Tracker CLI
 *
 * Mirrors `devQuota.ts` (`agy usage --json`) for standalone terminal checks and optional
 * JSONL usage logging to `logs/quota-usage.jsonl` (gitignored).
 *
 * Usage:
 *   npm run quota
 *   npm run quota -- --json
 *   npm run quota -- --log
 *   npm run quota -- --server
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const LOW_QUOTA_THRESHOLD_PCT = 15;
const CLI_TIMEOUT_MS = 12_000;

export function resolveAgyBinary() {
  if (process.env.AGY_BIN) return process.env.AGY_BIN;
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const localAgy = path.join(process.env.LOCALAPPDATA, 'agy', 'bin', 'agy.exe');
    if (fs.existsSync(localAgy)) {
      return localAgy;
    }
  }
  return 'agy';
}

function clampPercent(val) {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, Math.round(val)));
}

function clampFraction(val) {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

function classifyWindow(bucket) {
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

function parseTextQuota(text) {
  const byName = new Map();
  const lines = text.split(/\r?\n/);
  let currentSection = null;

  const upsertBucket = (groupName, kind, pctNum, resetTime) => {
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

    if (/^gemini\s+models\b/i.test(line) && !/%/.test(line)) {
      currentSection = 'Gemini Models';
      continue;
    }
    if (/^claude\s+(?:and|&)\s+gpt\s+models\b/i.test(line) && !/%/.test(line)) {
      currentSection = 'Claude and GPT models';
      continue;
    }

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

export function parseAgyUsageOutput(stdout) {
  const trimmed = stdout.trim();
  if (!trimmed) return null;

  let jsonObj = null;
  try {
    const direct = JSON.parse(trimmed);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      jsonObj = direct;
    }
  } catch {
    const first = trimmed.indexOf('{');
    const last = trimmed.lastIndexOf('}');
    if (first !== -1 && last > first) {
      try {
        const parsed = JSON.parse(trimmed.slice(first, last + 1));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          jsonObj = parsed;
        }
      } catch {
        jsonObj = null;
      }
    }
  }

  if (jsonObj) {
    const rawGroups = jsonObj?.command?.data?.groups;
    if (Array.isArray(rawGroups) && rawGroups.length > 0) {
      const parsedGroups = [];
      for (const rg of rawGroups) {
        if (!rg || typeof rg.name !== 'string') continue;
        const groupInfo = {
          name: rg.name.trim(),
          description: typeof rg.description === 'string' ? rg.description.trim() : undefined,
        };
        if (Array.isArray(rg.buckets)) {
          for (const bucket of rg.buckets) {
            if (!bucket || typeof bucket !== 'object') continue;
            const kind = classifyWindow(bucket);
            if (!kind || typeof bucket.remaining_fraction !== 'number') continue;
            const frac = clampFraction(bucket.remaining_fraction);
            groupInfo[kind] = {
              remainingPercent: clampPercent(frac * 100),
              remainingFraction: frac,
              resetTime:
                typeof bucket.reset_time === 'string' && bucket.reset_time.trim()
                  ? bucket.reset_time.trim()
                  : undefined,
            };
          }
        }
        if (groupInfo.fiveHour || groupInfo.weekly) {
          parsedGroups.push(groupInfo);
        }
      }
      if (parsedGroups.length > 0) return parsedGroups;
    }

    if (typeof jsonObj.response === 'string') {
      const fromResp = parseTextQuota(jsonObj.response);
      if (fromResp.length > 0) return fromResp;
    }
  }

  const fromPlain = parseTextQuota(trimmed);
  return fromPlain.length > 0 ? fromPlain : null;
}

function toPoolSummary(group) {
  if (!group) return null;
  const fiveHour = typeof group.fiveHour?.remainingPercent === 'number' ? group.fiveHour.remainingPercent : null;
  const weekly = typeof group.weekly?.remainingPercent === 'number' ? group.weekly.remainingPercent : null;
  if (fiveHour === null && weekly === null) return null;
  return {
    fiveHour,
    weekly,
    fiveHourReset: group.fiveHour?.resetTime ?? null,
    weeklyReset: group.weekly?.resetTime ?? null,
  };
}

export function fetchQuotaViaCli() {
  return new Promise(resolve => {
    const agyBin = resolveAgyBinary();
    const child = spawn(agyBin, ['usage', '--json'], {
      cwd: PROJECT_ROOT,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const finish = snapshot => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(snapshot);
    };

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // ignore
      }
      finish({
        ok: false,
        available: false,
        fetchedAt: Date.now(),
        gemini: null,
        claude: null,
        groups: [],
        error: `agy usage timed out after ${Math.round(CLI_TIMEOUT_MS / 1000)}s`,
      });
    }, CLI_TIMEOUT_MS);

    child.stdout?.on('data', chunk => {
      stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', chunk => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', err => {
      finish({
        ok: false,
        available: false,
        fetchedAt: Date.now(),
        gemini: null,
        claude: null,
        groups: [],
        error: `Failed to run agy usage (${agyBin}): ${err.message}`,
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

      const geminiGroup = groups.find(g => /gemini/i.test(g.name));
      const claudeGroup = groups.find(g => /claude|gpt|3p/i.test(g.name));
      finish({
        ok: true,
        available: true,
        fetchedAt,
        gemini: toPoolSummary(geminiGroup),
        claude: toPoolSummary(claudeGroup),
        groups,
      });
    });
  });
}

async function fetchQuotaViaServer(port = 5173) {
  const res = await fetch(`http://localhost:${port}/api/quota?refresh=1`);
  if (!res.ok) {
    throw new Error(`Dev server returned HTTP ${res.status}`);
  }
  return await res.json();
}

function formatPoolLine(label, pool) {
  if (!pool) return `${label}: unavailable`;
  const parts = [];
  if (typeof pool.fiveHour === 'number') {
    const flag = pool.fiveHour < LOW_QUOTA_THRESHOLD_PCT ? ' [LOW <15%]' : '';
    parts.push(`5h: ${pool.fiveHour}%${flag}${pool.fiveHourReset ? ` (resets ${pool.fiveHourReset})` : ''}`);
  }
  if (typeof pool.weekly === 'number') {
    const flag = pool.weekly < LOW_QUOTA_THRESHOLD_PCT ? ' [LOW <15%]' : '';
    parts.push(`weekly: ${pool.weekly}%${flag}${pool.weeklyReset ? ` (resets ${pool.weeklyReset})` : ''}`);
  }
  return `${label}: ${parts.join(' | ')}`;
}

function appendQuotaLog(snapshot) {
  const logsDir = path.resolve(PROJECT_ROOT, 'logs');
  fs.mkdirSync(logsDir, { recursive: true });
  const logPath = path.join(logsDir, 'quota-usage.jsonl');
  const record = {
    timestamp: new Date(snapshot.fetchedAt || Date.now()).toISOString(),
    ok: Boolean(snapshot.ok),
    available: Boolean(snapshot.available),
    gemini: snapshot.gemini ?? null,
    claude: snapshot.claude ?? null,
    error: snapshot.error ?? undefined,
  };
  fs.appendFileSync(logPath, `${JSON.stringify(record)}\n`, 'utf8');
  return logPath;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const args = new Set(process.argv.slice(2));
  if (args.has('--help') || args.has('-h')) {
    console.log(
      [
        'Idlewood Quota & Usage Checker',
        '',
        'Usage:',
        '  npm run quota                Check live Antigravity quota via `agy usage --json`',
        '  npm run quota -- --json      Output raw JSON snapshot',
        '  npm run quota -- --log       Append snapshot to logs/quota-usage.jsonl (gitignored)',
        '  npm run quota -- --server    Query running Vite dev server (/api/quota?refresh=1)',
      ].join('\n')
    );
    process.exit(0);
  }

  let snapshot;
  if (args.has('--server')) {
    try {
      snapshot = await fetchQuotaViaServer();
    } catch (err) {
      snapshot = {
        ok: false,
        available: false,
        fetchedAt: Date.now(),
        gemini: null,
        claude: null,
        groups: [],
        error: err instanceof Error ? err.message : String(err),
      };
    }
  } else {
    snapshot = await fetchQuotaViaCli();
  }

  if (args.has('--log')) {
    appendQuotaLog(snapshot);
  }

  if (args.has('--json')) {
    console.log(JSON.stringify(snapshot, null, 2));
    process.exit(snapshot.ok ? 0 : 1);
  }

  if (!snapshot.ok || !snapshot.available) {
    console.error(`[quota] Unavailable: ${snapshot.error || 'Unknown error'}`);
    process.exit(1);
  }

  console.log('Idlewood Antigravity Quota Snapshot');
  console.log('-----------------------------------');
  console.log(formatPoolLine('Gemini', snapshot.gemini));
  console.log(formatPoolLine('Claude', snapshot.claude));
  console.log(`Failover threshold: < ${LOW_QUOTA_THRESHOLD_PCT}% remaining`);
}
