import {
  DEFAULT_APPEARANCE,
  FACIAL_HAIR_OPTIONS,
  HAIR_STYLE_OPTIONS,
  SHIRT_STYLE_OPTIONS,
  SKIN_TONE_PRESETS,
  SLEEVE_LENGTH_OPTIONS,
  UNIFIED_COLOR_PALETTE,
  deleteCharacterSave,
  listSavedCharacters,
  type AppearancePreset,
  type CharacterAppearance,
  type CharacterSaveData,
} from '../systems/saveSystem.ts';
import { OPENING_QUEST_ID, WELCOME_QUEST } from '../systems/questSystem.ts';

export interface MainMenuCallbacks {
  onModeChange: (mode: 'title' | 'create') => void;
  onAppearancePreview: (appearance: CharacterAppearance) => void;
  onRotatePreview: (deltaRad: number) => void;
  onSetPreviewYaw: (yawRad: number) => void;
  onContinueCharacter: (save: CharacterSaveData) => void;
  onCreateCharacter: (name: string, appearance: CharacterAppearance) => void;
}

type ColorCategoryKey = 'hairColor' | 'tunicTint' | 'pantsTint' | 'bootsTint' | 'skinTone';

const COLOR_CATEGORIES: readonly { key: ColorCategoryKey; label: string }[] = [
  { key: 'hairColor', label: 'Hair' },
  { key: 'tunicTint', label: 'Shirt' },
  { key: 'pantsTint', label: 'Pants' },
  { key: 'bootsTint', label: 'Boots' },
  { key: 'skinTone', label: 'Skin' },
];

const RANDOM_NAMES = [
  'Alden',
  'Rowan',
  'Bram',
  'Maren',
  'Cedric',
  'Tamsin',
  'Garrick',
  'Elara',
  'Willem',
  'Freya',
];

function summarizeSaveQuest(save: CharacterSaveData): string {
  if (save.quests.completedQuestIds.includes(OPENING_QUEST_ID)) {
    return `Idlewood Adventurer · ${save.coins}g`;
  }
  const stepNum = Math.min(save.quests.stepIndex + 1, WELCOME_QUEST.steps.length);
  return `Welcome to Idlewood (Step ${stepNum}/${WELCOME_QUEST.steps.length}) · ${save.coins}g`;
}

export class MainMenuModal {
  private readonly overlay: HTMLElement;
  private readonly callbacks: MainMenuCallbacks;
  private visible = true;
  private mode: 'title' | 'create' = 'title';
  private saves: CharacterSaveData[] = [];
  private selectedSaveId: string | null = null;
  private pendingDeleteSave: CharacterSaveData | null = null;
  private activeColorCategory: ColorCategoryKey = 'tunicTint';
  private appearance: CharacterAppearance = { ...DEFAULT_APPEARANCE };
  private draftName = 'Alden';

  // Manual drag-to-rotate state for the Character Creator Studio preview
  private isDraggingPreview = false;
  private lastDragX = 0;

  constructor(parent: HTMLElement, saves: CharacterSaveData[], callbacks: MainMenuCallbacks) {
    this.callbacks = callbacks;
    this.saves = saves;
    this.selectedSaveId = saves[0]?.id ?? null;

    this.overlay = document.createElement('div');
    this.overlay.className = 'main-menu-overlay';
    parent.appendChild(this.overlay);

    this.overlay.addEventListener('mousedown', (e) => e.stopPropagation());
    this.overlay.addEventListener('wheel', (e) => e.stopPropagation());

    window.addEventListener('pointermove', this.onGlobalPointerMove);
    window.addEventListener('pointerup', this.onGlobalPointerUp);

    this.render();
  }

  private readonly onGlobalPointerMove = (e: PointerEvent) => {
    if (!this.isDraggingPreview || !this.visible || this.mode !== 'create') return;
    const dx = e.clientX - this.lastDragX;
    this.lastDragX = e.clientX;
    if (Math.abs(dx) > 0) {
      this.callbacks.onRotatePreview(dx * 0.011);
    }
  };

  private readonly onGlobalPointerUp = () => {
    if (!this.isDraggingPreview) return;
    this.isDraggingPreview = false;
    this.overlay.classList.remove('is-dragging-preview');
  };

  isOpen(): boolean {
    return this.visible;
  }

  getMode(): 'title' | 'create' {
    return this.mode;
  }

  close(): void {
    this.visible = false;
    this.pendingDeleteSave = null;
    this.isDraggingPreview = false;
    this.overlay.classList.remove('is-dragging-preview');
    this.overlay.classList.add('hidden');
  }

  open(saves: CharacterSaveData[]): void {
    this.saves = saves;
    this.selectedSaveId = saves[0]?.id ?? null;
    this.pendingDeleteSave = null;
    this.mode = 'title';
    this.visible = true;
    this.overlay.classList.remove('hidden');
    this.render();
    this.callbacks.onModeChange('title');
  }

  dispose(): void {
    window.removeEventListener('pointermove', this.onGlobalPointerMove);
    window.removeEventListener('pointerup', this.onGlobalPointerUp);
    this.overlay.remove();
  }

  private setMode(next: 'title' | 'create'): void {
    this.mode = next;
    this.pendingDeleteSave = null;
    this.isDraggingPreview = false;
    this.render();
    this.callbacks.onModeChange(next);
    if (next === 'create') {
      this.callbacks.onAppearancePreview({ ...this.appearance });
      this.callbacks.onSetPreviewYaw(0.12);
    }
  }

  private renderDeleteConfirmationModal(target: CharacterSaveData): HTMLElement {
    const backdrop = document.createElement('div');
    backdrop.className = 'confirm-delete-backdrop';

    const dialog = document.createElement('div');
    dialog.className = 'confirm-delete-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-label', 'Confirm Delete Character');
    dialog.innerHTML = `
      <h3 class="confirm-delete-title">Delete Character?</h3>
      <p class="confirm-delete-text">
        This will permanently delete <strong>${target.name}</strong> and all saved inventory, skills, and quest progress.
      </p>
      <label class="confirm-delete-label" for="confirm-delete-input">
        Type <code>delete</code> to confirm:
      </label>
      <input
        id="confirm-delete-input"
        type="text"
        class="char-name-input confirm-delete-input"
        autocomplete="off"
        placeholder="delete"
      />
      <div class="confirm-delete-actions">
        <button type="button" class="medieval-btn secondary" data-el="cancel-del">Cancel</button>
        <button type="button" class="medieval-btn danger-btn" data-el="confirm-del" disabled>Confirm Delete</button>
      </div>
    `;

    const input = dialog.querySelector<HTMLInputElement>('#confirm-delete-input')!;
    const confirmBtn = dialog.querySelector<HTMLButtonElement>('[data-el="confirm-del"]')!;
    const cancelBtn = dialog.querySelector<HTMLButtonElement>('[data-el="cancel-del"]')!;

    const performDelete = () => {
      if (input.value.trim().toLowerCase() !== 'delete') return;
      deleteCharacterSave(target.id);
      this.pendingDeleteSave = null;
      this.saves = listSavedCharacters();
      if (this.selectedSaveId === target.id) {
        this.selectedSaveId = this.saves[0]?.id ?? null;
      }
      this.render();
    };

    input.addEventListener('input', () => {
      confirmBtn.disabled = input.value.trim().toLowerCase() !== 'delete';
    });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.code === 'Escape') {
        e.preventDefault();
        this.pendingDeleteSave = null;
        this.render();
      } else if (e.code === 'Enter' && !confirmBtn.disabled) {
        e.preventDefault();
        performDelete();
      }
    });

    cancelBtn.addEventListener('click', () => {
      this.pendingDeleteSave = null;
      this.render();
    });
    confirmBtn.addEventListener('click', performDelete);

    backdrop.appendChild(dialog);
    requestAnimationFrame(() => input.focus());
    return backdrop;
  }

  private render(): void {
    this.overlay.classList.toggle('is-create-mode', this.mode === 'create');
    this.overlay.innerHTML = '';

    if (this.mode === 'title') {
      const card = document.createElement('div');
      card.className = 'menu-card';

      const selectedSave =
        this.saves.find((s) => s.id === this.selectedSaveId) ?? this.saves[0] ?? null;

      card.innerHTML = `
        <div class="menu-crest">⚔</div>
        <h1 class="menu-title">IDLEWOOD</h1>
        <p class="menu-subtitle">A Handcrafted Medieval Meadow RPG</p>
        <div class="menu-actions" data-el="actions"></div>
      `;

      const actionsEl = card.querySelector<HTMLElement>('[data-el="actions"]')!;

      if (selectedSave) {
        const continueBtn = document.createElement('button');
        continueBtn.type = 'button';
        continueBtn.className = 'menu-btn primary';
        continueBtn.innerHTML = `
          <span class="menu-btn-title">Continue as ${selectedSave.name}</span>
          <span class="menu-btn-sub">${summarizeSaveQuest(selectedSave)}</span>
        `;
        continueBtn.addEventListener('click', () => {
          this.close();
          this.callbacks.onContinueCharacter(selectedSave);
        });
        actionsEl.appendChild(continueBtn);

        const listLabel = document.createElement('div');
        listLabel.className = 'menu-section-label';
        listLabel.textContent = `Saved Characters (${this.saves.length})`;
        actionsEl.appendChild(listLabel);

        const listWrap = document.createElement('div');
        listWrap.className = 'saved-char-list';
        for (const save of this.saves) {
          const row = document.createElement('div');
          row.className = `saved-char-row${save.id === selectedSave.id ? ' active' : ''}`;

          const selectBtn = document.createElement('button');
          selectBtn.type = 'button';
          selectBtn.className = 'saved-char-select';
          selectBtn.innerHTML = `
            <span class="saved-char-name">${save.name}</span>
            <span class="saved-char-meta">${summarizeSaveQuest(save)}</span>
          `;
          selectBtn.addEventListener('click', () => {
            this.selectedSaveId = save.id;
            this.render();
          });

          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'saved-char-del-btn';
          delBtn.title = `Delete ${save.name}`;
          delBtn.textContent = 'Delete';
          delBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.pendingDeleteSave = save;
            this.render();
          });

          row.append(selectBtn, delBtn);
          listWrap.appendChild(row);
        }
        actionsEl.appendChild(listWrap);
      }

      const createBtn = document.createElement('button');
      createBtn.type = 'button';
      createBtn.className = selectedSave ? 'menu-btn secondary' : 'menu-btn primary';
      createBtn.innerHTML = `
        <span class="menu-btn-title">${selectedSave ? 'Create New Character' : 'Create Character'}</span>
        <span class="menu-btn-sub">Customize your adventurer &amp; enter the Inn Great Room</span>
      `;
      createBtn.addEventListener('click', () => this.setMode('create'));
      actionsEl.appendChild(createBtn);

      const foot = document.createElement('div');
      foot.className = 'menu-footer-note';
      foot.textContent =
        'Character progress auto-saves locally · World layout stays synced to worldLayout.json';
      card.appendChild(foot);

      this.overlay.appendChild(card);

      if (this.pendingDeleteSave) {
        this.overlay.appendChild(this.renderDeleteConfirmationModal(this.pendingDeleteSave));
      }
      return;
    }

    // Character Creation Screen: left-docked customization card + right interactive drag-to-rotate studio
    const createCard = document.createElement('div');
    createCard.className = 'menu-card creation-card';

    createCard.innerHTML = `
      <div class="creation-header">
        <div>
          <h2 class="creation-title">Create Adventurer</h2>
          <p class="creation-subtitle">Isolated Studio · Drag preview to rotate</p>
        </div>
        <button type="button" class="menu-back-btn" data-el="back">← Back</button>
      </div>
      <div class="name-field-group">
        <label class="customize-label" for="char-name-input">Character Name</label>
        <div class="name-input-row">
          <input
            id="char-name-input"
            type="text"
            class="char-name-input"
            maxlength="20"
            autocomplete="off"
            placeholder="Enter name…"
          />
          <button type="button" class="name-rand-btn" data-el="rand-name" title="Random medieval name">🎲</button>
        </div>
      </div>

      <div class="customize-group">
        <div class="customize-label"><span>Hair Style</span></div>
        <div class="pill-row wrap" data-el="hair-styles"></div>
      </div>

      <div class="customize-group">
        <div class="customize-label"><span>Facial Hair</span></div>
        <div class="pill-row wrap" data-el="facial-hair"></div>
      </div>

      <div class="customize-group">
        <div class="customize-label">
          <span>Shirt Style</span>
          <span class="sleeve-inline-toggle" data-el="sleeve-lengths"></span>
        </div>
        <div class="pill-row wrap" data-el="shirt-styles"></div>
      </div>

      <div class="customize-group">
        <div class="customize-label">
          <span>Color Customization</span>
          <span class="customize-current" data-el="active-swatch-name"></span>
        </div>
        <div class="color-cat-tabs" data-el="color-cats"></div>
        <div class="swatch-row unified-swatch-grid" data-el="unified-swatches"></div>
      </div>

      <div class="preview-rotate-row four-col">
        <button type="button" class="rotate-btn" data-el="rot-left">↺ Left</button>
        <button type="button" class="rotate-btn" data-el="view-front">Front</button>
        <button type="button" class="rotate-btn" data-el="view-back">Back</button>
        <button type="button" class="rotate-btn" data-el="rot-right">Right ↻</button>
      </div>
      <button type="button" class="menu-btn primary enter-world-btn" data-el="enter-world">
        <span class="menu-btn-title">Enter World</span>
        <span class="menu-btn-sub">Spawn in Idlewood Inn Great Room</span>
      </button>
    `;

    const nameInput = createCard.querySelector<HTMLInputElement>('#char-name-input')!;
    nameInput.value = this.draftName;
    nameInput.addEventListener('input', () => {
      this.draftName = nameInput.value;
    });
    nameInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.code === 'Enter') {
        e.preventDefault();
        submitCreation();
      }
    });

    const submitCreation = () => {
      const cleaned = this.draftName.trim().slice(0, 20) || 'Alden';
      this.draftName = cleaned;
      this.close();
      this.callbacks.onCreateCharacter(cleaned, { ...this.appearance });
    };

    createCard.querySelector('[data-el="back"]')?.addEventListener('click', () => {
      this.setMode('title');
    });

    createCard.querySelector('[data-el="rand-name"]')?.addEventListener('click', () => {
      const pool = RANDOM_NAMES.filter((n) => n !== this.draftName);
      this.draftName = pool[Math.floor(Math.random() * pool.length)] ?? 'Alden';
      nameInput.value = this.draftName;
    });

    // Hair Style buttons (Default / Ponytail / Short Crop / Slick Back / Long / Bald)
    const hairStyleRow = createCard.querySelector<HTMLElement>('[data-el="hair-styles"]')!;
    for (const opt of HAIR_STYLE_OPTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `style-pill-btn${this.appearance.hairStyle === opt.id ? ' active' : ''}`;
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        this.appearance.hairStyle = opt.id;
        this.callbacks.onAppearancePreview({ ...this.appearance });
        this.render();
      });
      hairStyleRow.appendChild(btn);
    }

    // Facial Hair buttons (None / Mustache / Goatee / Full Beard / Long Beard)
    const facialHairRow = createCard.querySelector<HTMLElement>('[data-el="facial-hair"]')!;
    for (const opt of FACIAL_HAIR_OPTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `style-pill-btn${this.appearance.facialHair === opt.id ? ' active' : ''}`;
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        this.appearance.facialHair = opt.id;
        this.callbacks.onAppearancePreview({ ...this.appearance });
        this.render();
      });
      facialHairRow.appendChild(btn);
    }

    // Sleeve Length buttons (Long Sleeves / Short Sleeves)
    const sleeveRow = createCard.querySelector<HTMLElement>('[data-el="sleeve-lengths"]')!;
    for (const opt of SLEEVE_LENGTH_OPTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `style-pill-btn sleeve-mini-btn${this.appearance.sleeveLength === opt.id ? ' active' : ''}`;
      btn.textContent = opt.id === 'long' ? 'Long' : 'Short';
      btn.title = opt.label;
      btn.addEventListener('click', () => {
        this.appearance.sleeveLength = opt.id;
        this.callbacks.onAppearancePreview({ ...this.appearance });
        this.render();
      });
      sleeveRow.appendChild(btn);
    }

    // OSRS-style Shirt Styles
    const shirtStyleRow = createCard.querySelector<HTMLElement>('[data-el="shirt-styles"]')!;
    for (const opt of SHIRT_STYLE_OPTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `style-pill-btn${this.appearance.shirtStyle === opt.id ? ' active' : ''}`;
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        this.appearance.shirtStyle = opt.id;
        this.callbacks.onAppearancePreview({ ...this.appearance });
        this.render();
      });
      shirtStyleRow.appendChild(btn);
    }

    // Color category selector tabs + shared unified palette swatches
    const catTabsEl = createCard.querySelector<HTMLElement>('[data-el="color-cats"]')!;
    for (const cat of COLOR_CATEGORIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `color-cat-btn${this.activeColorCategory === cat.key ? ' active' : ''}`;
      btn.innerHTML = `<span class="color-cat-dot" style="background:${this.appearance[cat.key]}"></span><span>${cat.label}</span>`;
      btn.addEventListener('click', () => {
        this.activeColorCategory = cat.key;
        this.render();
      });
      catTabsEl.appendChild(btn);
    }

    const palette: readonly AppearancePreset[] =
      this.activeColorCategory === 'skinTone' ? SKIN_TONE_PRESETS : UNIFIED_COLOR_PALETTE;
    const activeHex = this.appearance[this.activeColorCategory].toLowerCase();
    const activePreset = palette.find((p) => p.hex.toLowerCase() === activeHex);
    const activeCatMeta = COLOR_CATEGORIES.find((c) => c.key === this.activeColorCategory);
    const activeNameEl = createCard.querySelector<HTMLElement>('[data-el="active-swatch-name"]')!;
    activeNameEl.textContent = `${activeCatMeta?.label ?? ''}: ${activePreset?.label ?? activeHex}`;

    const swatchGrid = createCard.querySelector<HTMLElement>('[data-el="unified-swatches"]')!;
    for (const preset of palette) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn';
      btn.title = preset.label;
      btn.style.background = preset.hex;
      if (preset.hex.toLowerCase() === activeHex) {
        btn.classList.add('active');
      }
      btn.addEventListener('click', () => {
        this.appearance[this.activeColorCategory] = preset.hex;
        this.callbacks.onAppearancePreview({ ...this.appearance });
        this.render();
      });
      swatchGrid.appendChild(btn);
    }

    createCard.querySelector('[data-el="rot-left"]')?.addEventListener('click', () => {
      this.callbacks.onRotatePreview(-Math.PI / 4);
    });
    createCard.querySelector('[data-el="rot-right"]')?.addEventListener('click', () => {
      this.callbacks.onRotatePreview(Math.PI / 4);
    });
    createCard.querySelector('[data-el="view-front"]')?.addEventListener('click', () => {
      this.callbacks.onSetPreviewYaw(0.12);
    });
    createCard.querySelector('[data-el="view-back"]')?.addEventListener('click', () => {
      this.callbacks.onSetPreviewYaw(Math.PI + 0.12);
    });
    createCard.querySelector('[data-el="enter-world"]')?.addEventListener('click', submitCreation);

    const dragStage = document.createElement('div');
    dragStage.className = 'studio-drag-stage';
    dragStage.innerHTML = `<div class="studio-drag-hint">↔ Click &amp; drag to rotate character</div>`;
    dragStage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.isDraggingPreview = true;
      this.lastDragX = e.clientX;
      this.overlay.classList.add('is-dragging-preview');
    });

    this.overlay.append(createCard, dragStage);
  }
}
