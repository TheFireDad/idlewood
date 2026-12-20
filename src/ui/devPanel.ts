import type {
  EditorMode,
  EditorSelectionInfo,
  ModularPlacementState,
} from '../editor/worldEditor.ts';
import type { PropPrefabId } from '../world/types.ts';
import { PREFAB_CATALOG } from '../world/prefabs.ts';
import { DECOR_CATALOG } from '../world/decorLoader.ts';
import {
  MODULAR_CATALOG,
  MODULAR_CATEGORIES,
  MODULAR_GRID_SIZE,
  findModularAssetByPath,
  type ModularCategoryId,
} from '../world/modularCatalog.ts';
import {
  KEY_ACTION_LIST,
  formatKeyCode,
  keybindManager,
  type KeyAction,
} from '../systems/keybindManager.ts';

export type DevTabId = 'edit' | 'build' | 'modular' | 'hotkeys';

export interface DevPanelCallbacks {
  onClose: () => void;
  onSetMode: (mode: EditorMode) => void;
  onToggleFlyMode: () => void;
  onDeleteSelected: () => void;
  onSplitRoad: () => void;
  onDeleteRoadPoint: () => void;
  onSelectBuildPrefab: (prefab: PropPrefabId, customGlbPath?: string) => void;
  onSelectModularPiece: (assetPath: string) => void;
  onSetModularGrid: (gridSize: number) => void;
  onSetModularHeightStep: (step: number) => void;
  onAdjustModularHeight: (dir: 1 | -1) => void;
  onResetModularHeight: () => void;
  onCancelPlacement: () => void;
  onCopyJson: () => void;
  onDownloadJson: () => void;
  onResetToFile: () => void;
  onLog: (msg: string) => void;
}

export class DevPanel {
  private readonly panel: HTMLElement;
  private readonly tabBtns: NodeListOf<HTMLButtonElement>;
  private readonly panes: Record<DevTabId, HTMLElement>;

  // Edit tab elements
  private readonly moveBtn: HTMLButtonElement;
  private readonly rotateBtn: HTMLButtonElement;
  private readonly flyBtn: HTMLButtonElement;
  private readonly deleteBtn: HTMLButtonElement;
  private readonly splitBtn: HTMLButtonElement;
  private readonly delPtBtn: HTMLButtonElement;
  private readonly selNameEl: HTMLElement;
  private readonly selKindEl: HTMLElement;
  private readonly selCoordsEl: HTMLElement;
  private readonly statusEl: HTMLElement;

  // Build tab elements
  private readonly decorGridEl: HTMLElement;
  private readonly customGlbInput: HTMLInputElement;
  private readonly buildGridEl: HTMLElement;
  private readonly buildStatusEl: HTMLElement;
  private readonly cancelPlaceBtn: HTMLButtonElement;

  // Modular Building tab elements
  private readonly modCatTabsEl: HTMLElement;
  private readonly modSearchInput: HTMLInputElement;
  private readonly modGridSnapEl: HTMLElement;
  private readonly modHeightStepEl: HTMLElement;
  private readonly modHeightValEl: HTMLElement;
  private readonly modListEl: HTMLElement;
  private readonly modStatusEl: HTMLElement;
  private readonly modCancelBtn: HTMLButtonElement;

  // Hotkeys tab elements
  private readonly keybindListEl: HTMLElement;
  private readonly hotkeyStatusEl: HTMLElement;

  private activeTab: DevTabId = 'edit';
  private activePrefab: PropPrefabId | null = null;
  private activeModularCat: ModularCategoryId = 'walls';
  private modularSearchQuery = '';
  private modularState: ModularPlacementState = {
    activeAssetPath: null,
    gridSize: MODULAR_GRID_SIZE,
    heightStep: 1.0,
    heightOffset: 0,
    yawDeg: 0,
  };
  private listeningAction: KeyAction | null = null;
  private visible = false;
  private readonly callbacks: DevPanelCallbacks;

  constructor(parent: HTMLElement, callbacks: DevPanelCallbacks) {
    this.callbacks = callbacks;

    this.panel = document.createElement('div');
    this.panel.className = 'dev-panel hidden';
    this.panel.innerHTML = `
      <div class="dev-header">
        <div>
          <div class="dev-title">Dev / World Editor</div>
          <div class="dev-badge">Ground Snap ON · RMB Orbit</div>
        </div>
        <button type="button" class="panel-close" data-el="close" aria-label="Exit Dev Mode">✕</button>
      </div>

      <div class="dev-tabs" role="tablist">
        <button type="button" class="dev-tab active" data-dev-tab="edit">Edit</button>
        <button type="button" class="dev-tab" data-dev-tab="build">Build</button>
        <button type="button" class="dev-tab" data-dev-tab="modular">Modular</button>
        <button type="button" class="dev-tab" data-dev-tab="hotkeys">Hotkeys</button>
      </div>

      <!-- EDIT TAB -->
      <div class="dev-pane" data-dev-pane="edit">
        <div class="dev-section">
          <div class="dev-label">Gizmo &amp; Camera</div>
          <div class="dev-btn-row">
            <button type="button" class="dev-btn active" data-el="mode-move"><kbd>G</kbd> Move</button>
            <button type="button" class="dev-btn" data-el="mode-rotate"><kbd>R</kbd> Rotate</button>
          </div>
          <button type="button" class="dev-btn full-width" data-el="fly-toggle">
            No-Clip Fly Mode: OFF
          </button>
          <div class="dev-hint">Fly: WASD look-dir · Space Up · Ctrl/Q Down · Shift Boost</div>
        </div>

        <div class="dev-section">
          <div class="dev-label">Selection</div>
          <div class="dev-sel-box">
            <div class="dev-sel-name" data-el="sel-name">None</div>
            <div class="dev-sel-kind" data-el="sel-kind">Click an object, road handle, or "+" midpoint</div>
            <div class="dev-sel-coords" data-el="sel-coords">—</div>
          </div>
          <button type="button" class="dev-btn danger full-width" data-el="delete-sel" disabled>
            <kbd>Del</kbd> Delete Selected
          </button>
        </div>

        <div class="dev-section">
          <div class="dev-label">Road Editing (Catmull-Rom)</div>
          <div class="dev-btn-row">
            <button type="button" class="dev-btn" data-el="split-road" disabled>Split / Add Bend</button>
            <button type="button" class="dev-btn danger" data-el="del-point" disabled>Delete Pt</button>
          </div>
          <div class="dev-hint">
            Click green <strong>+</strong> midpoints or <strong>Shift+Click</strong> road to insert ·
            <strong>Alt+Click</strong> ground to extend · <strong>RMB</strong> handle to delete.
          </div>
        </div>

        <div class="dev-section">
          <div class="dev-label">worldLayout.json</div>
          <div class="dev-btn-row">
            <button type="button" class="dev-btn" data-el="copy-json">Copy JSON</button>
            <button type="button" class="dev-btn" data-el="download-json">Download JSON</button>
          </div>
          <button type="button" class="dev-btn danger full-width" data-el="reset-file">Reset to File</button>
          <div class="dev-status" data-el="status">Draft changes auto-save to localStorage.</div>
        </div>
      </div>

      <!-- BUILD / PLACE TAB -->
      <div class="dev-pane hidden" data-dev-pane="build">
        <div class="dev-section">
          <div class="dev-label">Inn Decor (.glb · Box3 Grounded)</div>
          <div class="build-grid" data-el="decor-grid"></div>
          <div class="decor-glb-row">
            <input
              type="text"
              class="decor-glb-input"
              data-el="custom-glb-input"
              placeholder="custom.glb in /models/decor/"
              autocomplete="off"
            />
            <button type="button" class="dev-btn" data-el="load-custom-glb">Place</button>
          </div>
        </div>
        <div class="dev-section">
          <div class="dev-label">World Prefabs</div>
          <div class="dev-hint">
            <strong>LMB</strong> Place · <strong>Shift+LMB</strong> Chain · <strong>R / Scroll</strong> Rotate · <strong>RMB / Esc</strong> Cancel
          </div>
          <div class="build-grid" data-el="build-grid"></div>
          <button type="button" class="dev-btn danger full-width hidden" data-el="cancel-place">
            Cancel Placement (Esc)
          </button>
          <div class="dev-status" data-el="build-status">Select a decor .glb or prefab to place.</div>
        </div>
      </div>

      <!-- MODULAR BUILDING TAB -->
      <div class="dev-pane hidden" data-dev-pane="modular">
        <div class="dev-section">
          <div class="dev-label">Modular Kit (${MODULAR_CATALOG.length} glTF · ${MODULAR_GRID_SIZE.toFixed(1)}m Grid)</div>
          <div class="dev-hint">
            <strong>LMB</strong> Place · <strong>R / Q / E</strong> 90° Rot · <strong>Scroll / ↑↓</strong> Height · <strong>RMB / Esc</strong> Cancel
          </div>
          <div class="mod-snap-bar">
            <span class="mod-snap-lbl">Grid</span>
            <div class="mod-pill-group" data-el="mod-grid-snap"></div>
          </div>
          <div class="mod-snap-bar">
            <span class="mod-snap-lbl">Step</span>
            <div class="mod-pill-group" data-el="mod-height-step"></div>
          </div>
          <div class="mod-height-row">
            <button type="button" class="dev-btn mod-mini-btn" data-el="mod-y-down">− Y</button>
            <span class="mod-height-val" data-el="mod-y-val">Y +0.0m</span>
            <button type="button" class="dev-btn mod-mini-btn" data-el="mod-y-up">+ Y</button>
            <button type="button" class="dev-btn mod-mini-btn" data-el="mod-y-reset">0</button>
          </div>
        </div>
        <div class="dev-section">
          <div class="mod-cat-tabs" data-el="mod-cats"></div>
          <input
            type="text"
            class="decor-glb-input"
            data-el="mod-search"
            placeholder="Filter modular pieces…"
            autocomplete="off"
          />
          <div class="mod-piece-list" data-el="mod-list"></div>
          <button type="button" class="dev-btn danger full-width hidden" data-el="mod-cancel">
            Cancel Modular Placement (Esc)
          </button>
          <div class="dev-status" data-el="mod-status">Pick a modular piece to snap &amp; place.</div>
        </div>
      </div>

      <!-- HOTKEYS CONFIG TAB -->
      <div class="dev-pane hidden" data-dev-pane="hotkeys">
        <div class="dev-section">
          <div class="dev-label">Rebindable Controls</div>
          <div class="settings-status" data-el="hotkey-status">Click a key button, then press a new key.</div>
          <div class="keybind-list dev-keybind-list" data-el="keybind-list"></div>
          <button type="button" class="dev-btn full-width" data-el="reset-keys">Reset Default Hotkeys</button>
        </div>
      </div>
    `;
    parent.appendChild(this.panel);

    this.tabBtns = this.panel.querySelectorAll<HTMLButtonElement>('[data-dev-tab]');
    this.panes = {
      edit: this.panel.querySelector<HTMLElement>('[data-dev-pane="edit"]')!,
      build: this.panel.querySelector<HTMLElement>('[data-dev-pane="build"]')!,
      modular: this.panel.querySelector<HTMLElement>('[data-dev-pane="modular"]')!,
      hotkeys: this.panel.querySelector<HTMLElement>('[data-dev-pane="hotkeys"]')!,
    };

    this.moveBtn = this.panel.querySelector<HTMLButtonElement>('[data-el="mode-move"]')!;
    this.rotateBtn = this.panel.querySelector<HTMLButtonElement>('[data-el="mode-rotate"]')!;
    this.flyBtn = this.panel.querySelector<HTMLButtonElement>('[data-el="fly-toggle"]')!;
    this.deleteBtn = this.panel.querySelector<HTMLButtonElement>('[data-el="delete-sel"]')!;
    this.splitBtn = this.panel.querySelector<HTMLButtonElement>('[data-el="split-road"]')!;
    this.delPtBtn = this.panel.querySelector<HTMLButtonElement>('[data-el="del-point"]')!;
    this.selNameEl = this.panel.querySelector<HTMLElement>('[data-el="sel-name"]')!;
    this.selKindEl = this.panel.querySelector<HTMLElement>('[data-el="sel-kind"]')!;
    this.selCoordsEl = this.panel.querySelector<HTMLElement>('[data-el="sel-coords"]')!;
    this.statusEl = this.panel.querySelector<HTMLElement>('[data-el="status"]')!;

    this.decorGridEl = this.panel.querySelector<HTMLElement>('[data-el="decor-grid"]')!;
    this.customGlbInput = this.panel.querySelector<HTMLInputElement>('[data-el="custom-glb-input"]')!;
    this.buildGridEl = this.panel.querySelector<HTMLElement>('[data-el="build-grid"]')!;
    this.buildStatusEl = this.panel.querySelector<HTMLElement>('[data-el="build-status"]')!;
    this.cancelPlaceBtn = this.panel.querySelector<HTMLButtonElement>('[data-el="cancel-place"]')!;

    this.modCatTabsEl = this.panel.querySelector<HTMLElement>('[data-el="mod-cats"]')!;
    this.modSearchInput = this.panel.querySelector<HTMLInputElement>('[data-el="mod-search"]')!;
    this.modGridSnapEl = this.panel.querySelector<HTMLElement>('[data-el="mod-grid-snap"]')!;
    this.modHeightStepEl = this.panel.querySelector<HTMLElement>('[data-el="mod-height-step"]')!;
    this.modHeightValEl = this.panel.querySelector<HTMLElement>('[data-el="mod-y-val"]')!;
    this.modListEl = this.panel.querySelector<HTMLElement>('[data-el="mod-list"]')!;
    this.modStatusEl = this.panel.querySelector<HTMLElement>('[data-el="mod-status"]')!;
    this.modCancelBtn = this.panel.querySelector<HTMLButtonElement>('[data-el="mod-cancel"]')!;

    this.keybindListEl = this.panel.querySelector<HTMLElement>('[data-el="keybind-list"]')!;
    this.hotkeyStatusEl = this.panel.querySelector<HTMLElement>('[data-el="hotkey-status"]')!;

    // Stop pointer events from bubbling to 3D viewport
    this.panel.addEventListener('mousedown', (e) => e.stopPropagation());
    this.panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.panel.addEventListener('pointerup', (e) => e.stopPropagation());

    // Tabs
    this.tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.devTab as DevTabId;
        this.setTab(tab);
      });
    });

    // Edit controls
    this.panel.querySelector('[data-el="close"]')?.addEventListener('click', () => callbacks.onClose());
    this.moveBtn.addEventListener('click', () => callbacks.onSetMode('translate'));
    this.rotateBtn.addEventListener('click', () => callbacks.onSetMode('rotate'));
    this.flyBtn.addEventListener('click', () => callbacks.onToggleFlyMode());
    this.deleteBtn.addEventListener('click', () => callbacks.onDeleteSelected());
    this.splitBtn.addEventListener('click', () => callbacks.onSplitRoad());
    this.delPtBtn.addEventListener('click', () => callbacks.onDeleteRoadPoint());
    this.panel.querySelector('[data-el="copy-json"]')?.addEventListener('click', () => callbacks.onCopyJson());
    this.panel.querySelector('[data-el="download-json"]')?.addEventListener('click', () => callbacks.onDownloadJson());
    this.panel.querySelector('[data-el="reset-file"]')?.addEventListener('click', () => callbacks.onResetToFile());

    // Build controls
    this.cancelPlaceBtn.addEventListener('click', () => callbacks.onCancelPlacement());
    this.customGlbInput.addEventListener('keydown', (e) => e.stopPropagation());
    this.panel.querySelector('[data-el="load-custom-glb"]')?.addEventListener('click', () => {
      const file = this.customGlbInput.value.trim();
      if (!file) return;
      callbacks.onSelectBuildPrefab('decor_glb', file);
    });
    this.renderBuildCatalog();

    // Modular Building controls
    this.modSearchInput.addEventListener('keydown', (e) => e.stopPropagation());
    this.modSearchInput.addEventListener('input', () => {
      this.modularSearchQuery = this.modSearchInput.value.trim().toLowerCase();
      this.renderModularPieceList();
    });
    this.panel.querySelector('[data-el="mod-y-down"]')?.addEventListener('click', () => {
      callbacks.onAdjustModularHeight(-1);
    });
    this.panel.querySelector('[data-el="mod-y-up"]')?.addEventListener('click', () => {
      callbacks.onAdjustModularHeight(1);
    });
    this.panel.querySelector('[data-el="mod-y-reset"]')?.addEventListener('click', () => {
      callbacks.onResetModularHeight();
    });
    this.modCancelBtn.addEventListener('click', () => callbacks.onCancelPlacement());
    this.renderModularControls();
    this.renderModularCategories();
    this.renderModularPieceList();

    // Hotkey controls inside Dev Menu
    this.panel.querySelector('[data-el="reset-keys"]')?.addEventListener('click', () => {
      this.listeningAction = null;
      keybindManager.resetDefaults();
      this.setHotkeyStatus('Restored default keybinds.', false);
      this.callbacks.onLog('Reset all hotkeys to defaults.');
    });
    keybindManager.subscribe(() => this.renderKeybinds());
    this.renderKeybinds();

    // Key capture listener when rebinding an action in Hotkeys tab
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.visible || !this.listeningAction) return;
        e.preventDefault();
        e.stopImmediatePropagation();

        if (e.code === 'Escape') {
          this.listeningAction = null;
          this.setHotkeyStatus('Rebind cancelled.', false);
          this.renderKeybinds();
          return;
        }

        const action = this.listeningAction;
        const result = keybindManager.rebind(action, e.code);
        if (!result.ok) {
          this.setHotkeyStatus(
            `Conflict: [${formatKeyCode(e.code)}] is already bound to ${result.conflictLabel}.`,
            true,
          );
          return;
        }

        const meta = KEY_ACTION_LIST.find((m) => m.action === action);
        this.listeningAction = null;
        this.setHotkeyStatus(`Bound ${meta?.label ?? action} to [${formatKeyCode(e.code)}].`, false);
        this.callbacks.onLog(`Rebound ${meta?.label ?? action} to [${formatKeyCode(e.code)}].`);
        this.renderKeybinds();
      },
      true,
    );
  }

  isListeningForKeybind(): boolean {
    return this.visible && this.listeningAction !== null;
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.panel.classList.toggle('hidden', !visible);
    if (!visible) {
      this.listeningAction = null;
      this.renderKeybinds();
    }
  }

  setTab(tab: DevTabId): void {
    this.activeTab = tab;
    if (tab !== 'hotkeys') {
      this.listeningAction = null;
      this.renderKeybinds();
    }
    this.tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.devTab === tab));
    (Object.keys(this.panes) as DevTabId[]).forEach((k) => {
      this.panes[k].classList.toggle('hidden', k !== tab);
    });
  }

  setMode(mode: EditorMode): void {
    this.moveBtn.classList.toggle('active', mode === 'translate');
    this.rotateBtn.classList.toggle('active', mode === 'rotate');
  }

  setFlyMode(enabled: boolean): void {
    this.flyBtn.textContent = enabled ? 'No-Clip Fly Mode: ON' : 'No-Clip Fly Mode: OFF';
    this.flyBtn.classList.toggle('active', enabled);
  }

  setActivePlacement(prefab: PropPrefabId | null): void {
    this.activePrefab = prefab;
    this.cancelPlaceBtn.classList.toggle('hidden', prefab === null);
    if (prefab) {
      const decorMeta =
        prefab !== 'decor_glb' ? DECOR_CATALOG.find((d) => d.id === prefab) : undefined;
      const meta = PREFAB_CATALOG.find((c) => c.id === prefab);
      this.buildStatusEl.textContent = `Placing: ${decorMeta?.label ?? meta?.label ?? prefab}`;
    } else {
      this.buildStatusEl.textContent = 'Select a decor .glb or prefab to place.';
    }
    this.renderBuildCatalog();
  }

  setModularPlacementState(state: ModularPlacementState): void {
    this.modularState = { ...state };
    const sign = state.heightOffset >= 0 ? '+' : '';
    this.modHeightValEl.textContent = `Y ${sign}${state.heightOffset.toFixed(1)}m`;
    this.modCancelBtn.classList.toggle('hidden', state.activeAssetPath === null);
    if (state.activeAssetPath) {
      const entry = findModularAssetByPath(state.activeAssetPath);
      const snapTxt = state.gridSize > 0 ? `${state.gridSize}m` : 'Free';
      this.modStatusEl.textContent = `${entry?.label ?? 'Modular'} · Grid ${snapTxt} · Rot ${state.yawDeg}°`;
    } else {
      this.modStatusEl.textContent = 'Pick a modular piece to snap & place.';
    }
    this.renderModularControls();
    this.renderModularPieceList();
  }

  private renderModularControls(): void {
    this.modGridSnapEl.innerHTML = '';
    for (const [val, lbl] of [
      [2.0, '2m'],
      [1.0, '1m'],
      [0.5, '0.5m'],
      [0, 'Off'],
    ] as const) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mod-pill-btn${Math.abs(this.modularState.gridSize - val) < 0.01 ? ' active' : ''}`;
      btn.textContent = lbl;
      btn.addEventListener('click', () => this.callbacks.onSetModularGrid(val));
      this.modGridSnapEl.appendChild(btn);
    }

    this.modHeightStepEl.innerHTML = '';
    for (const [val, lbl] of [
      [0.5, '0.5m'],
      [1.0, '1m'],
      [3.0, '3m Story'],
    ] as const) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mod-pill-btn${Math.abs(this.modularState.heightStep - val) < 0.01 ? ' active' : ''}`;
      btn.textContent = lbl;
      btn.addEventListener('click', () => this.callbacks.onSetModularHeightStep(val));
      this.modHeightStepEl.appendChild(btn);
    }
  }

  private renderModularCategories(): void {
    this.modCatTabsEl.innerHTML = '';
    for (const cat of MODULAR_CATEGORIES) {
      const count = MODULAR_CATALOG.filter((e) => e.category === cat.id).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mod-cat-btn${this.activeModularCat === cat.id ? ' active' : ''}`;
      btn.textContent = `${cat.icon} ${cat.label} (${count})`;
      btn.addEventListener('click', () => {
        this.activeModularCat = cat.id;
        this.renderModularCategories();
        this.renderModularPieceList();
      });
      this.modCatTabsEl.appendChild(btn);
    }
  }

  private renderModularPieceList(): void {
    this.modListEl.innerHTML = '';
    const q = this.modularSearchQuery;
    const items = MODULAR_CATALOG.filter((item) => {
      if (q.length > 0) {
        return item.label.toLowerCase().includes(q) || item.id.toLowerCase().includes(q);
      }
      return item.category === this.activeModularCat;
    });

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'dev-hint';
      empty.textContent = 'No modular pieces match that filter.';
      this.modListEl.appendChild(empty);
      return;
    }

    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isActive = this.modularState.activeAssetPath === item.assetPath;
      btn.className = `mod-piece-btn${isActive ? ' active' : ''}`;
      btn.title = `${item.id} (${item.size.map((n) => n.toFixed(2)).join('×')}m · pivot ${item.pivot})`;
      btn.innerHTML = `
        <span class="mod-piece-name">${item.label}</span>
        <span class="mod-piece-dim">${item.size[0].toFixed(1)}×${item.size[1].toFixed(1)}×${item.size[2].toFixed(1)}m</span>
      `;
      btn.addEventListener('click', () => {
        this.callbacks.onSelectModularPiece(item.assetPath);
      });
      this.modListEl.appendChild(btn);
    }
  }

  updateSelection(info: EditorSelectionInfo): void {
    this.selNameEl.textContent = info.label;
    this.selKindEl.textContent = info.kindLabel;
    if (info.type === 'none') {
      this.selCoordsEl.textContent = '—';
    } else {
      const deg = Math.round(((info.rotationY * 180) / Math.PI) % 360);
      this.selCoordsEl.textContent = `X ${info.x.toFixed(2)}  Y ${info.y.toFixed(2)}  Z ${info.z.toFixed(2)} · Rot ${deg}°`;
    }
    this.deleteBtn.disabled = !info.canDelete;
    this.splitBtn.disabled = !info.canSplitRoad;
    this.delPtBtn.disabled = !info.canDeleteRoadPoint;
  }

  setStatus(text: string): void {
    this.statusEl.textContent = text;
  }

  private renderBuildCatalog(): void {
    this.decorGridEl.innerHTML = '';
    for (const item of DECOR_CATALOG) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `build-item-btn decor-item${this.activePrefab === item.id ? ' active' : ''}`;
      btn.innerHTML = `<span class="build-item-icon">${item.icon}</span><span class="build-item-label">${item.label}</span>`;
      btn.addEventListener('click', () => {
        this.callbacks.onSelectBuildPrefab(item.id);
      });
      this.decorGridEl.appendChild(btn);
    }

    this.buildGridEl.innerHTML = '';
    for (const item of PREFAB_CATALOG) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `build-item-btn${this.activePrefab === item.id ? ' active' : ''}`;
      btn.innerHTML = `<span class="build-item-icon">${item.icon}</span><span class="build-item-label">${item.label}</span>`;
      btn.addEventListener('click', () => {
        this.callbacks.onSelectBuildPrefab(item.id);
      });
      this.buildGridEl.appendChild(btn);
    }
  }

  private setHotkeyStatus(text: string, isError: boolean): void {
    this.hotkeyStatusEl.textContent = text;
    this.hotkeyStatusEl.classList.toggle('is-error', isError);
  }

  private renderKeybinds(): void {
    this.keybindListEl.innerHTML = '';
    let currentGroup = '';

    for (const meta of KEY_ACTION_LIST) {
      if (meta.group !== currentGroup) {
        currentGroup = meta.group;
        const heading = document.createElement('div');
        heading.className = 'keybind-group-title';
        heading.textContent = currentGroup;
        this.keybindListEl.appendChild(heading);
      }

      const row = document.createElement('div');
      row.className = 'keybind-row';

      const name = document.createElement('span');
      name.className = 'keybind-action-name';
      name.textContent = meta.label;

      const btn = document.createElement('button');
      btn.type = 'button';
      const isListening = this.listeningAction === meta.action;
      btn.className = `keybind-btn${isListening ? ' listening' : ''}`;
      btn.textContent = isListening ? 'Press key…' : keybindManager.getLabel(meta.action);
      btn.addEventListener('click', () => {
        this.listeningAction = isListening ? null : meta.action;
        this.setHotkeyStatus(
          this.listeningAction
            ? `Press any key for ${meta.label} (Esc cancels)…`
            : 'Rebind cancelled.',
          false,
        );
        this.renderKeybinds();
      });

      row.append(name, btn);
      this.keybindListEl.appendChild(row);
    }
  }

  getActiveTab(): DevTabId {
    return this.activeTab;
  }
}
