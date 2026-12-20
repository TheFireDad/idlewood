export type KeyAction =
  | 'moveForward'
  | 'moveBack'
  | 'moveLeft'
  | 'moveRight'
  | 'jump'
  | 'sprint'
  | 'block'
  | 'interact'
  | 'inventory'
  | 'skills'
  | 'devMode'
  | 'chatFocus';

export interface KeyActionMeta {
  action: KeyAction;
  label: string;
  group: 'Movement' | 'Gameplay' | 'Interface';
  defaultCode: string;
}

export const KEY_ACTION_LIST: readonly KeyActionMeta[] = [
  { action: 'moveForward', label: 'Move Forward', group: 'Movement', defaultCode: 'KeyW' },
  { action: 'moveBack', label: 'Move Back', group: 'Movement', defaultCode: 'KeyS' },
  { action: 'moveLeft', label: 'Move Left', group: 'Movement', defaultCode: 'KeyA' },
  { action: 'moveRight', label: 'Move Right', group: 'Movement', defaultCode: 'KeyD' },
  { action: 'jump', label: 'Jump', group: 'Movement', defaultCode: 'Space' },
  { action: 'sprint', label: 'Sprint', group: 'Movement', defaultCode: 'ShiftLeft' },
  { action: 'block', label: 'Block / Parry (or RMB)', group: 'Gameplay', defaultCode: 'KeyF' },
  { action: 'interact', label: 'Interact', group: 'Gameplay', defaultCode: 'KeyE' },
  { action: 'inventory', label: 'Inventory', group: 'Interface', defaultCode: 'KeyI' },
  { action: 'skills', label: 'Skills Panel', group: 'Interface', defaultCode: 'KeyK' },
  { action: 'devMode', label: 'Dev / World Editor', group: 'Interface', defaultCode: 'F1' },
  { action: 'chatFocus', label: 'Focus Chat', group: 'Interface', defaultCode: 'Enter' },
];

const STORAGE_KEY = 'idlewood_keybinds_v1';

export type KeybindMap = Record<KeyAction, string>;

function buildDefaults(): KeybindMap {
  const map = {} as KeybindMap;
  for (const item of KEY_ACTION_LIST) {
    map[item.action] = item.defaultCode;
  }
  return map;
}

export function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  switch (code) {
    case 'Space':
      return 'Space';
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'Shift';
    case 'ControlLeft':
    case 'ControlRight':
      return 'Ctrl';
    case 'AltLeft':
    case 'AltRight':
      return 'Alt';
    case 'Enter':
      return 'Enter';
    case 'Tab':
      return 'Tab';
    case 'Backspace':
      return 'Bksp';
    case 'ArrowUp':
      return 'Up';
    case 'ArrowDown':
      return 'Down';
    case 'ArrowLeft':
      return 'Left';
    case 'ArrowRight':
      return 'Right';
    case 'Backquote':
      return '`';
    default:
      return code;
  }
}

export interface RebindResult {
  ok: boolean;
  conflictAction?: KeyAction;
  conflictLabel?: string;
}

class KeybindManager {
  private bindings: KeybindMap;
  private readonly listeners = new Set<() => void>();

  constructor() {
    this.bindings = this.load();
  }

  private load(): KeybindMap {
    const defaults = buildDefaults();
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Partial<Record<KeyAction, unknown>>;
      for (const item of KEY_ACTION_LIST) {
        const val = parsed[item.action];
        if (typeof val === 'string' && val.length > 0) {
          defaults[item.action] = val;
        }
      }
    } catch {
      // Ignore malformed storage
    }
    return defaults;
  }

  private save(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.bindings));
    } catch {
      // Ignore storage quota errors
    }
  }

  private notify(): void {
    for (const cb of this.listeners) cb();
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  getCode(action: KeyAction): string {
    return this.bindings[action];
  }

  getLabel(action: KeyAction): string {
    return formatKeyCode(this.bindings[action]);
  }

  /**
   * Matches an event.code against an action (with left/right Shift symmetry & Tab fallback for Inventory).
   */
  matches(action: KeyAction, code: string): boolean {
    const bound = this.bindings[action];
    if (bound === code) return true;
    if (bound === 'ShiftLeft' && code === 'ShiftRight') return true;
    if (bound === 'ShiftRight' && code === 'ShiftLeft') return true;
    // Allow Tab as secondary inventory toggle if Tab isn't bound to another action
    if (action === 'inventory' && code === 'Tab' && !this.isCodeBound('Tab')) {
      return true;
    }
    return false;
  }

  isActionPressed(action: KeyAction, pressedCodes: ReadonlySet<string>): boolean {
    const bound = this.bindings[action];
    if (pressedCodes.has(bound)) return true;
    if (bound === 'ShiftLeft' && pressedCodes.has('ShiftRight')) return true;
    if (bound === 'ShiftRight' && pressedCodes.has('ShiftLeft')) return true;
    return false;
  }

  private isCodeBound(code: string): boolean {
    for (const item of KEY_ACTION_LIST) {
      if (this.bindings[item.action] === code) return true;
    }
    return false;
  }

  /**
   * Attempts to rebind an action to a new KeyboardEvent.code while preventing accidental conflicts.
   */
  rebind(action: KeyAction, newCode: string): RebindResult {
    // Normalize ShiftRight -> ShiftLeft for tidy display
    const normalized = newCode === 'ShiftRight' ? 'ShiftLeft' : newCode;

    if (this.bindings[action] === normalized) {
      return { ok: true };
    }

    for (const item of KEY_ACTION_LIST) {
      if (item.action === action) continue;
      if (this.bindings[item.action] === normalized) {
        return {
          ok: false,
          conflictAction: item.action,
          conflictLabel: item.label,
        };
      }
    }

    this.bindings[action] = normalized;
    this.save();
    this.notify();
    return { ok: true };
  }

  resetDefaults(): void {
    this.bindings = buildDefaults();
    this.save();
    this.notify();
  }
}

export const keybindManager = new KeybindManager();
