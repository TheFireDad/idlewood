import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { transformWithOxc } from 'vite';
import { getPoolMinRemainingPercent, type PromptTokenUsage, type QuotaSnapshot } from './devQuota.ts';

export type RouteMode = 'auto' | 'local' | 'gemini' | 'claude';
export type ResolvedRoute = 'local' | 'gemini' | 'claude';

export interface RouteDecision {
  route: ResolvedRoute;
  reason: string;
  model?: string;
  modelLabel?: string;
  quotaFailoverReason?: string;
}

export interface LocalExecutionInput {
  prompt: string;
  displayPrompt: string;
  selectionSummary?: string;
  attachmentPaths?: string[];
  projectRoot: string;
}

export interface LocalExecutionResult {
  ok: boolean;
  response?: string;
  editedFile?: string;
  fallbackReason?: string;
  tokenUsage?: PromptTokenUsage;
}

export const OLLAMA_CHAT_URL =
  process.env.OLLAMA_CHAT_URL || 'http://localhost:11434/api/chat';
export const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen3:8b';

export const CLAUDE_SONNET_MODEL =
  process.env.CLAUDE_SONNET_MODEL || 'claude-sonnet-5-5-medium';
export const CLAUDE_OPUS_MODEL =
  process.env.CLAUDE_OPUS_MODEL || 'claude-opus-5-5-high';
export const LOW_QUOTA_THRESHOLD_PCT = 15;

const OLLAMA_PING_TIMEOUT_MS = Number(process.env.OLLAMA_PING_TIMEOUT_MS || 1800);
const OLLAMA_CHAT_TIMEOUT_MS = Number(process.env.OLLAMA_TIMEOUT_MS || 30000);
const MAX_FULL_FILE_CHARS = 32000;
const MAX_EXCERPT_CHARS = 22000;

interface EditableFileInfo {
  relPath: string;
  absPath: string;
  description: string;
}

const KNOWN_FILE_DESCRIPTIONS: Record<string, string> = {
  'src/main.ts':
    'Main Idlewood entry point, Three.js renderer, daylight lighting rig, scene wiring, and game loop',
  'src/style.css': 'Global CSS styles for HUD, inventory, chat log, and Dev / World Editor panels',
  'src/world/overworldBuilder.ts':
    'Seamless 250m x 250m overworld builder driven strictly from world/worldLayout.json',
  'src/world/assets.ts':
    'Chunky low-poly medieval PBR geometry: player rig, NPCs, creatures, modular 2.0m x 2.0m buildings, dock, resources',
  'src/world/textures.ts':
    'Procedural CanvasTexture PBR materials (oak wood, iron, burlap, plaster, thatch, granite, bump/roughness maps)',
  'src/world/prefabs.ts':
    'Placeable world prefabs catalog (fences, stone walls, lanterns, crates, barrels, trees, campfires)',
  'src/world/decorLoader.ts':
    'GLTFLoader pipeline and Box3 ground-snapping for public/models/decor/*.glb interior props',
  'src/world/terrain.ts':
    'Terrain heightmap, Catmull-Rom road ribbons, Idlewood Lake water mesh, and zone detection',
  'src/world/grassSystem.ts': 'Instanced meadow grass field and refresh hooks',
  'src/world/layoutLoader.ts':
    'Loads and serializes world/worldLayout.json with localStorage Dev Editor draft support',
  'src/world/types.ts': 'TypeScript schema types for world/worldLayout.json, landmarks, zones, and props',
  'src/player/playerController.ts':
    'Third-person camera, pointer lock, WASD/sprint/jump movement, capsule collision, and fly mode',
  'src/editor/worldEditor.ts':
    'Interactive Dev / World Editor: raycast selection, move/rotate gizmos, road editing, and prefab placement',
  'src/systems/interactionSystem.ts': 'Proximity interactable scanning and [E] interaction prompts',
  'src/systems/inventorySystem.ts': 'Equipment (11), Backpack (24), and Inn Chest (16) drag-and-drop inventory logic',
  'src/systems/keybindManager.ts': 'Rebindable keyboard controls persisted to localStorage',
  'src/systems/types.ts': 'Shared collider, interactable, and editable object interfaces',
  'src/ui/hud.ts': 'In-game HUD vitals, zone banner, interaction prompt, skills panel, and pointer hints',
  'src/ui/devPanel.ts': 'Dev / World Editor drawer UI (Edit, Build, and Hotkeys tabs)',
  'src/ui/inventoryPanel.ts': 'Inventory & Inn storage chest drag-and-drop UI panel',
  'src/ui/chatLogPanel.ts': 'Separated chat input and gameplay activity log panel',
};

// Tier 3 (CLAUDE): complex debugging, stubborn multi-system bugs, physics/collision/terrain height,
// and architectural refactors.
const CLAUDE_HEAVY_PATTERNS: Array<{ regex: RegExp; label: string }> = [
  {
    regex:
      /\b(architect(?:ure|ural)?|refactor\w*|restructur\w*|decoupl\w*|redesign|rewrite|overhaul\s+(?:the\s+)?(?:architecture|codebase|engine|system)|state\s*machine|migrat\w*)\b/i,
    label: 'Architectural refactor',
  },
  {
    regex:
      /\b(physics|collision|collider|colliders|clipping|clip\s+through|fall(?:ing)?\s+through|hitbox|aabb|capsule|raycaster|gravity\s+bug|camera\s+occlu\w*|stuck\s+in\s+(?:wall|ground|floor|door))\b/i,
    label: 'Physics / collision / camera occlusion issue',
  },
  {
    regex:
      /\b(race\s*condition|memory\s*leak|deadlock|root\s*cause|stubborn|still\s+(?:broken|bugged|failing|happening)|multi[- ]?system\s+bug|complex\s+bug|crash(?:es|ing)?|freeze|freezing|hang(?:s|ing)?|infinite\s+loop|investigat\w*)\b/i,
    label: 'Heavy / multi-system debugging',
  },
  {
    regex: /\b(vite\.config|tsconfig|package\.json|build\s+pipeline|typecheck\s+error)\b/i,
    label: 'Build / tooling config edit',
  },
];

const CLAUDE_STANDARD_PATTERNS: Array<{ regex: RegExp; label: string }> = [
  {
    regex:
      /\b(bug|bugs|broken|debug(?:ging)?|fix\s+(?:the|this|a|why)|doesn'?t\s+work|not\s+working|glitch(?:es|ing)?|flicker(?:ing)?|jitter(?:ing)?|error\s+in|exception|undefined\s+is\s+not|cannot\s+read\s+propert)\b/i,
    label: 'Bug investigation / fix',
  },
];

// Tier 2 (GEMINI): standard multi-file feature builds, 2.0m x 2.0m modular building/interior generation,
// PBR shaders/lighting/CanvasTextures, .glb decor integration, and general tasks.
const GEMINI_PATTERNS: Array<{ regex: RegExp; label: string }> = [
  {
    regex:
      /\b(multi[- ]?file|multiple files|across files|across the codebase|new system|new feature|milestone\s*\d+|from scratch|overhaul)\b/i,
    label: 'Multi-file feature build',
  },
  {
    regex:
      /\b(modular|2\.0\s*m|grid\s*snap|building|interior|interiors|walk[- ]?in|floor\s*plan|tavern|inn|blacksmith|forge|apothecary|tailor|cottage|roof|staircase|furniture|rooms?\s+inside)\b/i,
    label: 'Modular building / interior generation',
  },
  {
    regex:
      /\b(shader|shaders|glsl|lighting|shadow\s*map|shadows|tone\s*mapping|tonemapping|pbr|canvastexture|roughness\s*map|bump\s*map|normal\s*map|sky|fog|water|procedural\s*texture|art[- ]?style)\b/i,
    label: 'PBR materials / lighting / rendering',
  },
  {
    regex:
      /\b(instancedmesh|grass\s*system|catmull[- ]?rom|road\s*ribbon|worldlayout|world\s*editor|inventory|crafting|combat|quest|npc|creature|spawn|dock|lake|lag|fps\s*drop|performance|glb|gltf)\b/i,
    label: 'World / gameplay system',
  },
  {
    regex:
      /\b(create|add|build|implement)\s+(a\s+)?(new\s+)?(landmark|zone|prefab|decor|prop|item|weapon|armor|skill|npc|creature|system|module|file|component|panel|minimap|weather|shop)\b/i,
    label: 'Feature / content generation',
  },
];

// Tier 1 (LOCAL): isolated single-file tweaks (scale/position, UI labels, comments, log summaries).
const LOCAL_PATTERNS: Array<{ regex: RegExp; label: string }> = [
  {
    regex:
      /\b(summariz\w*|summary|tl;?dr|explain\s+(?:this|the|these)?\s*(?:log|logs|error|console|output|snippet|code|function)|what\s+does\s+this)\b/i,
    label: 'Log summary / quick explanation',
  },
  {
    regex: /\b(comment|comments|jsdoc|docstring|todo\s+comment|add\s+comments?)\b/i,
    label: 'Code comments',
  },
  {
    regex:
      /\b(label|labels|hud\s+text|button\s+text|ui\s+text|placeholder|tooltip|caption|wording|copy|rename|title|badge|sign\s+text|signage\s+text|text\s+from|text\s+to|font\s*size)\b/i,
    label: 'UI label / text tweak',
  },
  {
    regex:
      /\b(scale|scaling|resize|bigger|smaller|taller|shorter|wider|narrower|size|position|pos\b|offset|nudge|shift|move\s+(?:it|this|the)\b|raise|lower|lift|rotate|rotation|yaw|pitch|height|elevation|speed|radius|distance|fov|color|colour|tint|hex|opacity|tweak|adjust|increase|decrease|double|halve)\b/i,
    label: 'Simple scale / position / value tweak',
  },
];

const EDIT_INTENT_REGEX =
  /\b(change|update|edit|modify|set|make|move|shift|nudge|raise|lower|scale|resize|rotate|rename|replace|add\s+comment|comment|tweak|adjust|increase|decrease|fix\s+typo|swap|turn|color|colour)\b/i;

const READ_ONLY_INTENT_REGEX =
  /\b(summariz\w*|summary|tl;?dr|explain|what\s+does|what\s+is|why\s+did|read\s+this\s+log|analyze\s+this\s+log)\b/i;

const DELETE_INTENT_REGEX = /\b(delete|remove|strip|clear|drop|prune)\b/i;

function extractMentionedFilenames(text: string): string[] {
  const matches = text.match(/\b[a-zA-Z0-9_-]+\.(?:ts|tsx|js|jsx|css|json|html)\b/g);
  if (!matches) return [];
  return Array.from(new Set(matches.map(m => m.toLowerCase())));
}

export function isHeavyClaudePrompt(displayPrompt: string): boolean {
  const text = displayPrompt.trim();
  for (const rule of CLAUDE_HEAVY_PATTERNS) {
    if (rule.regex.test(text)) return true;
  }
  return false;
}

export function pickClaudeModel(displayPrompt: string): { model: string; modelLabel: string } {
  if (isHeavyClaudePrompt(displayPrompt)) {
    return { model: CLAUDE_OPUS_MODEL, modelLabel: 'Claude Opus 5.5' };
  }
  return { model: CLAUDE_SONNET_MODEL, modelLabel: 'Claude Sonnet 5.5' };
}

export function normalizeRouteMode(raw: unknown): RouteMode {
  if (raw === 'local' || raw === 'gemini' || raw === 'claude' || raw === 'auto') {
    return raw;
  }
  if (raw === 'cloud') {
    return 'gemini';
  }
  return 'auto';
}

/**
 * Applies quota-aware failover (< 15% remaining on 5h or weekly) between GEMINI and CLAUDE.
 * Never ping-pongs if both pools are simultaneously below 15%.
 */
export function applyQuotaFailover(
  decision: RouteDecision,
  displayPrompt: string,
  quotaSnapshot: QuotaSnapshot | null | undefined,
  allowFailover = true
): RouteDecision {
  if (!allowFailover || !quotaSnapshot || !quotaSnapshot.available) {
    return decision;
  }

  const geminiMin = getPoolMinRemainingPercent(quotaSnapshot, 'gemini');
  const claudeMin = getPoolMinRemainingPercent(quotaSnapshot, 'claude');

  if (decision.route === 'gemini' && geminiMin !== null && geminiMin < LOW_QUOTA_THRESHOLD_PCT) {
    if (claudeMin === null || claudeMin >= LOW_QUOTA_THRESHOLD_PCT) {
      const picked = pickClaudeModel(displayPrompt);
      const failoverMsg = `Gemini quota low (${geminiMin}% < ${LOW_QUOTA_THRESHOLD_PCT}%) -> routed to ${picked.modelLabel}`;
      return {
        route: 'claude',
        model: picked.model,
        modelLabel: picked.modelLabel,
        reason: decision.reason,
        quotaFailoverReason: failoverMsg,
      };
    }
  }

  if (decision.route === 'claude' && claudeMin !== null && claudeMin < LOW_QUOTA_THRESHOLD_PCT) {
    if (geminiMin === null || geminiMin >= LOW_QUOTA_THRESHOLD_PCT) {
      const failoverMsg = `Claude quota low (${claudeMin}% < ${LOW_QUOTA_THRESHOLD_PCT}%) -> fell back to Gemini`;
      return {
        route: 'gemini',
        model: undefined,
        modelLabel: 'Gemini (default)',
        reason: decision.reason,
        quotaFailoverReason: failoverMsg,
      };
    }
  }

  return decision;
}

/**
 * Chooses the cloud escalation target when LOCAL (Ollama) is offline, times out, or fails:
 * defaults to GEMINI, or escalates to CLAUDE if Gemini quota is below 15% (and Claude is healthy).
 */
export function resolveLocalEscalationTarget(
  displayPrompt: string,
  quotaSnapshot: QuotaSnapshot | null | undefined
): RouteDecision {
  const base: RouteDecision = {
    route: 'gemini',
    modelLabel: 'Gemini (default)',
    reason: 'Escalated from Local Ollama',
  };
  return applyQuotaFailover(base, displayPrompt, quotaSnapshot, true);
}

/**
 * Classifies a prompt into LOCAL (Ollama qwen3:8b), GEMINI (agy default), or
 * CLAUDE (agy --model Sonnet/Opus 5.5) instantaneously at enqueue time, applying
 * 15% quota-aware failover from the cached `/api/quota` snapshot.
 */
export function resolvePromptRoute(input: {
  routeMode: RouteMode;
  displayPrompt: string;
  selectionSummary?: string;
  attachmentPaths?: string[];
  quotaSnapshot?: QuotaSnapshot | null;
}): RouteDecision {
  const text = input.displayPrompt.trim();

  if (input.routeMode === 'local') {
    return {
      route: 'local',
      modelLabel: `Ollama ${OLLAMA_MODEL}`,
      reason: `Manual LOCAL override (Ollama ${OLLAMA_MODEL})`,
    };
  }
  if (input.routeMode === 'gemini') {
    const geminiMin = getPoolMinRemainingPercent(input.quotaSnapshot, 'gemini');
    const claudeMin = getPoolMinRemainingPercent(input.quotaSnapshot, 'claude');
    if (
      geminiMin !== null &&
      geminiMin <= 0 &&
      (claudeMin === null || claudeMin >= LOW_QUOTA_THRESHOLD_PCT)
    ) {
      const picked = pickClaudeModel(text);
      return {
        route: 'claude',
        model: picked.model,
        modelLabel: picked.modelLabel,
        reason: 'Manual GEMINI depleted (0%)',
        quotaFailoverReason: `Gemini quota exhausted (0%) -> routed to ${picked.modelLabel}`,
      };
    }
    return {
      route: 'gemini',
      modelLabel: 'Gemini (default)',
      reason: 'Manual GEMINI override (agy default)',
    };
  }
  if (input.routeMode === 'claude') {
    const picked = pickClaudeModel(text);
    const claudeMin = getPoolMinRemainingPercent(input.quotaSnapshot, 'claude');
    const geminiMin = getPoolMinRemainingPercent(input.quotaSnapshot, 'gemini');
    if (
      claudeMin !== null &&
      claudeMin <= 0 &&
      (geminiMin === null || geminiMin >= LOW_QUOTA_THRESHOLD_PCT)
    ) {
      return {
        route: 'gemini',
        modelLabel: 'Gemini (default)',
        reason: 'Manual CLAUDE depleted (0%)',
        quotaFailoverReason: 'Claude quota exhausted (0%) -> fell back to Gemini',
      };
    }
    return {
      route: 'claude',
      model: picked.model,
      modelLabel: picked.modelLabel,
      reason: `Manual CLAUDE override (${picked.modelLabel})`,
    };
  }

  // --- AUTO MODE 3-TIER TRIAGE ---
  const finalize = (base: RouteDecision): RouteDecision =>
    applyQuotaFailover(base, text, input.quotaSnapshot, true);

  // 1. Pure log summaries go straight to LOCAL even if the pasted log mentions "error"/"bug"
  const isPureLogSummary =
    /\b(summariz\w*|summary|tl;?dr)\b/i.test(text) &&
    /\b(log|logs|console|output|trace|stack|stdout|stderr)\b/i.test(text) &&
    !EDIT_INTENT_REGEX.test(text);

  if (isPureLogSummary) {
    return {
      route: 'local',
      modelLabel: `Ollama ${OLLAMA_MODEL}`,
      reason: 'Log summary',
    };
  }

  // 2. Check Tier 3 (CLAUDE): heavy debugging/architecture/collision/config -> Opus 5.5
  for (const rule of CLAUDE_HEAVY_PATTERNS) {
    if (rule.regex.test(text)) {
      return finalize({
        route: 'claude',
        model: CLAUDE_OPUS_MODEL,
        modelLabel: 'Claude Opus 5.5',
        reason: rule.label,
      });
    }
  }

  // Standard debugging / bugs -> Claude Sonnet 5.5
  for (const rule of CLAUDE_STANDARD_PATTERNS) {
    if (rule.regex.test(text)) {
      return finalize({
        route: 'claude',
        model: CLAUDE_SONNET_MODEL,
        modelLabel: 'Claude Sonnet 5.5',
        reason: rule.label,
      });
    }
  }

  // Config / world layout schema edits -> Cloud tier
  const mentionedFiles = extractMentionedFilenames(text);
  if (
    mentionedFiles.some(
      f => f === 'vite.config.ts' || f === 'package.json' || f === 'tsconfig.json'
    )
  ) {
    return finalize({
      route: 'claude',
      model: CLAUDE_OPUS_MODEL,
      modelLabel: 'Claude Opus 5.5',
      reason: 'Build / tooling config edit',
    });
  }
  if (mentionedFiles.includes('worldlayout.json')) {
    return finalize({
      route: 'gemini',
      modelLabel: 'Gemini (default)',
      reason: 'World layout edit (world/worldLayout.json)',
    });
  }

  // 3. Check Tier 2 (GEMINI): asset attachments, multi-file feature builds, modular buildings, PBR lighting
  if (input.attachmentPaths && input.attachmentPaths.length > 0) {
    return finalize({
      route: 'gemini',
      modelLabel: 'Gemini (default)',
      reason: 'Asset attachment integration',
    });
  }

  if (mentionedFiles.length >= 2) {
    return finalize({
      route: 'gemini',
      modelLabel: 'Gemini (default)',
      reason: `Multi-file edit (${mentionedFiles.slice(0, 3).join(', ')})`,
    });
  }

  const numberedSteps = text.match(/(?:^|\n)\s*\d+[.)]\s+/g);
  const bulletSteps = text.match(/(?:^|\n)\s*[-*]\s+/g);
  if ((numberedSteps && numberedSteps.length >= 2) || (bulletSteps && bulletSteps.length >= 2)) {
    return finalize({
      route: 'gemini',
      modelLabel: 'Gemini (default)',
      reason: 'Multi-step feature build',
    });
  }

  for (const rule of GEMINI_PATTERNS) {
    if (rule.regex.test(text)) {
      return finalize({
        route: 'gemini',
        modelLabel: 'Gemini (default)',
        reason: rule.label,
      });
    }
  }

  if (text.length > 280 && !READ_ONLY_INTENT_REGEX.test(text)) {
    return finalize({
      route: 'gemini',
      modelLabel: 'Gemini (default)',
      reason: 'Detailed multi-part task',
    });
  }

  // 4. Check Tier 1 (LOCAL): simple single-file tweaks (scale/position, UI labels, comments)
  for (const rule of LOCAL_PATTERNS) {
    if (rule.regex.test(text)) {
      return {
        route: 'local',
        modelLabel: `Ollama ${OLLAMA_MODEL}`,
        reason: rule.label,
      };
    }
  }

  if (text.length <= 160 && /\b(change|set|swap|make)\b.+\b(to|by)\b/i.test(text)) {
    return {
      route: 'local',
      modelLabel: `Ollama ${OLLAMA_MODEL}`,
      reason: 'Simple single-file tweak',
    };
  }

  // Default general tasks -> GEMINI (with automatic 15% quota failover to Claude)
  return finalize({
    route: 'gemini',
    modelLabel: 'Gemini (default)',
    reason: 'General task',
  });
}

function collectEditableFiles(projectRoot: string): EditableFileInfo[] {
  const srcRoot = path.resolve(projectRoot, 'src');
  const results: EditableFileInfo[] = [];

  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules') continue;
        walk(fullPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!['.ts', '.css', '.json'].includes(ext)) continue;
        if (entry.name === 'vite-env.d.ts') continue;
        const relPath = path.relative(projectRoot, fullPath).replace(/\\/g, '/');
        results.push({
          relPath,
          absPath: fullPath,
          description: KNOWN_FILE_DESCRIPTIONS[relPath] || 'Idlewood TypeScript source file',
        });
      }
    }
  };

  walk(srcRoot);
  results.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return results;
}

function isAllowedEditablePath(projectRoot: string, relPath: string): string | null {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\.\//, '').trim();
  if (!normalized || normalized.includes('..') || path.isAbsolute(normalized)) {
    return null;
  }
  const absPath = path.resolve(projectRoot, normalized);
  const srcRoot = path.resolve(projectRoot, 'src') + path.sep;

  // Keep world/worldLayout.json, docs/, and root configs restricted to Cloud agents
  if (!absPath.startsWith(srcRoot)) {
    return null;
  }
  if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
    return null;
  }
  return absPath;
}

function matchSingleFileHeuristically(
  files: EditableFileInfo[],
  displayPrompt: string,
  selectionSummary?: string
): EditableFileInfo | null {
  const lowerPrompt = displayPrompt.toLowerCase();
  const mentioned = extractMentionedFilenames(displayPrompt);

  // 1. Direct filename mention
  if (mentioned.length === 1) {
    const target = mentioned[0];
    const direct = files.find(
      f => f.relPath.toLowerCase() === target || path.basename(f.relPath).toLowerCase() === target
    );
    if (direct) return direct;
  }

  // 2. Selection context hints
  if (selectionSummary) {
    const sel = selectionSummary.toLowerCase();
    if (sel.includes('decor') || sel.includes('.glb')) {
      return files.find(f => f.relPath === 'src/world/decorLoader.ts') ?? null;
    }
    if (sel.includes('fence') || sel.includes('lantern') || sel.includes('crate') || sel.includes('barrel')) {
      return files.find(f => f.relPath === 'src/world/prefabs.ts') ?? null;
    }
  }

  // 3. Single-domain keyword hints
  if (/\b(hud|zone\s+banner|vital\s+bar|skills\s+panel|pointer\s+hint)\b/i.test(lowerPrompt)) {
    return files.find(f => f.relPath === 'src/ui/hud.ts') ?? null;
  }
  if (/\b(dev\s+panel|editor\s+panel|build\s+tab|hotkeys\s+tab)\b/i.test(lowerPrompt)) {
    return files.find(f => f.relPath === 'src/ui/devPanel.ts') ?? null;
  }
  if (/\b(chat\s+log|chat\s+panel|activity\s+log)\b/i.test(lowerPrompt)) {
    return files.find(f => f.relPath === 'src/ui/chatLogPanel.ts') ?? null;
  }
  if (/\b(inventory\s+panel|backpack\s+ui|chest\s+ui)\b/i.test(lowerPrompt)) {
    return files.find(f => f.relPath === 'src/ui/inventoryPanel.ts') ?? null;
  }
  if (/\b(keybind|hotkey|rebind)\b/i.test(lowerPrompt)) {
    return files.find(f => f.relPath === 'src/systems/keybindManager.ts') ?? null;
  }
  if (/\b(walk\s+speed|sprint\s+speed|jump\s+velocity|camera\s+distance|fov|fly\s+speed)\b/i.test(lowerPrompt)) {
    return files.find(f => f.relPath === 'src/player/playerController.ts') ?? null;
  }

  return null;
}

function buildFileExcerpt(
  content: string,
  displayPrompt: string,
  selectionSummary?: string
): { excerpt: string; truncated: boolean } {
  if (content.length <= MAX_FULL_FILE_CHARS) {
    return { excerpt: content, truncated: false };
  }

  const terms: string[] = [];
  if (selectionSummary) {
    const firstToken = selectionSummary.split(/\s+/)[0]?.trim();
    if (firstToken && firstToken.length >= 4) terms.push(firstToken);
  }
  const quoted = displayPrompt.match(/["'`]([^"'`]{3,40})["'`]/g) ?? [];
  for (const q of quoted) {
    terms.push(q.slice(1, -1));
  }
  const words = displayPrompt
    .replace(/[^a-zA-Z0-9_]+/g, ' ')
    .split(/\s+/)
    .filter(
      w =>
        w.length >= 5 &&
        !/^(change|update|adjust|please|should|would|could|their|there|about|slightly|little)$/i.test(
          w
        )
    );
  terms.push(...words.slice(0, 6));

  const lines = content.split('\n');
  let bestLine = -1;
  for (const term of terms) {
    const lowerTerm = term.toLowerCase();
    const idx = lines.findIndex(line => line.toLowerCase().includes(lowerTerm));
    if (idx !== -1) {
      bestLine = idx;
      break;
    }
  }

  if (bestLine === -1) {
    return { excerpt: '', truncated: true };
  }

  const startLine = Math.max(0, bestLine - 120);
  const endLine = Math.min(lines.length, bestLine + 160);
  const slice = lines.slice(startLine, endLine).join('\n');
  if (slice.length > MAX_EXCERPT_CHARS) {
    return { excerpt: slice.slice(0, MAX_EXCERPT_CHARS), truncated: true };
  }
  return { excerpt: slice, truncated: true };
}

function stripThinkAndFences(raw: string): string {
  let cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  return cleaned;
}

function parseStrictJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = stripThinkAndFences(raw);
  if (!cleaned) return null;

  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first !== -1 && last > first) {
      try {
        const parsed = JSON.parse(cleaned.slice(first, last + 1));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

async function checkOllamaAvailability(): Promise<{ ok: true } | { ok: false; reason: string }> {
  let tagsUrl: string;
  try {
    tagsUrl = new URL('/api/tags', OLLAMA_CHAT_URL).toString();
  } catch {
    return { ok: false, reason: `Invalid Ollama URL (${OLLAMA_CHAT_URL})` };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OLLAMA_PING_TIMEOUT_MS);
  try {
    const res = await fetch(tagsUrl, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      if (res.status === 404 || res.status === 405) {
        return { ok: true };
      }
      return { ok: false, reason: `Ollama returned HTTP ${res.status}` };
    }

    const data = (await res.json()) as { models?: Array<{ name?: string; model?: string }> };
    if (Array.isArray(data.models) && data.models.length > 0) {
      const targetLower = OLLAMA_MODEL.toLowerCase();
      const hasModel = data.models.some(m => {
        const name = (m.name || m.model || '').toLowerCase();
        return name === targetLower || name.startsWith(`${targetLower}:`);
      });
      if (!hasModel) {
        return {
          ok: false,
          reason: `Ollama model "${OLLAMA_MODEL}" not found locally`,
        };
      }
    }
    return { ok: true };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      reason: isAbort ? 'Ollama health check timed out' : 'Ollama is offline',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function callOllamaChat(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  expectJson: boolean
): Promise<
  | { ok: true; content: string; tokenUsage?: PromptTokenUsage }
  | { ok: false; reason: string }
> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OLLAMA_CHAT_TIMEOUT_MS);

  try {
    const payload: Record<string, unknown> = {
      model: OLLAMA_MODEL,
      stream: false,
      think: false,
      options: {
        temperature: expectJson ? 0.1 : 0.25,
      },
      messages,
    };
    if (expectJson) {
      payload.format = 'json';
    }

    const res = await fetch(OLLAMA_CHAT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      return {
        ok: false,
        reason: `Ollama HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 120)}` : ''}`,
      };
    }

    const data = (await res.json()) as {
      message?: { content?: string };
      response?: string;
      error?: string;
      prompt_eval_count?: number;
      eval_count?: number;
    };

    if (data.error) {
      return { ok: false, reason: `Ollama error: ${data.error}` };
    }

    const content = (data.message?.content ?? data.response ?? '').trim();
    if (!content) {
      return { ok: false, reason: 'Ollama returned an empty response' };
    }

    const inputTokens =
      typeof data.prompt_eval_count === 'number' && Number.isFinite(data.prompt_eval_count)
        ? data.prompt_eval_count
        : undefined;
    const outputTokens =
      typeof data.eval_count === 'number' && Number.isFinite(data.eval_count)
        ? data.eval_count
        : undefined;
    const tokenUsage: PromptTokenUsage | undefined =
      inputTokens !== undefined || outputTokens !== undefined
        ? {
            inputTokens,
            outputTokens,
            totalTokens: (inputTokens ?? 0) + (outputTokens ?? 0),
          }
        : undefined;

    return { ok: true, content, tokenUsage };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      reason: isAbort
        ? `Ollama timed out after ${Math.round(OLLAMA_CHAT_TIMEOUT_MS / 1000)}s`
        : 'Ollama connection failed (offline)',
    };
  } finally {
    clearTimeout(timer);
  }
}

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let pos = 0;
  while (true) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    count += 1;
    pos = idx + needle.length;
  }
  return count;
}

async function validateSyntaxBeforeWrite(
  filePath: string,
  content: string
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const ext = path.extname(filePath).toLowerCase();
  try {
    if (ext === '.json') {
      JSON.parse(content);
      return { ok: true };
    }
    if (ext === '.ts' || ext === '.tsx' || ext === '.js' || ext === '.jsx') {
      const lang =
        ext === '.tsx' ? 'tsx' : ext === '.ts' ? 'ts' : ext === '.jsx' ? 'jsx' : 'js';
      await transformWithOxc(content, filePath, { lang });
      return { ok: true };
    }
    if (ext === '.css') {
      let depth = 0;
      for (const ch of content) {
        if (ch === '{') depth += 1;
        else if (ch === '}') depth -= 1;
        if (depth < 0) {
          return { ok: false, reason: 'Unbalanced closing brace in generated CSS' };
        }
      }
      if (depth !== 0) {
        return { ok: false, reason: 'Unclosed brace in generated CSS' };
      }
      return { ok: true };
    }
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message.split('\n')[0] : 'Syntax check failed';
    return { ok: false, reason: `Invalid generated syntax (${msg})` };
  }
}

function runNpmBuildVerification(
  projectRoot: string
): Promise<{ ok: true } | { ok: false; reason: string }> {
  return new Promise(resolve => {
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const child = spawn(npmCmd, ['run', 'build'], {
      cwd: projectRoot,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    });

    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // ignore kill error
      }
      resolve({ ok: false, reason: 'npm run build timed out after 30s' });
    }, 30_000);

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', err => {
      clearTimeout(timer);
      resolve({ ok: false, reason: `Failed to run npm run build: ${err.message}` });
    });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) {
        resolve({ ok: true });
        return;
      }
      const detail = (stderr.trim() || stdout.trim()).split(/\r?\n/).slice(-3).join(' | ');
      resolve({
        ok: false,
        reason: detail ? `npm run build failed: ${detail.slice(0, 220)}` : `npm run build exited with code ${code ?? 'unknown'}`,
      });
    });
  });
}

function mergeTokenUsage(
  a?: PromptTokenUsage,
  b?: PromptTokenUsage
): PromptTokenUsage | undefined {
  if (!a && !b) return undefined;
  const inputTokens =
    a?.inputTokens !== undefined || b?.inputTokens !== undefined
      ? (a?.inputTokens ?? 0) + (b?.inputTokens ?? 0)
      : undefined;
  const outputTokens =
    a?.outputTokens !== undefined || b?.outputTokens !== undefined
      ? (a?.outputTokens ?? 0) + (b?.outputTokens ?? 0)
      : undefined;
  const totalTokens =
    inputTokens !== undefined || outputTokens !== undefined
      ? (inputTokens ?? 0) + (outputTokens ?? 0)
      : undefined;
  return { inputTokens, outputTokens, totalTokens };
}

/**
 * Executes a simple local dev prompt via Ollama (`qwen3:8b`) with strict single-file
 * validation and `npm run build` verification. Returns `{ ok: false, fallbackReason }`
 * on offline/timeout/invalid change so the caller escalates seamlessly to Cloud (`agy`).
 */
export async function runLocalOllamaJob(
  input: LocalExecutionInput
): Promise<LocalExecutionResult> {
  const health = await checkOllamaAvailability();
  if (!health.ok) {
    return { ok: false, fallbackReason: health.reason };
  }

  let accumulatedUsage: PromptTokenUsage | undefined;
  const display = input.displayPrompt.trim();
  const isReadOnlyPrompt =
    READ_ONLY_INTENT_REGEX.test(display) && !EDIT_INTENT_REGEX.test(display);

  // 1. Direct read-only / log-summary path (no file edits needed)
  if (
    isReadOnlyPrompt &&
    !input.selectionSummary &&
    extractMentionedFilenames(display).length === 0
  ) {
    const chatRes = await callOllamaChat(
      [
        {
          role: 'system',
          content:
            'You are a concise local dev assistant for Idlewood (Three.js + Vite + TypeScript medieval RPG; world/worldLayout.json single source of truth; docs/art-style.md chunky low-poly PBR; 2.0m x 2.0m modular building grid). Answer or summarize clearly in 2-6 short lines. If the request actually requires editing files or inspecting the codebase, reply with exact text: ESCALATE_TO_CLOUD',
        },
        { role: 'user', content: input.prompt },
      ],
      false
    );

    if (!chatRes.ok) {
      return { ok: false, fallbackReason: chatRes.reason };
    }
    accumulatedUsage = mergeTokenUsage(accumulatedUsage, chatRes.tokenUsage);

    const answer = stripThinkAndFences(chatRes.content);
    if (!answer || answer.includes('ESCALATE_TO_CLOUD')) {
      return {
        ok: false,
        fallbackReason: 'Local model requested cloud escalation',
      };
    }

    return { ok: true, response: answer, tokenUsage: accumulatedUsage };
  }

  // 2. Single-file isolated edit (or single-file explanation)
  const editableFiles = collectEditableFiles(input.projectRoot);
  if (editableFiles.length === 0) {
    return { ok: false, fallbackReason: 'No editable src/ files found' };
  }

  let targetFile = matchSingleFileHeuristically(
    editableFiles,
    display,
    input.selectionSummary
  );

  if (!targetFile) {
    const fileListText = editableFiles
      .map(f => `- ${f.relPath}: ${f.description}`)
      .join('\n');

    const pickRes = await callOllamaChat(
      [
        {
          role: 'system',
          content: [
            'You route simple single-file dev tweaks for Idlewood (Three.js + Vite + TypeScript).',
            'Choose ONE exact file path from the list below if this request can be completed safely in a single file, or escalate if it needs multiple files, world/worldLayout.json edits, modular building work, or complex logic.',
            'Return strict JSON ONLY with one of these shapes:',
            '{"action":"select_file","path":"<exact relative path from list>"}',
            '{"action":"answer","summary":"<short direct answer if no file needed>"}',
            '{"action":"escalate","reason":"<short reason>"}',
            '',
            'Editable files:',
            fileListText,
          ].join('\n'),
        },
        { role: 'user', content: input.prompt },
      ],
      true
    );

    if (!pickRes.ok) {
      return { ok: false, fallbackReason: pickRes.reason };
    }
    accumulatedUsage = mergeTokenUsage(accumulatedUsage, pickRes.tokenUsage);

    const picked = parseStrictJsonObject(pickRes.content);
    if (!picked || typeof picked.action !== 'string') {
      return { ok: false, fallbackReason: 'Ollama returned invalid routing JSON' };
    }

    if (picked.action === 'escalate') {
      const reason =
        typeof picked.reason === 'string' && picked.reason.trim()
          ? picked.reason.trim()
          : 'Task requires cloud agent';
      return { ok: false, fallbackReason: `Local model escalated: ${reason}` };
    }

    if (picked.action === 'answer') {
      if (EDIT_INTENT_REGEX.test(display) && !isReadOnlyPrompt) {
        return {
          ok: false,
          fallbackReason: 'Local model returned text instead of a file edit',
        };
      }
      const summary = typeof picked.summary === 'string' ? picked.summary.trim() : '';
      if (!summary) {
        return { ok: false, fallbackReason: 'Ollama returned empty answer' };
      }
      return { ok: true, response: summary, tokenUsage: accumulatedUsage };
    }

    if (picked.action === 'select_file' && typeof picked.path === 'string') {
      const norm = picked.path.replace(/\\/g, '/').replace(/^\.\//, '').trim();
      targetFile = editableFiles.find(f => f.relPath === norm) ?? null;
    }

    if (!targetFile) {
      return {
        ok: false,
        fallbackReason: 'Ollama could not identify a valid single target file',
      };
    }
  }

  const safeAbsPath = isAllowedEditablePath(input.projectRoot, targetFile.relPath);
  if (!safeAbsPath) {
    return {
      ok: false,
      fallbackReason: `Target file "${targetFile.relPath}" is restricted to cloud agent`,
    };
  }

  const rawFileContent = fs.readFileSync(safeAbsPath, 'utf8');
  const usesCrlf = rawFileContent.includes('\r\n');
  const normalizedContent = rawFileContent.replace(/\r\n/g, '\n');

  const { excerpt, truncated } = buildFileExcerpt(
    normalizedContent,
    display,
    input.selectionSummary
  );
  if (!excerpt) {
    return {
      ok: false,
      fallbackReason: `File "${targetFile.relPath}" is too large to localize safely for local model`,
    };
  }

  const editRes = await callOllamaChat(
    [
      {
        role: 'system',
        content: [
          'You are a careful single-file code editor for Idlewood (Three.js + Vite + TypeScript).',
          'Follow docs/art-style.md (chunky faceted low-poly medieval PBR, matte roughness) and keep 2.0m x 2.0m modular grid alignment.',
          'Return strict JSON ONLY in ONE of these exact formats:',
          '1) To edit the file:',
          '{"action":"edit","summary":"1 sentence describing the exact change","edits":[{"find":"exact unique text copied verbatim from the file","replace":"updated replacement text"}]}',
          '2) If the user only asked a question/explanation (no edit requested):',
          '{"action":"answer","summary":"concise answer"}',
          '3) If the request requires another file, multiple files, or you are unsure of the exact edit:',
          '{"action":"escalate","reason":"short reason"}',
          '',
          'Rules:',
          '- Every "find" string MUST appear verbatim and uniquely (exactly once) in the provided file content.',
          '- Make minimal, targeted edits only. Keep valid TypeScript/CSS syntax (no unused locals/parameters).',
          '- Never invent APIs or delete unrelated code.',
        ].join('\n'),
      },
      {
        role: 'user',
        content: [
          `Target File: ${targetFile.relPath}${truncated ? ' (relevant excerpt)' : ''}`,
          '',
          'User Prompt:',
          input.prompt,
          '',
          'File Content:',
          '```',
          excerpt,
          '```',
        ].join('\n'),
      },
    ],
    true
  );

  if (!editRes.ok) {
    return { ok: false, fallbackReason: editRes.reason };
  }
  accumulatedUsage = mergeTokenUsage(accumulatedUsage, editRes.tokenUsage);

  const parsed = parseStrictJsonObject(editRes.content);
  if (!parsed || typeof parsed.action !== 'string') {
    return { ok: false, fallbackReason: 'Ollama returned malformed edit JSON' };
  }

  if (parsed.action === 'escalate') {
    const reason =
      typeof parsed.reason === 'string' && parsed.reason.trim()
        ? parsed.reason.trim()
        : 'Needs cloud agent';
    return { ok: false, fallbackReason: `Local model escalated: ${reason}` };
  }

  if (parsed.action === 'answer') {
    if (EDIT_INTENT_REGEX.test(display) && !isReadOnlyPrompt) {
      return {
        ok: false,
        fallbackReason: 'Ollama did not produce a file edit for an edit request',
      };
    }
    const summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : '';
    if (!summary) {
      return { ok: false, fallbackReason: 'Ollama returned empty answer' };
    }
    return { ok: true, response: summary, tokenUsage: accumulatedUsage };
  }

  if (parsed.action !== 'edit' || !Array.isArray(parsed.edits) || parsed.edits.length === 0) {
    return { ok: false, fallbackReason: 'Ollama returned no valid edits' };
  }

  if (parsed.edits.length > 10) {
    return { ok: false, fallbackReason: 'Ollama returned too many edits for a simple local tweak' };
  }

  let updatedNormalized = normalizedContent;
  for (const rawEdit of parsed.edits) {
    if (!rawEdit || typeof rawEdit !== 'object') {
      return { ok: false, fallbackReason: 'Ollama returned an invalid edit entry' };
    }
    const editObj = rawEdit as { find?: unknown; replace?: unknown };
    if (typeof editObj.find !== 'string' || typeof editObj.replace !== 'string') {
      return { ok: false, fallbackReason: 'Ollama edit missing string find/replace' };
    }
    const findStr = editObj.find.replace(/\r\n/g, '\n');
    const replaceStr = editObj.replace.replace(/\r\n/g, '\n');
    if (!findStr || findStr === replaceStr) {
      return { ok: false, fallbackReason: 'Ollama returned an empty or no-op edit' };
    }

    const matches = countOccurrences(updatedNormalized, findStr);
    if (matches !== 1) {
      return {
        ok: false,
        fallbackReason:
          matches === 0
            ? `Ollama edit target not found in ${targetFile.relPath}`
            : `Ollama edit target matched ${matches} places in ${targetFile.relPath}`,
      };
    }

    updatedNormalized = updatedNormalized.replace(findStr, replaceStr);
  }

  if (updatedNormalized === normalizedContent) {
    return { ok: false, fallbackReason: 'Ollama produced a no-op change' };
  }

  if (
    !DELETE_INTENT_REGEX.test(display) &&
    normalizedContent.length > 500 &&
    updatedNormalized.length < normalizedContent.length * 0.65
  ) {
    return {
      ok: false,
      fallbackReason: 'Ollama edit removed too much code unexpectedly',
    };
  }

  const syntaxCheck = await validateSyntaxBeforeWrite(safeAbsPath, updatedNormalized);
  if (!syntaxCheck.ok) {
    return { ok: false, fallbackReason: syntaxCheck.reason };
  }

  const finalContent = usesCrlf
    ? updatedNormalized.replace(/\n/g, '\r\n')
    : updatedNormalized;
  fs.writeFileSync(safeAbsPath, finalContent, 'utf8');

  // Verify TypeScript + Vite build passes cleanly; roll back and escalate on failure
  const buildCheck = await runNpmBuildVerification(input.projectRoot);
  if (!buildCheck.ok) {
    fs.writeFileSync(safeAbsPath, rawFileContent, 'utf8');
    return { ok: false, fallbackReason: buildCheck.reason };
  }

  const summary =
    typeof parsed.summary === 'string' && parsed.summary.trim()
      ? parsed.summary.trim()
      : `Updated ${targetFile.relPath}.`;

  return {
    ok: true,
    editedFile: targetFile.relPath,
    tokenUsage: accumulatedUsage,
    response: `${summary}\n(${targetFile.relPath} via local ${OLLAMA_MODEL} • npm run build passed)`,
  };
}
