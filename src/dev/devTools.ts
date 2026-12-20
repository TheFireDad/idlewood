import * as THREE from 'three';
import type { EditableObject } from '../systems/types.ts';

export interface DevToolsHooks {
  scene: THREE.Scene;
  camera: THREE.Camera;
  canvas: HTMLCanvasElement;
  getEditableObjects: () => EditableObject[];
  isWorldEditorActive: () => boolean;
  onTeleport: (x: number, z: number) => void;
  onToggleFlyMode: () => boolean;
  onToggleDevMode: () => void;
  onOpenChange: (open: boolean) => void;
}

interface SelectedObjectContext {
  id?: string;
  name: string;
  objectType: string;
  geometryType: string;
  hitPoint: { x: number; y: number; z: number };
  center: { x: number; y: number; z: number };
  size: { x: number; y: number; z: number };
}

interface UploadedAttachment {
  filename: string;
  category: 'model' | 'texture' | 'audio';
  publicPath: string;
  repoPath: string;
  sizeBytes: number;
}

type RouteMode = 'auto' | 'local' | 'gemini' | 'claude';
type ResolvedRoute = 'local' | 'gemini' | 'claude';

interface PromptTokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

function normalizeResolvedRoute(raw: unknown): ResolvedRoute | undefined {
  if (raw === 'local' || raw === 'gemini' || raw === 'claude') return raw;
  if (raw === 'cloud') return 'gemini';
  return undefined;
}

function formatRouteBadgeLabel(route: ResolvedRoute): string {
  if (route === 'local') return 'LOCAL';
  if (route === 'claude') return 'CLAUDE';
  return 'GEMINI';
}

function formatTokenUsage(usage?: PromptTokenUsage): string {
  if (!usage) return '';
  if (typeof usage.inputTokens === 'number' && typeof usage.outputTokens === 'number') {
    return `${usage.inputTokens.toLocaleString()} in / ${usage.outputTokens.toLocaleString()} out tok`;
  }
  if (typeof usage.totalTokens === 'number') {
    return `${usage.totalTokens.toLocaleString()} tok`;
  }
  return '';
}

interface QuotaWindowInfo {
  remainingPercent: number;
  remainingFraction: number;
  resetTime?: string;
  description?: string;
}

interface QuotaGroupInfo {
  name: string;
  description?: string;
  fiveHour?: QuotaWindowInfo;
  weekly?: QuotaWindowInfo;
}

interface PoolQuotaSummary {
  fiveHour: number | null;
  weekly: number | null;
  fiveHourReset: string | null;
  weeklyReset: string | null;
}

interface QuotaSnapshot {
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

interface ChatEntry {
  id: string;
  prompt: string;
  response: string;
  status: 'done' | 'error' | 'local';
  timestamp: number;
  durationSeconds?: number;
  tokenUsage?: PromptTokenUsage;
  selectionSummary?: string;
  attachmentPaths?: string[];
  routeTarget?: ResolvedRoute;
  executedBy?: ResolvedRoute;
  modelLabel?: string;
  routeReason?: string;
  fallbackReason?: string;
}

interface ServerPromptJob {
  id: string;
  displayPrompt: string;
  selectionSummary?: string;
  attachmentPaths?: string[];
  routeMode?: RouteMode;
  routeTarget?: ResolvedRoute;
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
  durationSeconds?: number;
  tokenUsage?: PromptTokenUsage;
  stderr?: string;
  error?: string;
}

interface PersistedState {
  open: boolean;
  historyOpen: boolean;
  routeMode: RouteMode;
  conversationId: string | null;
  resetNextConversation: boolean;
  entries: ChatEntry[];
  attachments: UploadedAttachment[];
  seenJobIds: string[];
}

const SUPPORTED_UPLOAD_EXTS = new Set([
  '.glb',
  '.gltf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.mp3',
  '.wav',
  '.ogg',
]);

const IDLEWOOD_TELEPORT_SPOTS: Record<string, { label: string; x: number; z: number }> = {
  spawn: { label: 'Spawn Point', x: 0, z: 10 },
  crossroads: { label: 'Idlewood Crossroads', x: 0, z: 0 },
  inn: { label: 'Idlewood Inn', x: -14, z: -7 },
  blacksmith: { label: 'Blacksmith Forge', x: 15, z: -6 },
  apothecary: { label: 'Apothecary Cottage', x: -18, z: 18 },
  tailor: { label: 'Tailor Shop', x: 14, z: 18 },
  leatherworker: { label: 'Leatherworker & Butcher', x: 28, z: -4 },
  farm: { label: 'Idlewood Farmstead', x: -36, z: 26 },
  dock: { label: 'Lake Dock', x: 44, z: 40 },
  lake: { label: 'Idlewood Lake Shore', x: 40, z: 46 },
  grove: { label: 'Western Grove', x: -58, z: -12 },
  lumberjack: { label: 'Lumberjack Camp', x: -48, z: -4 },
  quarry: { label: 'North Quarry', x: 8, z: -58 },
  hunting: { label: 'South Outskirts', x: -12, z: 68 },
};

const STORAGE_KEY = 'idlewood_dev_ai_prompt_v1';
const STYLE_ELEMENT_ID = 'idlewood-dev-ai-drawer-styles';
const HIGHLIGHT_GROUP_NAME = '__DevRaycasterHighlight__';

function injectDevStyles(): void {
  if (document.getElementById(STYLE_ELEMENT_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
    .dev-ai-drawer {
      position: fixed;
      right: 16px;
      bottom: 16px;
      width: min(440px, calc(100vw - 32px));
      max-height: min(74vh, 620px);
      display: none;
      flex-direction: column;
      background: rgba(13, 19, 28, 0.9);
      border: 1px solid rgba(78, 205, 196, 0.45);
      backdrop-filter: blur(14px);
      border-radius: 14px;
      box-shadow: 0 18px 48px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.05) inset;
      z-index: 45;
      pointer-events: auto;
      overflow: visible;
      color: #f4f6f9;
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    }

    .dev-ai-drawer.open {
      display: flex;
    }

    .dev-ai-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 12px;
      background: rgba(255, 255, 255, 0.04);
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 14px 14px 0 0;
      flex-shrink: 0;
    }

    .dev-ai-title-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .dev-ai-badge {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      padding: 2px 6px;
      border-radius: 5px;
      background: rgba(78, 205, 196, 0.2);
      color: #4ecdc4;
      border: 1px solid rgba(78, 205, 196, 0.45);
      flex-shrink: 0;
    }

    .dev-ai-title {
      font-size: 13px;
      font-weight: 700;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .dev-ai-conv-pill {
      font-size: 10px;
      color: #9db0c4;
      background: rgba(255, 255, 255, 0.07);
      padding: 2px 6px;
      border-radius: 999px;
      font-family: Consolas, monospace;
      flex-shrink: 0;
    }

    .dev-ai-actions {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
    }

    .dev-ai-icon-btn {
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.12);
      color: #dce4ee;
      font-size: 11px;
      font-weight: 600;
      padding: 4px 8px;
      border-radius: 7px;
      cursor: pointer;
      transition: background 0.12s ease, border-color 0.12s ease;
    }

    .dev-ai-icon-btn:hover {
      background: rgba(255, 255, 255, 0.16);
      border-color: rgba(255, 255, 255, 0.25);
    }

    .dev-ai-icon-btn.active {
      background: rgba(78, 205, 196, 0.2);
      border-color: rgba(78, 205, 196, 0.55);
      color: #7eeae2;
    }

    .dev-ai-body {
      flex: 1 1 auto;
      min-height: 0;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      overflow-y: auto;
    }

    .dev-ai-body.empty {
      display: none;
    }

    .dev-ai-hint {
      font-size: 11px;
      color: #9bb0c4;
      line-height: 1.45;
      background: rgba(255, 255, 255, 0.04);
      border: 1px dashed rgba(255, 255, 255, 0.12);
      border-radius: 8px;
      padding: 8px 10px;
    }

    .dev-ai-loading {
      display: none;
      align-items: flex-start;
      gap: 10px;
      margin: 0 12px 6px 12px;
      padding: 9px 11px;
      border-radius: 9px;
      background: rgba(78, 205, 196, 0.12);
      border: 1px solid rgba(78, 205, 196, 0.35);
      font-size: 12px;
      line-height: 1.42;
      color: #c8f7f3;
      max-height: 116px;
      overflow-y: auto;
      flex-shrink: 0;
    }

    .dev-ai-loading.visible {
      display: flex;
      margin-top: 6px;
    }

    .dev-ai-loading-text {
      flex: 1;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      word-break: break-word;
      user-select: text;
    }

    .dev-ai-spinner {
      width: 14px;
      height: 14px;
      margin-top: 2px;
      border: 2px solid rgba(78, 205, 196, 0.28);
      border-top-color: #4ecdc4;
      border-radius: 50%;
      animation: devAiSpin 0.8s linear infinite;
      flex-shrink: 0;
    }

    @keyframes devAiSpin {
      to {
        transform: rotate(360deg);
      }
    }

    .dev-ai-latest {
      display: none;
      flex-direction: column;
      gap: 4px;
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid rgba(255, 255, 255, 0.11);
      border-radius: 10px;
      padding: 9px 11px;
    }

    .dev-ai-latest.visible {
      display: flex;
    }

    .dev-ai-latest.error {
      border-color: rgba(239, 71, 111, 0.55);
      background: rgba(239, 71, 111, 0.1);
    }

    .dev-ai-msg-meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      font-size: 10px;
      color: #93a7bc;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      font-weight: 700;
    }

    .dev-ai-msg-meta-right {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-family: Consolas, monospace;
      text-transform: none;
      letter-spacing: 0;
    }

    .dev-ai-model-chip {
      font-size: 10px;
      font-weight: 600;
      color: #c5d7ea;
      font-family: Consolas, monospace;
      text-transform: none;
      letter-spacing: 0;
    }

    .dev-ai-route-reason {
      font-size: 10px;
      color: #8ea6be;
      font-family: Consolas, monospace;
    }

    .dev-ai-msg-prompt {
      font-size: 12px;
      color: #f2a65a;
      font-weight: 600;
      user-select: text;
      word-break: break-word;
    }

    .dev-ai-msg-response {
      font-size: 12.5px;
      line-height: 1.48;
      color: #eef3f8;
      white-space: pre-wrap;
      word-break: break-word;
      user-select: text;
    }

    .dev-ai-history {
      display: none;
      flex-direction: column;
      gap: 8px;
    }

    .dev-ai-history.open {
      display: flex;
    }

    .dev-ai-history-item {
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid rgba(255, 255, 255, 0.09);
      border-radius: 9px;
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .dev-ai-history-item.error {
      border-color: rgba(239, 71, 111, 0.45);
    }

    .dev-ai-selection-bar {
      display: none;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 10px;
      margin: 6px 12px 6px 12px;
      background: rgba(242, 166, 90, 0.14);
      border: 1px solid rgba(242, 166, 90, 0.48);
      border-radius: 8px;
      font-size: 11px;
      color: #ffe8c8;
      flex-shrink: 0;
    }

    .dev-ai-selection-bar.visible {
      display: flex;
    }

    .dev-ai-selection-text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-family: Consolas, monospace;
      user-select: text;
    }

    .dev-ai-clear-chip {
      background: rgba(255, 255, 255, 0.14);
      border: 1px solid rgba(255, 255, 255, 0.22);
      color: #fff;
      font-size: 10px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 999px;
      cursor: pointer;
      flex-shrink: 0;
    }

    .dev-ai-clear-chip:hover {
      background: rgba(239, 71, 111, 0.72);
      border-color: rgba(239, 71, 111, 0.9);
    }

    .dev-ai-footer {
      padding: 8px 12px 11px 12px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      background: rgba(8, 12, 18, 0.45);
      border-radius: 0 0 14px 14px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      flex-shrink: 0;
    }

    .dev-ai-input-row {
      display: flex;
      gap: 8px;
      align-items: flex-end;
    }

    .dev-ai-textarea {
      flex: 1;
      resize: none;
      min-height: 38px;
      max-height: 160px;
      overflow-y: auto;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      word-break: break-word;
      background: rgba(9, 14, 20, 0.92);
      border: 1px solid rgba(255, 255, 255, 0.18);
      border-radius: 9px;
      padding: 8px 10px;
      color: #fff;
      font-family: inherit;
      font-size: 13px;
      line-height: 1.4;
      outline: none;
      user-select: text;
    }

    .dev-ai-textarea:focus {
      border-color: rgba(78, 205, 196, 0.72);
      box-shadow: 0 0 0 2px rgba(78, 205, 196, 0.16);
    }

    .dev-ai-send-btn {
      background: linear-gradient(135deg, #4ecdc4, #2ca6a4);
      color: #0b131b;
      border: none;
      border-radius: 9px;
      padding: 9px 14px;
      font-size: 12px;
      font-weight: 800;
      cursor: pointer;
      flex-shrink: 0;
      height: 38px;
    }

    .dev-ai-send-btn:disabled {
      opacity: 0.48;
      cursor: not-allowed;
    }

    .dev-ai-subhint {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-size: 10px;
      color: #7f95ab;
    }

    .dev-ai-attachments {
      display: none;
      flex-wrap: wrap;
      gap: 6px;
      padding: 0 12px 6px 12px;
      flex-shrink: 0;
    }

    .dev-ai-attachments.visible {
      display: flex;
    }

    .dev-ai-attach-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-width: 100%;
      padding: 4px 8px;
      border-radius: 999px;
      background: rgba(78, 205, 196, 0.14);
      border: 1px solid rgba(78, 205, 196, 0.45);
      color: #dcfaf7;
      font-size: 11px;
      font-family: Consolas, monospace;
    }

    .dev-ai-attach-tag {
      font-size: 9px;
      font-weight: 800;
      padding: 1px 5px;
      border-radius: 4px;
      background: rgba(78, 205, 196, 0.28);
      color: #7eeae2;
      font-family: 'Segoe UI', system-ui, sans-serif;
      text-transform: uppercase;
    }

    .dev-ai-attach-tag.texture {
      background: rgba(242, 166, 90, 0.28);
      color: #ffd09b;
    }

    .dev-ai-attach-tag.audio {
      background: rgba(147, 130, 255, 0.28);
      color: #cfc6ff;
    }

    .dev-ai-attach-path {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 260px;
      user-select: text;
    }

    .dev-ai-attach-remove {
      background: transparent;
      border: none;
      color: #b8d8d6;
      font-size: 13px;
      font-weight: 700;
      line-height: 1;
      padding: 0 2px;
      cursor: pointer;
    }

    .dev-ai-attach-remove:hover {
      color: #ff6b8b;
    }

    .dev-ai-upload-status {
      display: none;
      align-items: center;
      gap: 8px;
      margin: 0 12px 6px 12px;
      padding: 6px 10px;
      border-radius: 8px;
      font-size: 11px;
      background: rgba(78, 205, 196, 0.12);
      border: 1px solid rgba(78, 205, 196, 0.35);
      color: #c8f7f3;
      flex-shrink: 0;
    }

    .dev-ai-upload-status.visible {
      display: flex;
    }

    .dev-ai-upload-status.error {
      background: rgba(239, 71, 111, 0.14);
      border-color: rgba(239, 71, 111, 0.5);
      color: #ffd0dc;
    }

    .dev-ai-drop-overlay {
      position: fixed;
      inset: 14px;
      border-radius: 18px;
      border: 2px dashed rgba(78, 205, 196, 0.85);
      background: rgba(10, 18, 28, 0.56);
      backdrop-filter: blur(4px);
      z-index: 60;
      pointer-events: none;
      display: none;
      align-items: center;
      justify-content: center;
      flex-direction: column;
      gap: 8px;
      text-align: center;
      box-shadow: 0 0 0 1px rgba(78, 205, 196, 0.22) inset, 0 24px 60px rgba(0, 0, 0, 0.45);
    }

    .dev-ai-drop-overlay.visible {
      display: flex;
    }

    .dev-ai-drop-title {
      font-size: 18px;
      font-weight: 800;
      color: #7eeae2;
      letter-spacing: 0.02em;
    }

    .dev-ai-drop-sub {
      font-size: 12.5px;
      color: #d8e4ef;
      max-width: 460px;
      line-height: 1.45;
    }

    .dev-ai-queue-bar {
      display: none;
      flex-direction: column;
      gap: 6px;
      padding: 7px 12px;
      max-height: 155px;
      overflow-y: auto;
      border-top: 1px solid rgba(255, 255, 255, 0.06);
      background: rgba(255, 255, 255, 0.025);
      flex-shrink: 0;
    }

    .dev-ai-queue-bar.visible {
      display: flex;
    }

    .dev-ai-queue-label {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #93a7bc;
    }

    .dev-ai-queue-chips {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .dev-ai-queue-chip {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      width: 100%;
      padding: 6px 8px;
      border-radius: 9px;
      background: rgba(147, 130, 255, 0.16);
      border: 1px solid rgba(147, 130, 255, 0.45);
      color: #e6e2ff;
      font-size: 11.5px;
      line-height: 1.38;
    }

    .dev-ai-queue-num {
      font-size: 9px;
      font-weight: 800;
      padding: 2px 5px;
      margin-top: 1px;
      border-radius: 4px;
      background: rgba(147, 130, 255, 0.32);
      color: #d6ceff;
      font-family: Consolas, monospace;
      flex-shrink: 0;
    }

    .dev-ai-queue-text {
      flex: 1;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      word-break: break-word;
      user-select: text;
    }

    .dev-ai-queue-model {
      font-size: 9.5px;
      color: #b7c8e0;
      font-family: Consolas, monospace;
    }

    .dev-ai-queue-cancel {
      background: transparent;
      border: none;
      color: #c5bdf5;
      font-size: 14px;
      font-weight: 700;
      line-height: 1;
      padding: 0 2px;
      cursor: pointer;
      flex-shrink: 0;
    }

    .dev-ai-queue-cancel:hover {
      color: #ff6b8b;
    }

    .dev-ai-route-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px;
    }

    .dev-ai-route-toggle {
      display: inline-flex;
      align-items: center;
      padding: 2px;
      border-radius: 7px;
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.12);
      gap: 2px;
    }

    .dev-ai-route-btn {
      background: transparent;
      border: none;
      color: #8fa4ba;
      font-size: 9px;
      font-weight: 800;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      padding: 3px 6px;
      border-radius: 5px;
      cursor: pointer;
      transition: background 0.12s ease, color 0.12s ease;
    }

    .dev-ai-route-btn:hover {
      color: #e4edf7;
      background: rgba(255, 255, 255, 0.08);
    }

    .dev-ai-route-btn.active.auto {
      background: rgba(78, 205, 196, 0.24);
      color: #7eeae2;
      box-shadow: 0 0 0 1px rgba(78, 205, 196, 0.48) inset;
    }

    .dev-ai-route-btn.active.local {
      background: rgba(56, 217, 150, 0.24);
      color: #79f2be;
      box-shadow: 0 0 0 1px rgba(56, 217, 150, 0.5) inset;
    }

    .dev-ai-route-btn.active.gemini {
      background: rgba(56, 189, 248, 0.24);
      color: #8be0ff;
      box-shadow: 0 0 0 1px rgba(56, 189, 248, 0.55) inset;
    }

    .dev-ai-route-btn.active.claude {
      background: rgba(249, 115, 22, 0.26);
      color: #fdba74;
      box-shadow: 0 0 0 1px rgba(249, 115, 22, 0.58) inset;
    }

    .dev-ai-route-badge {
      display: inline-flex;
      align-items: center;
      font-size: 9px;
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      padding: 2px 5px;
      border-radius: 4px;
      font-family: 'Segoe UI', system-ui, sans-serif;
      flex-shrink: 0;
      line-height: 1.1;
    }

    .dev-ai-route-badge.local {
      background: rgba(56, 217, 150, 0.22);
      color: #79f2be;
      border: 1px solid rgba(56, 217, 150, 0.54);
    }

    .dev-ai-route-badge.gemini {
      background: rgba(56, 189, 248, 0.22);
      color: #8be0ff;
      border: 1px solid rgba(56, 189, 248, 0.56);
    }

    .dev-ai-route-badge.claude {
      background: rgba(249, 115, 22, 0.24);
      color: #fdba74;
      border: 1px solid rgba(249, 115, 22, 0.58);
    }

    .dev-ai-queue-chip .dev-ai-route-badge {
      margin-top: 1px;
    }

    .dev-ai-loading-badge-wrap {
      display: inline-flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 5px;
      margin-right: 6px;
      vertical-align: middle;
    }

    .dev-ai-fallback-note {
      font-size: 10px;
      color: #ffd09b;
      font-family: Consolas, monospace;
    }

    .dev-ai-msg-meta-left {
      display: inline-flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
    }

    .dev-ai-quota-strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .dev-ai-quota-badges {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      min-width: 0;
    }

    .dev-ai-quota-item {
      position: relative;
      display: inline-flex;
      align-items: center;
    }

    .dev-ai-quota-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 7px;
      border-radius: 7px;
      font-size: 10px;
      font-weight: 700;
      font-family: Consolas, monospace;
      letter-spacing: 0.01em;
      border: 1px solid rgba(255, 255, 255, 0.15);
      background: rgba(255, 255, 255, 0.07);
      color: #b7c8da;
      cursor: default;
      transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
      white-space: nowrap;
    }

    .dev-ai-quota-badge.ok {
      background: rgba(56, 217, 150, 0.16);
      border-color: rgba(56, 217, 150, 0.5);
      color: #79f2be;
    }

    .dev-ai-quota-badge.warn {
      background: rgba(255, 209, 102, 0.22);
      border-color: rgba(255, 209, 102, 0.72);
      color: #ffe28a;
    }

    .dev-ai-quota-badge.critical {
      background: rgba(239, 71, 111, 0.24);
      border-color: rgba(239, 71, 111, 0.78);
      color: #ff94ac;
    }

    .dev-ai-quota-badge.na {
      background: rgba(255, 255, 255, 0.06);
      border-color: rgba(255, 255, 255, 0.14);
      color: #8ea2b8;
    }

    .dev-ai-quota-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: currentColor;
      flex-shrink: 0;
    }

    .dev-ai-quota-refresh {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.07);
      border: 1px solid rgba(255, 255, 255, 0.13);
      color: #b9cadb;
      font-size: 12px;
      line-height: 1;
      cursor: pointer;
      flex-shrink: 0;
      transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
    }

    .dev-ai-quota-refresh:hover {
      background: rgba(255, 255, 255, 0.16);
      border-color: rgba(255, 255, 255, 0.28);
      color: #ffffff;
    }

    .dev-ai-quota-refresh.spinning {
      animation: devAiSpin 0.8s linear infinite;
      pointer-events: none;
      color: #7eeae2;
    }

    .dev-ai-quota-tooltip {
      position: absolute;
      left: 0;
      bottom: calc(100% + 7px);
      width: 256px;
      padding: 8px 10px;
      border-radius: 10px;
      background: rgba(11, 17, 26, 0.96);
      border: 1px solid rgba(78, 205, 196, 0.38);
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.65);
      color: #e6eef7;
      font-size: 11px;
      line-height: 1.42;
      z-index: 55;
      opacity: 0;
      visibility: hidden;
      transform: translateY(4px);
      transition: opacity 0.14s ease, transform 0.14s ease, visibility 0.14s ease;
      pointer-events: none;
    }

    .dev-ai-quota-tooltip.align-right {
      left: auto;
      right: 0;
    }

    .dev-ai-quota-item:hover .dev-ai-quota-tooltip,
    .dev-ai-quota-item:focus-within .dev-ai-quota-tooltip {
      opacity: 1;
      visibility: visible;
      transform: translateY(0);
    }

    .dev-ai-quota-tt-title {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #7eeae2;
      margin-bottom: 5px;
    }

    .dev-ai-quota-tt-group {
      padding: 5px 0;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
    }

    .dev-ai-quota-tt-group:first-of-type {
      border-top: none;
      padding-top: 0;
    }

    .dev-ai-quota-tt-row {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      color: #c5d5e6;
      font-family: Consolas, monospace;
      font-size: 10.5px;
    }

    .dev-ai-quota-tt-reset {
      color: #8fa6bd;
      font-size: 10px;
      text-align: right;
    }

    .dev-ai-quota-tt-foot {
      margin-top: 6px;
      padding-top: 5px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      font-size: 10px;
      color: #8097ae;
      display: flex;
      justify-content: space-between;
    }
  `;
  document.head.appendChild(style);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isInsideHighlightGroup(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.name === HIGHLIGHT_GROUP_NAME) return true;
    cur = cur.parent;
  }
  return false;
}

function resolveSelectableTarget(
  hitObj: THREE.Object3D,
  editableObjects: EditableObject[],
): { target: THREE.Object3D; editable?: EditableObject } {
  // Prefer matching an Idlewood worldLayout editable object (buildings, NPCs, props, dock, sheep pen)
  let cursor: THREE.Object3D | null = hitObj;
  while (cursor) {
    const match = editableObjects.find(o => o.mesh === cursor);
    if (match) {
      return { target: match.mesh, editable: match };
    }
    cursor = cursor.parent;
  }

  // Fallback to nearest named Object3D above generic containers
  const ignoredNames = new Set(['', 'overworld_root', 'dev_road_overlay']);
  let bestNamed: THREE.Object3D | null = null;
  let cur: THREE.Object3D | null = hitObj;
  while (cur && cur.parent) {
    if (cur.name && !ignoredNames.has(cur.name)) {
      bestNamed = cur;
      break;
    }
    cur = cur.parent;
  }
  return { target: bestNamed ?? hitObj };
}

/**
 * Dev-only Spawn-style backtick (`) AI Prompt Console + 3D Click-to-Select Raycaster
 * + Local Vite `agy`/Ollama Bridge + Live Quota Display.
 * Dynamically imported ONLY under `if (import.meta.env.DEV && isLocalHost)` so Vite
 * strips it completely from production builds.
 */
export class DevTools {
  private readonly drawerEl: HTMLDivElement;
  private readonly bodyEl: HTMLDivElement;
  private readonly hintEl: HTMLDivElement;
  private readonly loadingEl: HTMLDivElement;
  private readonly loadingTextEl: HTMLSpanElement;
  private readonly latestEl: HTMLDivElement;
  private readonly historyEl: HTMLDivElement;
  private readonly historyBtnEl: HTMLButtonElement;
  private readonly newChatBtnEl: HTMLButtonElement;
  private readonly convPillEl: HTMLSpanElement;
  private readonly selectionBarEl: HTMLDivElement;
  private readonly selectionTextEl: HTMLSpanElement;
  private readonly queueBarEl: HTMLDivElement;
  private readonly queueChipsEl: HTMLDivElement;
  private readonly queueLabelEl: HTMLDivElement;
  private readonly attachmentsEl: HTMLDivElement;
  private readonly uploadStatusEl: HTMLDivElement;
  private readonly dropOverlayEl: HTMLDivElement;
  private readonly textareaEl: HTMLTextAreaElement;
  private readonly sendBtnEl: HTMLButtonElement;
  private readonly routeToggleEl: HTMLDivElement;
  private readonly geminiQuotaBadgeEl: HTMLSpanElement;
  private readonly geminiQuotaTooltipEl: HTMLDivElement;
  private readonly claudeQuotaBadgeEl: HTMLSpanElement;
  private readonly claudeQuotaTooltipEl: HTMLDivElement;
  private readonly quotaRefreshBtnEl: HTMLButtonElement;
  private readonly subhintModeEl: HTMLSpanElement;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly hooks: DevToolsHooks;

  private highlightGroup: THREE.Group | null = null;
  private highlightWireMat: THREE.LineBasicMaterial | null = null;
  private highlightGlowMat: THREE.MeshBasicMaterial | null = null;

  private state: PersistedState;
  private selected: SelectedObjectContext | null = null;
  private activeJob: ServerPromptJob | null = null;
  private queuedJobs: ServerPromptJob[] = [];
  private quotaSnapshot: QuotaSnapshot | null = null;
  private quotaLoading = false;
  private dragDepth = 0;
  private loadingTimerId: number | null = null;
  private pollTimerId: number | null = null;
  private quotaPollTimerId: number | null = null;
  private uploadNoticeTimerId: number | null = null;
  private disposed = false;

  constructor(container: HTMLElement, hooks: DevToolsHooks) {
    this.hooks = hooks;
    injectDevStyles();
    this.state = this.loadState();

    this.drawerEl = document.createElement('div');
    this.drawerEl.className = 'dev-ai-drawer';
    this.drawerEl.innerHTML = `
      <div class="dev-ai-header">
        <div class="dev-ai-title-wrap">
          <span class="dev-ai-badge">DEV AI</span>
          <span class="dev-ai-title">Idlewood Prompt Console</span>
          <span class="dev-ai-conv-pill" id="dev-ai-conv">new</span>
        </div>
        <div class="dev-ai-actions">
          <button type="button" class="dev-ai-icon-btn" id="dev-ai-history-btn" title="Toggle session history">History</button>
          <button type="button" class="dev-ai-icon-btn" id="dev-ai-new-btn" title="Start a fresh agy conversation">New</button>
          <button type="button" class="dev-ai-icon-btn" id="dev-ai-close-btn" title="Close (\`)">×</button>
        </div>
      </div>

      <div class="dev-ai-body" id="dev-ai-body">
        <div class="dev-ai-hint" id="dev-ai-hint">
          Click any 3D object to attach Idlewood coordinates, or <strong>drag &amp; drop</strong> <code>.glb</code>, <code>.png/.jpg/.webp</code>, or <code>.mp3/.wav/.ogg</code> files anywhere on screen.<br />
          3-tier router: <strong>LOCAL</strong> (qwen3:8b) • <strong>GEMINI</strong> (default) • <strong>CLAUDE</strong> (Sonnet/Opus 5.5) with 15% quota failover.<br />
          Source of truth: <code>world/worldLayout.json</code> • Art style: <code>docs/art-style.md</code>. Local cmds: <code>/tp inn</code>, <code>/fly</code>, <code>/dev</code>, <code>/help</code>.
        </div>

        <div class="dev-ai-latest" id="dev-ai-latest"></div>
        <div class="dev-ai-history" id="dev-ai-history"></div>
      </div>

      <div class="dev-ai-loading" id="dev-ai-loading">
        <span class="dev-ai-spinner"></span>
        <span class="dev-ai-loading-text" id="dev-ai-loading-text">Antigravity working…</span>
      </div>

      <div class="dev-ai-queue-bar" id="dev-ai-queue-bar">
        <div class="dev-ai-queue-label" id="dev-ai-queue-label">Queued Prompts</div>
        <div class="dev-ai-queue-chips" id="dev-ai-queue-chips"></div>
      </div>

      <div class="dev-ai-selection-bar" id="dev-ai-selection-bar">
        <span class="dev-ai-selection-text" id="dev-ai-selection-text"></span>
        <button type="button" class="dev-ai-clear-chip" id="dev-ai-clear-sel">Clear selection ×</button>
      </div>

      <div class="dev-ai-attachments" id="dev-ai-attachments"></div>
      <div class="dev-ai-upload-status" id="dev-ai-upload-status"></div>

      <div class="dev-ai-footer">
        <div class="dev-ai-route-row">
          <div class="dev-ai-route-toggle" id="dev-ai-route-toggle" role="group" aria-label="Prompt routing mode">
            <button type="button" class="dev-ai-route-btn auto" data-route="auto" title="Auto 3-tier triage (LOCAL / GEMINI / CLAUDE) with 15% quota failover">AUTO</button>
            <button type="button" class="dev-ai-route-btn local" data-route="local" title="Local Ollama (qwen3:8b) with auto-escalation to Gemini/Claude">LOCAL</button>
            <button type="button" class="dev-ai-route-btn gemini" data-route="gemini" title="Antigravity default Gemini pool">GEMINI</button>
            <button type="button" class="dev-ai-route-btn claude" data-route="claude" title="Claude Sonnet 5.5 (or Opus 5.5 for heavy debugging/architecture)">CLAUDE</button>
          </div>
          <button type="button" class="dev-ai-quota-refresh" id="dev-ai-quota-refresh" title="Refresh Gemini &amp; Claude quota">↻</button>
        </div>
        <div class="dev-ai-quota-strip" id="dev-ai-quota-strip">
          <div class="dev-ai-quota-badges">
            <div class="dev-ai-quota-item">
              <span class="dev-ai-quota-badge na" id="dev-ai-quota-gem" tabindex="0">
                <span class="dev-ai-quota-dot"></span>
                <span>GEM …</span>
              </span>
              <div class="dev-ai-quota-tooltip" id="dev-ai-quota-gem-tt"></div>
            </div>
            <div class="dev-ai-quota-item">
              <span class="dev-ai-quota-badge na" id="dev-ai-quota-cld" tabindex="0">
                <span class="dev-ai-quota-dot"></span>
                <span>CLD …</span>
              </span>
              <div class="dev-ai-quota-tooltip align-right" id="dev-ai-quota-cld-tt"></div>
            </div>
          </div>
        </div>
        <div class="dev-ai-input-row">
          <textarea
            class="dev-ai-textarea"
            id="dev-ai-input"
            rows="1"
            placeholder="Ask AI to change Idlewood… (Enter to send)"
          ></textarea>
          <button type="button" class="dev-ai-send-btn" id="dev-ai-send">Send</button>
        </div>
        <div class="dev-ai-subhint">
          <span id="dev-ai-subhint-mode">Auto: LOCAL / GEMINI / CLAUDE • Enter send • Shift+Enter newline</span>
          <span>\` or Esc</span>
        </div>
      </div>
    `;
    container.appendChild(this.drawerEl);

    this.dropOverlayEl = document.createElement('div');
    this.dropOverlayEl.className = 'dev-ai-drop-overlay';
    this.dropOverlayEl.innerHTML = `
      <div class="dev-ai-drop-title">Drop Asset to Upload &amp; Attach</div>
      <div class="dev-ai-drop-sub">
        <strong>3D Decor:</strong> .glb, .gltf → <code>/models/decor/</code> &nbsp;•&nbsp;
        <strong>Textures:</strong> .png, .jpg, .webp → <code>/textures/</code> &nbsp;•&nbsp;
        <strong>Audio:</strong> .mp3, .wav, .ogg → <code>/audio/</code>
      </div>
    `;
    container.appendChild(this.dropOverlayEl);

    this.bodyEl = this.drawerEl.querySelector('#dev-ai-body')!;
    this.hintEl = this.drawerEl.querySelector('#dev-ai-hint')!;
    this.loadingEl = this.drawerEl.querySelector('#dev-ai-loading')!;
    this.loadingTextEl = this.drawerEl.querySelector('#dev-ai-loading-text')!;
    this.latestEl = this.drawerEl.querySelector('#dev-ai-latest')!;
    this.historyEl = this.drawerEl.querySelector('#dev-ai-history')!;
    this.historyBtnEl = this.drawerEl.querySelector('#dev-ai-history-btn')!;
    this.newChatBtnEl = this.drawerEl.querySelector('#dev-ai-new-btn')!;
    this.convPillEl = this.drawerEl.querySelector('#dev-ai-conv')!;
    this.selectionBarEl = this.drawerEl.querySelector('#dev-ai-selection-bar')!;
    this.selectionTextEl = this.drawerEl.querySelector('#dev-ai-selection-text')!;
    this.queueBarEl = this.drawerEl.querySelector('#dev-ai-queue-bar')!;
    this.queueChipsEl = this.drawerEl.querySelector('#dev-ai-queue-chips')!;
    this.queueLabelEl = this.drawerEl.querySelector('#dev-ai-queue-label')!;
    this.attachmentsEl = this.drawerEl.querySelector('#dev-ai-attachments')!;
    this.uploadStatusEl = this.drawerEl.querySelector('#dev-ai-upload-status')!;
    this.textareaEl = this.drawerEl.querySelector('#dev-ai-input')!;
    this.sendBtnEl = this.drawerEl.querySelector('#dev-ai-send')!;
    this.routeToggleEl = this.drawerEl.querySelector('#dev-ai-route-toggle')!;
    this.geminiQuotaBadgeEl = this.drawerEl.querySelector('#dev-ai-quota-gem')!;
    this.geminiQuotaTooltipEl = this.drawerEl.querySelector('#dev-ai-quota-gem-tt')!;
    this.claudeQuotaBadgeEl = this.drawerEl.querySelector('#dev-ai-quota-cld')!;
    this.claudeQuotaTooltipEl = this.drawerEl.querySelector('#dev-ai-quota-cld-tt')!;
    this.quotaRefreshBtnEl = this.drawerEl.querySelector('#dev-ai-quota-refresh')!;
    this.subhintModeEl = this.drawerEl.querySelector('#dev-ai-subhint-mode')!;

    this.bindEvents();
    this.renderAll();
    this.renderQuotaBadge();

    // Restore open state cleanly across Vite HMR reloads
    if (this.state.open) {
      this.drawerEl.classList.add('open');
      this.hooks.onOpenChange(true);
      this.startQuotaPolling();
      this.scrollResponsesToBottom();
    }

    // Sync immediately with server FIFO queue & non-blocking quota check
    void this.syncQueueStatus();
    void this.fetchQuota(false);
  }

  private bindEvents(): void {
    // Isolate all pointer & wheel interactions inside the console from 3D viewport/editor/camera
    this.drawerEl.addEventListener('mousedown', e => e.stopPropagation());
    this.drawerEl.addEventListener('pointerdown', e => e.stopPropagation());
    this.drawerEl.addEventListener('pointerup', e => e.stopPropagation());
    this.drawerEl.addEventListener('wheel', e => e.stopPropagation());

    this.drawerEl.querySelector('#dev-ai-close-btn')!.addEventListener('click', () => {
      this.setOpen(false);
    });

    this.historyBtnEl.addEventListener('click', () => {
      this.state.historyOpen = !this.state.historyOpen;
      this.saveState();
      this.renderAll();
      this.scrollResponsesToBottom();
    });

    this.newChatBtnEl.addEventListener('click', () => {
      this.state.conversationId = null;
      this.state.resetNextConversation = true;
      this.saveState();
      this.renderAll();
    });

    this.drawerEl.querySelector('#dev-ai-clear-sel')!.addEventListener('click', () => {
      this.clearSelection();
    });

    this.sendBtnEl.addEventListener('click', () => {
      void this.handleSubmit();
    });

    this.routeToggleEl.querySelectorAll<HTMLButtonElement>('.dev-ai-route-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.route as RouteMode | undefined;
        if (
          nextMode !== 'auto' &&
          nextMode !== 'local' &&
          nextMode !== 'gemini' &&
          nextMode !== 'claude'
        ) {
          return;
        }
        this.state.routeMode = nextMode;
        this.saveState();
        this.renderRouteToggle();
        this.renderQuotaBadge();
        this.textareaEl.focus();
      });
    });

    this.quotaRefreshBtnEl.addEventListener('click', () => {
      void this.fetchQuota(true);
    });

    this.textareaEl.addEventListener('keydown', e => {
      if (e.code === 'Backquote') {
        e.preventDefault();
        e.stopPropagation();
        this.setOpen(false);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.setOpen(false);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        void this.handleSubmit();
        return;
      }
      // Keep all typing isolated from game hotkeys and movement
      e.stopPropagation();
    });

    this.textareaEl.addEventListener('input', () => {
      this.autoResizeTextarea();
    });

    // Click-to-select any 3D object while the prompt drawer is open (outside WorldEditor mode)
    this.hooks.canvas.addEventListener('pointerdown', this.onCanvasPointerDown);

    // Full-viewport drag-and-drop asset upload (dev mode only)
    window.addEventListener('dragenter', this.onWindowDragEnter);
    window.addEventListener('dragover', this.onWindowDragOver);
    window.addEventListener('dragleave', this.onWindowDragLeave);
    window.addEventListener('drop', this.onWindowDrop);
  }

  dispose(): void {
    this.disposed = true;
    this.stopStatusPolling();
    this.stopQuotaPolling();
    if (this.loadingTimerId !== null) {
      window.clearInterval(this.loadingTimerId);
      this.loadingTimerId = null;
    }
    if (this.uploadNoticeTimerId !== null) {
      window.clearTimeout(this.uploadNoticeTimerId);
      this.uploadNoticeTimerId = null;
    }
    this.clearHighlightMesh();
    this.hooks.canvas.style.cursor = '';
    this.hooks.canvas.removeEventListener('pointerdown', this.onCanvasPointerDown);
    window.removeEventListener('dragenter', this.onWindowDragEnter);
    window.removeEventListener('dragover', this.onWindowDragOver);
    window.removeEventListener('dragleave', this.onWindowDragLeave);
    window.removeEventListener('drop', this.onWindowDrop);
    this.drawerEl.remove();
    this.dropOverlayEl.remove();
  }

  private isFileDrag(e: DragEvent): boolean {
    const types = e.dataTransfer?.types;
    if (!types) return false;
    return Array.from(types).includes('Files');
  }

  private readonly onWindowDragEnter = (e: DragEvent) => {
    if (!this.isFileDrag(e)) return;
    e.preventDefault();
    this.dragDepth += 1;
    this.dropOverlayEl.classList.add('visible');
  };

  private readonly onWindowDragOver = (e: DragEvent) => {
    if (!this.isFileDrag(e)) return;
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
    this.dropOverlayEl.classList.add('visible');
  };

  private readonly onWindowDragLeave = (e: DragEvent) => {
    if (!this.isFileDrag(e)) return;
    e.preventDefault();
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (this.dragDepth === 0) {
      this.dropOverlayEl.classList.remove('visible');
    }
  };

  private readonly onWindowDrop = (e: DragEvent) => {
    if (!this.isFileDrag(e)) return;
    e.preventDefault();
    this.dragDepth = 0;
    this.dropOverlayEl.classList.remove('visible');

    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length === 0) return;

    if (!this.state.open) {
      this.setOpen(true);
    }
    void this.uploadDroppedFiles(files);
  };

  private showUploadNotice(message: string, isError = false, autoHideMs?: number): void {
    if (this.uploadNoticeTimerId !== null) {
      window.clearTimeout(this.uploadNoticeTimerId);
      this.uploadNoticeTimerId = null;
    }
    this.uploadStatusEl.textContent = message;
    this.uploadStatusEl.classList.toggle('error', isError);
    this.uploadStatusEl.classList.add('visible');

    if (autoHideMs) {
      this.uploadNoticeTimerId = window.setTimeout(() => {
        this.uploadStatusEl.classList.remove('visible');
        this.uploadNoticeTimerId = null;
      }, autoHideMs);
    }
  }

  private async uploadDroppedFiles(files: File[]): Promise<void> {
    let uploadedCount = 0;
    const errors: string[] = [];

    for (const file of files) {
      const dotIdx = file.name.lastIndexOf('.');
      const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
      if (!SUPPORTED_UPLOAD_EXTS.has(ext)) {
        errors.push(`Unsupported file "${file.name}" (use .glb/.gltf, .png/.jpg/.webp, .mp3/.wav/.ogg)`);
        continue;
      }

      this.showUploadNotice(`Uploading ${file.name}…`, false);

      try {
        const res = await fetch('/api/upload', {
          method: 'POST',
          headers: {
            'Content-Type': file.type || 'application/octet-stream',
            'X-Upload-Filename': encodeURIComponent(file.name),
          },
          body: file,
        });

        const data = (await res.json()) as {
          ok?: boolean;
          filename?: string;
          category?: 'model' | 'texture' | 'audio';
          publicPath?: string;
          repoPath?: string;
          sizeBytes?: number;
          error?: string;
        };

        if (!res.ok || !data.ok || !data.publicPath || !data.repoPath || !data.category || !data.filename) {
          errors.push(data.error || `Failed to upload ${file.name} (${res.status})`);
          continue;
        }

        this.state.attachments = this.state.attachments.filter(a => a.publicPath !== data.publicPath);
        this.state.attachments.push({
          filename: data.filename,
          category: data.category,
          publicPath: data.publicPath,
          repoPath: data.repoPath,
          sizeBytes: data.sizeBytes ?? file.size,
        });
        uploadedCount += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`Upload failed for ${file.name}: ${msg}`);
      }
    }

    if (this.disposed) return;

    this.saveState();
    this.renderAttachments();

    if (errors.length > 0) {
      this.showUploadNotice(errors.join(' • '), true, 6000);
    } else if (uploadedCount > 0) {
      this.showUploadNotice(
        `Saved ${uploadedCount} asset${uploadedCount > 1 ? 's' : ''} & attached to next prompt.`,
        false,
        2800,
      );
      this.textareaEl.focus();
    }
  }

  private renderAttachments(): void {
    const list = this.state.attachments;
    this.attachmentsEl.classList.toggle('visible', list.length > 0);
    this.attachmentsEl.innerHTML = '';

    for (const att of list) {
      const chip = document.createElement('span');
      chip.className = 'dev-ai-attach-chip';
      const tagLabel = att.category === 'model' ? '3D' : att.category === 'texture' ? 'IMG' : 'SFX';
      chip.innerHTML = `
        <span class="dev-ai-attach-tag ${att.category}">${tagLabel}</span>
        <span class="dev-ai-attach-path" title="${escapeHtml(att.repoPath)}">${escapeHtml(att.publicPath)}</span>
        <button type="button" class="dev-ai-attach-remove" title="Remove attachment">×</button>
      `;
      chip.querySelector('.dev-ai-attach-remove')!.addEventListener('click', () => {
        this.state.attachments = this.state.attachments.filter(a => a.publicPath !== att.publicPath);
        this.saveState();
        this.renderAttachments();
      });
      this.attachmentsEl.appendChild(chip);
    }
  }

  toggle(): void {
    this.setOpen(!this.state.open);
  }

  isOpen(): boolean {
    return this.state.open;
  }

  setOpen(open: boolean): void {
    this.state.open = open;
    this.drawerEl.classList.toggle('open', open);
    this.saveState();
    this.hooks.onOpenChange(open);

    if (open) {
      if (document.pointerLockElement === this.hooks.canvas) {
        document.exitPointerLock?.();
      }
      this.hooks.canvas.style.cursor = this.hooks.isWorldEditorActive() ? '' : 'crosshair';
      this.startQuotaPolling();
      void this.fetchQuota(false);
      this.scrollResponsesToBottom();
      window.setTimeout(() => {
        if (!this.disposed && this.state.open) {
          this.textareaEl.focus();
        }
      }, 15);
    } else {
      this.hooks.canvas.style.cursor = '';
      this.stopQuotaPolling();
      this.textareaEl.blur();
    }
  }

  update(elapsed: number): void {
    if (this.highlightGlowMat && this.highlightWireMat) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5.0);
      this.highlightGlowMat.opacity = 0.08 + pulse * 0.1;
      this.highlightWireMat.color.setHex(pulse > 0.5 ? 0x4ecdc4 : 0xf2a65a);
    }
  }

  private readonly onCanvasPointerDown = (e: PointerEvent) => {
    if (!this.state.open) return;
    if (this.hooks.isWorldEditorActive()) return;
    if (e.button !== 0) return;

    const rect = this.hooks.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.hooks.camera);
    const hits = this.raycaster.intersectObjects(this.hooks.scene.children, true);

    const editableObjects = this.hooks.getEditableObjects();
    for (const hit of hits) {
      if (isInsideHighlightGroup(hit.object)) continue;
      if (!(hit.object as THREE.Mesh).isMesh) continue;
      if (!hit.object.visible) continue;

      const mesh = hit.object as THREE.Mesh;
      const { target, editable } = resolveSelectableTarget(mesh, editableObjects);
      this.selectObject(target, mesh, hit.point, editable);
      return;
    }
  };

  private selectObject(
    target: THREE.Object3D,
    mesh: THREE.Mesh,
    hitPoint: THREE.Vector3,
    editable?: EditableObject,
  ): void {
    this.clearHighlightMesh();

    const box = new THREE.Box3().setFromObject(target);
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);

    const isHugePlane = size.x > 100 || size.z > 100;
    const highlightGroup = new THREE.Group();
    highlightGroup.name = HIGHLIGHT_GROUP_NAME;

    const boxW = isHugePlane ? 2.4 : Math.max(0.5, size.x + 0.18);
    const boxH = isHugePlane ? 0.5 : Math.max(0.5, size.y + 0.18);
    const boxD = isHugePlane ? 2.4 : Math.max(0.5, size.z + 0.18);
    const boxCenter = isHugePlane ? hitPoint.clone().add(new THREE.Vector3(0, 0.25, 0)) : center;

    const boxGeo = new THREE.BoxGeometry(boxW, boxH, boxD);
    const edgesGeo = new THREE.EdgesGeometry(boxGeo);
    const wireMat = new THREE.LineBasicMaterial({ color: 0x4ecdc4, depthTest: false });
    const wire = new THREE.LineSegments(edgesGeo, wireMat);
    wire.position.copy(boxCenter);
    wire.renderOrder = 999;

    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x4ecdc4,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    const glowMesh = new THREE.Mesh(boxGeo, glowMat);
    glowMesh.position.copy(boxCenter);
    glowMesh.renderOrder = 998;

    highlightGroup.add(glowMesh);
    highlightGroup.add(wire);
    this.hooks.scene.add(highlightGroup);

    this.highlightGroup = highlightGroup;
    this.highlightWireMat = wireMat;
    this.highlightGlowMat = glowMat;

    const objName = editable?.label || target.name || mesh.name || 'WorldMesh';
    const objType = editable?.kind || target.type || mesh.type || 'Mesh';
    const geometryType = mesh.geometry?.type || 'Geometry';

    this.selected = {
      id: editable?.id,
      name: objName,
      objectType: objType,
      geometryType,
      hitPoint: { x: round2(hitPoint.x), y: round2(hitPoint.y), z: round2(hitPoint.z) },
      center: { x: round2(center.x), y: round2(center.y), z: round2(center.z) },
      size: { x: round2(size.x), y: round2(size.y), z: round2(size.z) },
    };

    this.renderSelectionChip();
    this.textareaEl.focus();
  }

  private clearHighlightMesh(): void {
    if (!this.highlightGroup) return;
    this.hooks.scene.remove(this.highlightGroup);
    this.highlightGroup.traverse(obj => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach(m => m.dispose());
      else if (mat) mat.dispose();
    });
    this.highlightGroup = null;
    this.highlightWireMat = null;
    this.highlightGlowMat = null;
  }

  private clearSelection(): void {
    this.selected = null;
    this.clearHighlightMesh();
    this.renderSelectionChip();
  }

  private renderSelectionChip(): void {
    if (!this.selected) {
      this.selectionBarEl.classList.remove('visible');
      this.selectionTextEl.textContent = '';
      return;
    }
    const { id, name, objectType, hitPoint } = this.selected;
    const idTag = id ? ` (${id})` : '';
    this.selectionTextEl.textContent = `${name}${idTag} [${objectType}] @ (${hitPoint.x}, ${hitPoint.y}, ${hitPoint.z})`;
    this.selectionBarEl.classList.add('visible');
  }

  private async handleSubmit(): Promise<void> {
    const raw = this.textareaEl.value.trim();
    if (!raw) return;

    this.textareaEl.value = '';
    this.textareaEl.style.height = '38px';

    if (raw.startsWith('/')) {
      const handled = this.tryRunLocalCommand(raw);
      if (handled) return;
    }

    const contextBlocks: string[] = [];
    let selectionSummary: string | undefined;

    if (this.selected) {
      const s = this.selected;
      const idPart = s.id ? ` (id: ${s.id})` : '';
      selectionSummary = `${s.name}${idPart} [${s.objectType}] @ (${s.hitPoint.x}, ${s.hitPoint.y}, ${s.hitPoint.z})`;
      contextBlocks.push(
        [
          `[In-World 3D Selection Context]`,
          `Object Name: ${s.name}${idPart}`,
          `Object Type: ${s.objectType} (${s.geometryType})`,
          `Clicked World Coords: (${s.hitPoint.x}, ${s.hitPoint.y}, ${s.hitPoint.z})`,
          `Bounding Center: (${s.center.x}, ${s.center.y}, ${s.center.z})`,
          `Bounding Size: (${s.size.x} x ${s.size.y} x ${s.size.z})`,
        ].join('\n'),
      );
    }

    const attachedList = [...this.state.attachments];
    const attachmentPaths = attachedList.length > 0 ? attachedList.map(a => a.publicPath) : undefined;
    if (attachedList.length > 0) {
      const lines = ['[Uploaded Asset Files]'];
      for (const att of attachedList) {
        lines.push(
          `- ${att.category.toUpperCase()}: public URL "${att.publicPath}" (saved on disk at "${att.repoPath}")`,
        );
      }
      contextBlocks.push(lines.join('\n'));
    }

    const promptToSend =
      contextBlocks.length > 0
        ? `${contextBlocks.join('\n\n')}\n\n[User Request]\n${raw}`
        : raw;

    if (attachedList.length > 0) {
      this.state.attachments = [];
      this.renderAttachments();
    }

    const shouldResetConv = this.state.resetNextConversation;
    if (shouldResetConv) {
      this.state.resetNextConversation = false;
    }
    this.saveState();

    try {
      const res = await fetch('/api/prompt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: promptToSend,
          displayPrompt: raw,
          selectionSummary,
          attachmentPaths,
          routeMode: this.state.routeMode,
          conversationId: shouldResetConv ? undefined : this.state.conversationId ?? undefined,
          continueSession:
            !shouldResetConv && this.state.entries.length > 0 && !this.state.conversationId,
          resetConversation: shouldResetConv,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        activeJob?: ServerPromptJob | null;
        queue?: ServerPromptJob[];
        error?: string;
      };

      if (this.disposed) return;

      if (!res.ok || !data.ok) {
        this.appendEntry({
          prompt: raw,
          response: data.error || `Request failed (${res.status})`,
          status: 'error',
          selectionSummary,
          attachmentPaths,
        });
        return;
      }

      this.activeJob = data.activeJob ?? null;
      this.queuedJobs = Array.isArray(data.queue) ? data.queue : [];
      this.updateActiveIndicator();
      this.renderQueueChips();
      this.renderAll();
      this.startStatusPolling();
      this.textareaEl.focus();
    } catch (err) {
      if (this.disposed) return;
      const msg = err instanceof Error ? err.message : String(err);
      this.appendEntry({
        prompt: raw,
        response: `Bridge connection error: ${msg}`,
        status: 'error',
        selectionSummary,
        attachmentPaths,
      });
    }
  }

  private appendEntry(opts: {
    id?: string;
    prompt: string;
    response: string;
    status: 'done' | 'error' | 'local';
    durationSeconds?: number;
    tokenUsage?: PromptTokenUsage;
    selectionSummary?: string;
    attachmentPaths?: string[];
  }): void {
    this.state.entries.push({
      id: opts.id ?? `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      prompt: opts.prompt,
      response: opts.response,
      status: opts.status,
      timestamp: Date.now(),
      durationSeconds: opts.durationSeconds,
      tokenUsage: opts.tokenUsage,
      selectionSummary: opts.selectionSummary,
      attachmentPaths: opts.attachmentPaths,
    });

    if (this.state.entries.length > 25) {
      this.state.entries = this.state.entries.slice(-25);
    }

    this.saveState();
    this.renderAll();
    this.scrollResponsesToBottom();
  }

  private scrollResponsesToBottom(): void {
    this.bodyEl.scrollTop = this.bodyEl.scrollHeight;
    window.requestAnimationFrame(() => {
      if (!this.disposed) {
        this.bodyEl.scrollTop = this.bodyEl.scrollHeight;
      }
    });
  }

  private async cancelQueuedJob(jobId: string): Promise<void> {
    try {
      const res = await fetch(`/api/prompt?id=${encodeURIComponent(jobId)}`, {
        method: 'DELETE',
      });
      if (!res.ok || this.disposed) return;
      const data = (await res.json()) as {
        ok?: boolean;
        activeJob?: ServerPromptJob | null;
        queue?: ServerPromptJob[];
      };
      if (data.ok) {
        this.activeJob = data.activeJob ?? null;
        this.queuedJobs = Array.isArray(data.queue) ? data.queue : [];
        this.updateActiveIndicator();
        this.renderQueueChips();
      }
    } catch {
      // Ignore transient cancel failure; next poll reconciles state
    }
  }

  private tryRunLocalCommand(raw: string): boolean {
    const parts = raw.slice(1).trim().split(/\s+/);
    const cmd = (parts[0] || '').toLowerCase();

    if (cmd === 'help') {
      const spotNames = Object.keys(IDLEWOOD_TELEPORT_SPOTS).join(', ');
      this.appendEntry({
        prompt: raw,
        response: [
          'Local Idlewood dev commands (instant, 0 AI quota):',
          `  /tp <place>  Teleport to: ${spotNames}`,
          '  /fly         Toggle No-Clip Fly Mode',
          '  /dev         Toggle Dev / World Editor (F1)',
          '  /clear       Clear console history',
        ].join('\n'),
        status: 'local',
      });
      return true;
    }

    if (cmd === 'clear') {
      this.state.entries = [];
      this.saveState();
      this.renderAll();
      return true;
    }

    if (cmd === 'fly') {
      const enabled = this.hooks.onToggleFlyMode();
      this.appendEntry({
        prompt: raw,
        response: enabled ? 'No-Clip Fly Mode enabled.' : 'No-Clip Fly Mode disabled.',
        status: 'local',
      });
      return true;
    }

    if (cmd === 'dev') {
      this.hooks.onToggleDevMode();
      this.appendEntry({
        prompt: raw,
        response: 'Toggled Dev / World Editor.',
        status: 'local',
      });
      return true;
    }

    if (cmd === 'tp' && parts[1]) {
      const key = parts[1].toLowerCase();
      const target = IDLEWOOD_TELEPORT_SPOTS[key];
      if (target) {
        this.hooks.onTeleport(target.x, target.z);
        this.appendEntry({
          prompt: raw,
          response: `Teleported to ${target.label} (${target.x}, ${target.z}).`,
          status: 'local',
        });
        return true;
      }
      // Support numeric `/tp x z`
      if (parts.length >= 3) {
        const tx = Number(parts[1]);
        const tz = Number(parts[2]);
        if (Number.isFinite(tx) && Number.isFinite(tz)) {
          this.hooks.onTeleport(tx, tz);
          this.appendEntry({
            prompt: raw,
            response: `Teleported to (${tx}, ${tz}).`,
            status: 'local',
          });
          return true;
        }
      }
    }

    return false;
  }

  private renderRouteToggle(): void {
    const mode = this.state.routeMode;
    this.routeToggleEl.querySelectorAll<HTMLButtonElement>('.dev-ai-route-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.route === mode);
    });
    const modePrefix =
      mode === 'local'
        ? 'Local: qwen3:8b → Gemini/Claude escalation'
        : mode === 'gemini'
          ? 'Gemini: agy default'
          : mode === 'claude'
            ? 'Claude: Sonnet/Opus 5.5'
            : 'Auto: LOCAL / GEMINI / CLAUDE (15% failover)';
    this.subhintModeEl.textContent = `${modePrefix} • Enter send`;
  }

  private startQuotaPolling(): void {
    if (this.quotaPollTimerId !== null) return;
    this.quotaPollTimerId = window.setInterval(() => {
      void this.fetchQuota(false);
    }, 60_000);
  }

  private stopQuotaPolling(): void {
    if (this.quotaPollTimerId !== null) {
      window.clearInterval(this.quotaPollTimerId);
      this.quotaPollTimerId = null;
    }
  }

  private async fetchQuota(forceRefresh: boolean): Promise<void> {
    if (this.quotaLoading || this.disposed) return;
    this.quotaLoading = true;
    this.quotaRefreshBtnEl.classList.add('spinning');

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 14_000);

    try {
      const url = forceRefresh ? '/api/quota?refresh=1' : '/api/quota';
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        this.quotaSnapshot = {
          ok: false,
          available: false,
          cached: false,
          fetchedAt: Date.now(),
          gemini: null,
          claude: null,
          groups: [],
          error: `HTTP ${res.status}`,
        };
      } else {
        const data = (await res.json()) as QuotaSnapshot;
        this.quotaSnapshot = data;
      }
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      this.quotaSnapshot = {
        ok: false,
        available: false,
        cached: false,
        fetchedAt: Date.now(),
        gemini: null,
        claude: null,
        groups: [],
        error: isAbort ? 'Quota check timed out' : 'Quota endpoint unreachable',
      };
    } finally {
      window.clearTimeout(timer);
      this.quotaLoading = false;
      if (!this.disposed) {
        this.quotaRefreshBtnEl.classList.remove('spinning');
        this.renderQuotaBadge();
      }
    }
  }

  private renderSinglePoolBadge(opts: {
    badgeEl: HTMLSpanElement;
    tooltipEl: HTMLDivElement;
    shortTag: string;
    poolTitle: string;
    pool: PoolQuotaSummary | null;
    snap: QuotaSnapshot | null;
  }): void {
    const { badgeEl, tooltipEl, shortTag, poolTitle, pool, snap } = opts;

    if (!snap) {
      badgeEl.className = 'dev-ai-quota-badge na';
      badgeEl.innerHTML = `<span class="dev-ai-quota-dot"></span><span>${shortTag} …</span>`;
      badgeEl.title = `Checking ${poolTitle} quota…`;
      tooltipEl.innerHTML = `
        <div class="dev-ai-quota-tt-title">${escapeHtml(poolTitle)}</div>
        <div style="color:#9eb3c8">Fetching live quota via <code>agy usage</code>…</div>
      `;
      return;
    }

    if (!snap.available || !pool || (pool.fiveHour === null && pool.weekly === null)) {
      badgeEl.className = 'dev-ai-quota-badge na';
      badgeEl.innerHTML = `<span class="dev-ai-quota-dot"></span><span>${shortTag} N/A</span>`;
      badgeEl.title = snap.error
        ? `${poolTitle}: N/A (${snap.error})`
        : `${poolTitle}: Quota N/A`;
      tooltipEl.innerHTML = `
        <div class="dev-ai-quota-tt-title">${escapeHtml(poolTitle)}</div>
        <div style="color:#c8d6e5">${escapeHtml(snap.error || 'Quota unavailable — click ↻ to retry.')}</div>
        <div class="dev-ai-quota-tt-foot">
          <span>Prompt bar unaffected</span>
          <span>Click ↻ to retry</span>
        </div>
      `;
      return;
    }

    const nums = [pool.fiveHour, pool.weekly].filter((n): n is number => typeof n === 'number');
    const minPct = nums.length > 0 ? Math.min(...nums) : 100;
    const severity = minPct < 10 ? 'critical' : minPct < 25 ? 'warn' : 'ok';

    const parts: string[] = [];
    if (pool.fiveHour !== null) parts.push(`5h ${pool.fiveHour}%`);
    if (pool.weekly !== null) parts.push(`wk ${pool.weekly}%`);
    const badgeText = `${shortTag} ${parts.join(' · ')}`;

    badgeEl.className = `dev-ai-quota-badge ${severity}`;
    badgeEl.innerHTML = `<span class="dev-ai-quota-dot"></span><span>${escapeHtml(badgeText)}</span>`;

    const titleLines = [poolTitle];
    const rows: string[] = [];

    if (pool.fiveHour !== null) {
      const resetLabel = formatResetTime(pool.fiveHourReset ?? undefined);
      titleLines.push(
        `5-hour: ${pool.fiveHour}%${resetLabel ? ` (resets ${resetLabel})` : ''}`,
      );
      rows.push(`
        <div class="dev-ai-quota-tt-row">
          <span>5-hour: <strong>${pool.fiveHour}%</strong></span>
          <span class="dev-ai-quota-tt-reset">${escapeHtml(resetLabel ? `resets ${resetLabel}` : 'full')}</span>
        </div>
      `);
    }

    if (pool.weekly !== null) {
      const resetLabel = formatResetTime(pool.weeklyReset ?? undefined);
      titleLines.push(
        `Weekly: ${pool.weekly}%${resetLabel ? ` (resets ${resetLabel})` : ''}`,
      );
      rows.push(`
        <div class="dev-ai-quota-tt-row">
          <span>Weekly: <strong>${pool.weekly}%</strong></span>
          <span class="dev-ai-quota-tt-reset">${escapeHtml(resetLabel ? `resets ${resetLabel}` : 'full')}</span>
        </div>
      `);
    }

    badgeEl.title = titleLines.join('\n');
    const updatedClock = new Date(snap.fetchedAt).toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    });

    tooltipEl.innerHTML = `
      <div class="dev-ai-quota-tt-title">${escapeHtml(poolTitle)}</div>
      <div class="dev-ai-quota-tt-group">${rows.join('')}</div>
      <div class="dev-ai-quota-tt-foot">
        <span>Updated ${escapeHtml(updatedClock)}${snap.cached ? ' (cached)' : ''}</span>
        <span>60s cache</span>
      </div>
    `;
  }

  private renderQuotaBadge(): void {
    const snap = this.quotaSnapshot;

    const toFallbackPool = (group?: QuotaGroupInfo): PoolQuotaSummary | null => {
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
    };

    const geminiPool =
      snap?.gemini ??
      toFallbackPool(snap?.groups.find(g => /gemini/i.test(g.name)) ?? snap?.activeGroup);
    const claudePool =
      snap?.claude ??
      toFallbackPool(snap?.groups.find(g => /claude|gpt|3p/i.test(g.name)));

    this.renderSinglePoolBadge({
      badgeEl: this.geminiQuotaBadgeEl,
      tooltipEl: this.geminiQuotaTooltipEl,
      shortTag: 'GEM',
      poolTitle: 'Gemini Models',
      pool: geminiPool,
      snap,
    });

    this.renderSinglePoolBadge({
      badgeEl: this.claudeQuotaBadgeEl,
      tooltipEl: this.claudeQuotaTooltipEl,
      shortTag: 'CLD',
      poolTitle: 'Claude & GPT Models',
      pool: claudePool,
      snap,
    });
  }

  private autoResizeTextarea(): void {
    this.textareaEl.style.height = 'auto';
    const nextHeight = Math.min(160, Math.max(38, this.textareaEl.scrollHeight));
    this.textareaEl.style.height = `${nextHeight}px`;
  }

  private updateActiveIndicator(): void {
    const isRunning = this.activeJob !== null;
    this.loadingEl.classList.toggle('visible', isRunning);

    this.sendBtnEl.textContent = isRunning ? 'Queue' : 'Send';
    this.textareaEl.placeholder = isRunning
      ? 'Queue next prompt… (Enter to queue, Shift+Enter for newline)'
      : 'Ask AI to change Idlewood… (Enter to send, Shift+Enter for newline)';

    if (this.loadingTimerId !== null) {
      window.clearInterval(this.loadingTimerId);
      this.loadingTimerId = null;
    }

    if (this.activeJob) {
      const active = this.activeJob;
      const startedAt = active.startedAt ?? active.queuedAt;
      const fullPrompt = active.displayPrompt;
      const activeRoute: ResolvedRoute =
        normalizeResolvedRoute(active.executedBy ?? active.routeTarget) ?? 'gemini';
      const badgeLabel = formatRouteBadgeLabel(activeRoute);
      const modelLabel =
        active.modelLabel ||
        (activeRoute === 'local'
          ? 'Ollama qwen3:8b'
          : activeRoute === 'claude'
            ? 'Claude 5.5'
            : 'Gemini (default)');
      const modelTag = `<span class="dev-ai-model-chip">${escapeHtml(modelLabel)}</span>`;
      const reasonTag = active.routeReason
        ? `<span class="dev-ai-route-reason">• ${escapeHtml(active.routeReason)}</span>`
        : '';
      const fallbackTag = active.fallbackReason
        ? `<span class="dev-ai-fallback-note">(${escapeHtml(active.fallbackReason)})</span>`
        : '';

      const tick = () => {
        if (this.disposed) return;
        const secs = ((Date.now() - startedAt) / 1000).toFixed(1);
        const qSuffix = this.queuedJobs.length > 0 ? ` • ${this.queuedJobs.length} queued` : '';
        this.loadingTextEl.innerHTML = `<span class="dev-ai-loading-badge-wrap"><span class="dev-ai-route-badge ${activeRoute}">${badgeLabel}</span>${modelTag}${reasonTag}${fallbackTag}</span>Working (${secs}s${qSuffix}): "${escapeHtml(fullPrompt)}"`;
      };
      tick();
      this.loadingTimerId = window.setInterval(tick, 200);
    }
  }

  private renderQueueChips(): void {
    const list = this.queuedJobs;
    this.queueBarEl.classList.toggle('visible', list.length > 0);
    this.queueLabelEl.textContent =
      list.length === 1 ? '1 Queued Prompt (FIFO)' : `${list.length} Queued Prompts (FIFO)`;
    this.queueChipsEl.innerHTML = '';

    list.forEach((job, idx) => {
      const chip = document.createElement('span');
      chip.className = 'dev-ai-queue-chip';
      const route: ResolvedRoute = normalizeResolvedRoute(job.routeTarget) ?? 'gemini';
      const routeLabel = formatRouteBadgeLabel(route);
      const modelInfo = job.modelLabel ? ` (${job.modelLabel})` : '';
      const reasonParts: string[] = [];
      if (job.routeReason) reasonParts.push(job.routeReason);
      if (job.fallbackReason) reasonParts.push(job.fallbackReason);
      const routeTooltip =
        reasonParts.length > 0
          ? `${routeLabel}${modelInfo}: ${reasonParts.join(' • ')}`
          : `${routeLabel}${modelInfo}`;
      chip.title = `${routeTooltip}\n${job.displayPrompt}`;
      const modelSpan = job.modelLabel
        ? `<span class="dev-ai-queue-model">${escapeHtml(job.modelLabel)}</span>`
        : '';
      chip.innerHTML = `
        <span class="dev-ai-queue-num">#${idx + 1}</span>
        <span class="dev-ai-route-badge ${route}" title="${escapeHtml(routeTooltip)}">${routeLabel}</span>
        <span class="dev-ai-queue-text">${modelSpan}${modelSpan ? ' · ' : ''}${escapeHtml(job.displayPrompt)}</span>
        <button type="button" class="dev-ai-queue-cancel" title="Remove from queue">×</button>
      `;
      chip.querySelector('.dev-ai-queue-cancel')!.addEventListener('click', () => {
        void this.cancelQueuedJob(job.id);
      });
      this.queueChipsEl.appendChild(chip);
    });
  }

  private async syncQueueStatus(): Promise<void> {
    if (this.disposed) return;
    try {
      const res = await fetch('/api/prompt/status');
      if (!res.ok || this.disposed) return;
      const data = (await res.json()) as {
        ok?: boolean;
        activeJob?: ServerPromptJob | null;
        queue?: ServerPromptJob[];
        completed?: ServerPromptJob[];
        lastConversationId?: string | null;
      };
      if (!data.ok || this.disposed) return;

      const prevActiveSig = this.activeJob
        ? `${this.activeJob.id}:${this.activeJob.routeTarget ?? ''}:${this.activeJob.executedBy ?? ''}:${this.activeJob.modelLabel ?? ''}:${this.activeJob.fallbackReason ?? ''}`
        : '';
      const prevQueueSig = this.queuedJobs.map(j => `${j.id}:${j.routeTarget ?? ''}`).join(',');

      this.activeJob = data.activeJob ?? null;
      this.queuedJobs = Array.isArray(data.queue) ? data.queue : [];

      if (data.lastConversationId && !this.state.resetNextConversation) {
        this.state.conversationId = data.lastConversationId;
      }

      const seenSet = new Set(this.state.seenJobIds);
      let addedNew = false;
      let finishedCloudJob = false;
      for (const job of data.completed ?? []) {
        if (seenSet.has(job.id)) continue;
        seenSet.add(job.id);
        this.state.seenJobIds.push(job.id);
        const execRoute = normalizeResolvedRoute(job.executedBy ?? job.routeTarget);
        if (execRoute === 'gemini' || execRoute === 'claude') {
          finishedCloudJob = true;
        }
        if (job.conversationId && !this.state.resetNextConversation) {
          this.state.conversationId = job.conversationId;
        }
        this.state.entries.push({
          id: job.id,
          prompt: job.displayPrompt,
          response:
            job.status === 'done'
              ? job.response || 'Completed.'
              : job.error || 'Agent turn failed.',
          status: job.status === 'done' ? 'done' : 'error',
          timestamp: job.finishedAt ?? Date.now(),
          durationSeconds: job.durationSeconds,
          tokenUsage: job.tokenUsage,
          selectionSummary: job.selectionSummary,
          attachmentPaths: job.attachmentPaths,
          routeTarget: normalizeResolvedRoute(job.routeTarget),
          executedBy: normalizeResolvedRoute(job.executedBy),
          modelLabel: job.modelLabel,
          routeReason: job.routeReason,
          fallbackReason: job.fallbackReason,
        });
        addedNew = true;
      }

      if (finishedCloudJob) {
        void this.fetchQuota(false);
      }

      if (this.state.seenJobIds.length > 60) {
        this.state.seenJobIds = this.state.seenJobIds.slice(-60);
      }
      if (this.state.entries.length > 25) {
        this.state.entries = this.state.entries.slice(-25);
      }

      const nextActiveSig = this.activeJob
        ? `${this.activeJob.id}:${this.activeJob.routeTarget ?? ''}:${this.activeJob.executedBy ?? ''}:${this.activeJob.modelLabel ?? ''}:${this.activeJob.fallbackReason ?? ''}`
        : '';
      const nextQueueSig = this.queuedJobs.map(j => `${j.id}:${j.routeTarget ?? ''}`).join(',');

      if (addedNew) {
        this.saveState();
      }
      if (addedNew || prevActiveSig !== nextActiveSig || prevQueueSig !== nextQueueSig) {
        this.updateActiveIndicator();
        this.renderQueueChips();
        this.renderAll();
        if (addedNew) {
          this.scrollResponsesToBottom();
        }
      }

      if (this.activeJob || this.queuedJobs.length > 0) {
        this.startStatusPolling();
      } else {
        this.stopStatusPolling();
      }
    } catch {
      // Keep polling briefly if Vite is restarting on config edit
    }
  }

  private startStatusPolling(): void {
    if (this.pollTimerId !== null) return;
    this.pollTimerId = window.setInterval(() => {
      void this.syncQueueStatus();
    }, 650);
  }

  private stopStatusPolling(): void {
    if (this.pollTimerId !== null) {
      window.clearInterval(this.pollTimerId);
      this.pollTimerId = null;
    }
  }

  private renderAll(): void {
    const count = this.state.entries.length;
    this.historyBtnEl.textContent = count > 0 ? `History (${count})` : 'History';
    this.historyBtnEl.classList.toggle('active', this.state.historyOpen);

    this.convPillEl.textContent =
      this.state.conversationId && !this.state.resetNextConversation
        ? `conv ${this.state.conversationId.slice(0, 8)}`
        : 'new chat';

    const hasRunningOrQueued = this.activeJob !== null || this.queuedJobs.length > 0;
    const showHint = count === 0 && !hasRunningOrQueued && !this.state.historyOpen;
    this.hintEl.style.display = showHint ? 'block' : 'none';
    this.bodyEl.classList.toggle('empty', count === 0 && !showHint && !this.state.historyOpen);

    const latest = count > 0 ? this.state.entries[count - 1] : null;
    if (latest && !this.state.historyOpen) {
      this.latestEl.classList.add('visible');
      this.latestEl.classList.toggle('error', latest.status === 'error');
      this.latestEl.innerHTML = this.renderEntryHtml(latest, true);
    } else {
      this.latestEl.classList.remove('visible');
      this.latestEl.innerHTML = '';
    }

    this.historyEl.classList.toggle('open', this.state.historyOpen);
    if (this.state.historyOpen) {
      this.historyEl.innerHTML =
        count === 0
          ? `<div class="dev-ai-hint">No prompts yet this session.</div>`
          : this.state.entries
              .map(
                entry => `
                <div class="dev-ai-history-item ${entry.status === 'error' ? 'error' : ''}">
                  ${this.renderEntryHtml(entry, false)}
                </div>
              `,
              )
              .join('');
    }

    this.renderRouteToggle();
    this.renderSelectionChip();
    this.renderAttachments();
    this.renderQueueChips();
    this.updateActiveIndicator();
  }

  private renderEntryHtml(entry: ChatEntry, isLatestCard: boolean): string {
    const resolvedRoute = normalizeResolvedRoute(entry.executedBy ?? entry.routeTarget);
    const label =
      entry.status === 'error'
        ? 'Error'
        : entry.status === 'local'
          ? 'Local Cmd'
          : isLatestCard
            ? 'Latest Response'
            : resolvedRoute === 'local'
              ? 'Ollama'
              : resolvedRoute === 'claude'
                ? 'Claude'
                : 'Gemini';

    const rightParts: string[] = [];
    const tokenText = formatTokenUsage(entry.tokenUsage);
    if (tokenText) rightParts.push(tokenText);
    if (entry.durationSeconds !== undefined) rightParts.push(`${entry.durationSeconds}s`);
    const metaRight = rightParts.join(' · ');

    const badgeTooltip = [entry.modelLabel, entry.routeReason].filter(Boolean).join(' — ');
    const routeBadgeHtml =
      resolvedRoute && entry.status !== 'local'
        ? `<span class="dev-ai-route-badge ${resolvedRoute}" title="${escapeHtml(
            badgeTooltip || formatRouteBadgeLabel(resolvedRoute),
          )}">${formatRouteBadgeLabel(resolvedRoute)}</span>`
        : '';
    const modelHtml =
      entry.modelLabel && entry.status !== 'local'
        ? `<span class="dev-ai-model-chip">${escapeHtml(entry.modelLabel)}</span>`
        : '';
    const reasonHtml =
      entry.routeReason && entry.status !== 'local'
        ? `<div class="dev-ai-route-reason">Triage: ${escapeHtml(entry.routeReason)}</div>`
        : '';
    const fallbackHtml = entry.fallbackReason
      ? `<div class="dev-ai-fallback-note">${escapeHtml(entry.fallbackReason)}</div>`
      : '';
    const selHtml = entry.selectionSummary
      ? `<div style="font-size:10px;color:#7eeae2;font-family:Consolas,monospace">Target: ${escapeHtml(
          entry.selectionSummary,
        )}</div>`
      : '';
    const filesHtml =
      entry.attachmentPaths && entry.attachmentPaths.length > 0
        ? `<div style="font-size:10px;color:#ffd09b;font-family:Consolas,monospace">Assets: ${escapeHtml(
            entry.attachmentPaths.join(', '),
          )}</div>`
        : '';

    return `
      <div class="dev-ai-msg-meta">
        <span class="dev-ai-msg-meta-left">${label}${routeBadgeHtml}${modelHtml}</span>
        <span class="dev-ai-msg-meta-right">${escapeHtml(metaRight)}</span>
      </div>
      ${reasonHtml}
      ${fallbackHtml}
      ${selHtml}
      ${filesHtml}
      <div class="dev-ai-msg-prompt">&gt; ${escapeHtml(entry.prompt)}</div>
      <div class="dev-ai-msg-response">${escapeHtml(entry.response)}</div>
    `;
  }

  private loadState(): PersistedState {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedState>;
        const routeMode: RouteMode =
          parsed.routeMode === 'local' ||
          parsed.routeMode === 'gemini' ||
          parsed.routeMode === 'claude' ||
          parsed.routeMode === 'auto'
            ? parsed.routeMode
            : 'auto';
        return {
          open: Boolean(parsed.open),
          historyOpen: Boolean(parsed.historyOpen),
          routeMode,
          conversationId: typeof parsed.conversationId === 'string' ? parsed.conversationId : null,
          resetNextConversation: Boolean(parsed.resetNextConversation),
          entries: Array.isArray(parsed.entries) ? parsed.entries : [],
          attachments: Array.isArray(parsed.attachments) ? parsed.attachments : [],
          seenJobIds: Array.isArray(parsed.seenJobIds) ? parsed.seenJobIds : [],
        };
      }
    } catch {
      // Ignore corrupt sessionStorage
    }
    return {
      open: false,
      historyOpen: false,
      routeMode: 'auto',
      conversationId: null,
      resetNextConversation: false,
      entries: [],
      attachments: [],
      seenJobIds: [],
    };
  }

  private saveState(): void {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore storage quota errors
    }
  }
}

function formatResetTime(iso?: string): string {
  if (!iso) return '';
  const targetMs = Date.parse(iso);
  if (Number.isNaN(targetMs)) return iso;
  const diffMs = targetMs - Date.now();
  const dateObj = new Date(targetMs);
  if (diffMs <= 0) {
    return 'soon';
  }
  const totalMins = Math.max(1, Math.round(diffMs / 60_000));
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;

  let rel: string;
  if (days > 0) {
    rel = hours > 0 ? `in ${days}d ${hours}h` : `in ${days}d`;
  } else if (hours > 0) {
    rel = mins > 0 ? `in ${hours}h ${mins}m` : `in ${hours}h`;
  } else {
    rel = `in ${mins}m`;
  }

  const clock =
    days > 0
      ? dateObj.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
      : dateObj.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return `${rel} (${clock})`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
