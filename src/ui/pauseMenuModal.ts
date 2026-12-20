export interface PauseMenuCallbacks {
  onResume: () => void;
  onRespawnAtInn: () => void;
  onLogout: () => void;
  onVisibilityChange: (open: boolean) => void;
}

/**
 * Medieval-styled ESC Pause Menu allowing the player to Resume, Respawn at the
 * Idlewood Inn Great Room, or Logout / Switch Character cleanly.
 */
export class PauseMenuModal {
  private readonly overlay: HTMLElement;
  private readonly charNameEl: HTMLElement;
  private readonly callbacks: PauseMenuCallbacks;
  private open = false;

  constructor(parent: HTMLElement, callbacks: PauseMenuCallbacks) {
    this.callbacks = callbacks;

    this.overlay = document.createElement('div');
    this.overlay.className = 'pause-menu-overlay hidden';
    this.overlay.innerHTML = `
      <div class="menu-card pause-card" role="dialog" aria-label="Pause Menu">
        <div class="menu-crest">⏸</div>
        <h2 class="pause-title">Paused</h2>
        <p class="pause-subtitle" data-el="char-name">Adventurer · Idlewood</p>
        <div class="menu-actions">
          <button type="button" class="menu-btn primary" data-el="resume">
            <span class="menu-btn-title">Resume</span>
            <span class="menu-btn-sub">Return to Idlewood (Esc)</span>
          </button>
          <button type="button" class="menu-btn secondary" data-el="respawn">
            <span class="menu-btn-title">Respawn at Idlewood Inn</span>
            <span class="menu-btn-sub">Return safely to the Great Room &amp; restore vitals</span>
          </button>
          <button type="button" class="menu-btn secondary pause-logout-btn" data-el="logout">
            <span class="menu-btn-title">Logout / Switch Character</span>
            <span class="menu-btn-sub">Save progress &amp; return to Character Menu</span>
          </button>
        </div>
      </div>
    `;
    parent.appendChild(this.overlay);

    this.charNameEl = this.overlay.querySelector<HTMLElement>('[data-el="char-name"]')!;

    this.overlay.addEventListener('mousedown', (e) => e.stopPropagation());
    this.overlay.addEventListener('wheel', (e) => e.stopPropagation());

    this.overlay.querySelector('[data-el="resume"]')?.addEventListener('click', () => {
      this.close();
      this.callbacks.onResume();
    });
    this.overlay.querySelector('[data-el="respawn"]')?.addEventListener('click', () => {
      this.close();
      this.callbacks.onRespawnAtInn();
    });
    this.overlay.querySelector('[data-el="logout"]')?.addEventListener('click', () => {
      this.close();
      this.callbacks.onLogout();
    });
  }

  setCharacterName(name: string): void {
    this.charNameEl.textContent = `${name} · Idlewood`;
  }

  isOpen(): boolean {
    return this.open;
  }

  show(): void {
    if (this.open) return;
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    this.open = true;
    this.overlay.classList.remove('hidden');
    this.callbacks.onVisibilityChange(true);
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.overlay.classList.add('hidden');
    this.callbacks.onVisibilityChange(false);
  }

  toggle(): void {
    if (this.open) {
      this.close();
      this.callbacks.onResume();
    } else {
      this.show();
    }
  }

  dispose(): void {
    this.overlay.remove();
  }
}
