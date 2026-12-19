import * as THREE from 'three';
import type { PlayerVitals } from '../player/playerController.ts';
import type { ActivePrompt } from '../systems/interactionSystem.ts';
import { keybindManager } from '../systems/keybindManager.ts';
import { ChatLogPanel, type LogTone } from './chatLogPanel.ts';

export type { LogTone };

export interface SkillEntry {
  name: string;
  level: number;
  icon: string;
}

const INITIAL_SKILLS: SkillEntry[] = [
  { name: 'Mining', level: 1, icon: '⛏' },
  { name: 'Woodworking', level: 1, icon: '🪓' },
  { name: 'Fishing', level: 1, icon: '🎣' },
  { name: 'Farming', level: 1, icon: '🌾' },
  { name: 'Blacksmithing', level: 1, icon: '🔨' },
  { name: 'Leatherworking', level: 1, icon: '🛡' },
  { name: 'Tailoring', level: 1, icon: '🧵' },
  { name: 'Cooking', level: 1, icon: '🍲' },
  { name: 'Apothecary', level: 1, icon: '⚗' },
  { name: 'Combat', level: 1, icon: '⚔' },
  { name: 'Archery', level: 1, icon: '🏹' },
  { name: 'Magic', level: 1, icon: '✨' },
];

export interface HudCallbacks {
  onToggleInventory: () => void;
  onToggleDevMode: () => void;
  onSkillsVisibilityChange: (open: boolean) => void;
  onChatFocusChange: (focused: boolean) => void;
}

export class HudManager {
  readonly root: HTMLElement;
  readonly chatLog: ChatLogPanel;

  private readonly hpFill: HTMLElement;
  private readonly hpText: HTMLElement;
  private readonly stamFill: HTMLElement;
  private readonly stamText: HTMLElement;
  private readonly manaFill: HTMLElement;
  private readonly manaText: HTMLElement;
  private readonly zoneNameEl: HTMLElement;
  private readonly coordsEl: HTMLElement;
  private readonly promptEl: HTMLElement;
  private readonly promptKeyEl: HTMLElement;
  private readonly promptLabelEl: HTMLElement;
  private readonly skillsModal: HTMLElement;
  private readonly skillsToggleBtn: HTMLElement;
  private readonly invToggleBtn: HTMLElement;
  private readonly devToggleBtn: HTMLElement;
  private readonly controlsLine1: HTMLElement;
  private readonly controlsLine2: HTMLElement;
  private readonly pointerHintEl: HTMLElement;

  private skillsOpen = false;
  private readonly skills: SkillEntry[] = INITIAL_SKILLS.map((s) => ({ ...s }));
  private lastZoneText = '';
  private readonly callbacks: HudCallbacks;

  constructor(container: HTMLElement, callbacks: HudCallbacks) {
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'hud-root';
    this.root.innerHTML = `
      <!-- Top-Left: Vitals & 3 Valheim-style empty food buff slots -->
      <div class="hud-vitals-panel">
        <div class="vitals-bars">
          <div class="vital-row">
            <span class="vital-label">HP</span>
            <div class="vital-track"><div class="vital-fill vital-hp" data-el="hp-fill"></div></div>
            <span class="vital-value" data-el="hp-text">100 / 100</span>
          </div>
          <div class="vital-row">
            <span class="vital-label">STA</span>
            <div class="vital-track"><div class="vital-fill vital-stamina" data-el="stam-fill"></div></div>
            <span class="vital-value" data-el="stam-text">100 / 100</span>
          </div>
          <div class="vital-row">
            <span class="vital-label">MP</span>
            <div class="vital-track"><div class="vital-fill vital-mana" data-el="mana-fill"></div></div>
            <span class="vital-value" data-el="mana-text">100 / 100</span>
          </div>
        </div>
        <div class="food-slots" title="Food Buff Slots (Empty)">
          <div class="food-slot" aria-label="Empty food buff slot 1"><span>✦</span></div>
          <div class="food-slot" aria-label="Empty food buff slot 2"><span>✦</span></div>
          <div class="food-slot" aria-label="Empty food buff slot 3"><span>✦</span></div>
        </div>
      </div>

      <!-- Top-Center: Subtle zone banner -->
      <div class="hud-zone-banner">
        <div class="zone-title" data-el="zone-name">Idlewood Crossroads</div>
        <div class="zone-coords" data-el="coords">0m, 10m</div>
      </div>

      <!-- Top-Right: Toolbar & Dynamic Controls Card -->
      <div class="hud-top-right">
        <div class="hud-toolbar">
          <button type="button" class="hud-btn" data-el="inv-toggle" title="Open Inventory">
            <kbd data-key="inventory">I</kbd> Bag
          </button>
          <button type="button" class="hud-btn" data-el="skills-toggle" title="Open Skills">
            <kbd data-key="skills">K</kbd> Skills
          </button>
          <button type="button" class="hud-btn dev-toggle" data-el="dev-toggle" title="Dev Mode (Edit, Build &amp; Hotkeys)">
            <kbd data-key="devMode">F1</kbd> Dev
          </button>
        </div>
        <div class="controls-card">
          <div data-el="controls-line-1"></div>
          <div data-el="controls-line-2"></div>
          <div class="pointer-hint" data-el="pointer-hint">Right-drag or click viewport to orbit</div>
        </div>
      </div>

      <!-- Floating world-anchored [E] prompt -->
      <div class="interact-prompt hidden" data-el="prompt">
        <kbd class="prompt-key" data-el="prompt-key">E</kbd>
        <span class="prompt-label" data-el="prompt-label"></span>
      </div>

      <!-- Toggleable 12-Skill Panel -->
      <div class="skills-panel hidden" data-el="skills-modal" role="dialog" aria-label="Skills">
        <div class="panel-header">
          <div>
            <h2>Character Skills</h2>
            <p class="panel-subtitle">Idlewood Adventurer — 12 Disciplines</p>
          </div>
          <button type="button" class="panel-close" data-el="skills-close" aria-label="Close Skills">✕</button>
        </div>
        <div class="skills-grid" data-el="skills-grid"></div>
      </div>
    `;

    container.appendChild(this.root);

    this.hpFill = this.q('[data-el="hp-fill"]');
    this.hpText = this.q('[data-el="hp-text"]');
    this.stamFill = this.q('[data-el="stam-fill"]');
    this.stamText = this.q('[data-el="stam-text"]');
    this.manaFill = this.q('[data-el="mana-fill"]');
    this.manaText = this.q('[data-el="mana-text"]');
    this.zoneNameEl = this.q('[data-el="zone-name"]');
    this.coordsEl = this.q('[data-el="coords"]');
    this.promptEl = this.q('[data-el="prompt"]');
    this.promptKeyEl = this.q('[data-el="prompt-key"]');
    this.promptLabelEl = this.q('[data-el="prompt-label"]');
    this.skillsModal = this.q('[data-el="skills-modal"]');
    this.skillsToggleBtn = this.q('[data-el="skills-toggle"]');
    this.invToggleBtn = this.q('[data-el="inv-toggle"]');
    this.devToggleBtn = this.q('[data-el="dev-toggle"]');
    this.controlsLine1 = this.q('[data-el="controls-line-1"]');
    this.controlsLine2 = this.q('[data-el="controls-line-2"]');
    this.pointerHintEl = this.q('[data-el="pointer-hint"]');

    this.chatLog = new ChatLogPanel(this.root, {
      onChatFocusChange: (focused) => this.callbacks.onChatFocusChange(focused),
    });

    this.renderSkills();
    this.syncKeybindLabels();
    keybindManager.subscribe(() => this.syncKeybindLabels());

    this.root.addEventListener('mousedown', (e) => {
      if ((e.target as HTMLElement).closest('button, input, .skills-panel, .hud-chat-box, .hud-vitals-panel')) {
        e.stopPropagation();
      }
    });

    this.invToggleBtn.addEventListener('click', () => this.callbacks.onToggleInventory());
    this.skillsToggleBtn.addEventListener('click', () => this.toggleSkills());
    this.devToggleBtn.addEventListener('click', () => this.callbacks.onToggleDevMode());
    this.q('[data-el="skills-close"]').addEventListener('click', () => this.setSkillsOpen(false));
  }

  private q(selector: string): HTMLElement {
    const el = this.root.querySelector<HTMLElement>(selector);
    if (!el) throw new Error(`Missing HUD element: ${selector}`);
    return el;
  }

  private syncKeybindLabels(): void {
    const invK = keybindManager.getLabel('inventory');
    const skillsK = keybindManager.getLabel('skills');
    const devK = keybindManager.getLabel('devMode');
    const intK = keybindManager.getLabel('interact');
    const fwd = keybindManager.getLabel('moveForward');
    const left = keybindManager.getLabel('moveLeft');
    const back = keybindManager.getLabel('moveBack');
    const right = keybindManager.getLabel('moveRight');
    const sprint = keybindManager.getLabel('sprint');
    const jump = keybindManager.getLabel('jump');
    const chat = keybindManager.getLabel('chatFocus');

    this.q('[data-key="inventory"]').textContent = invK;
    this.q('[data-key="skills"]').textContent = skillsK;
    this.q('[data-key="devMode"]').textContent = devK;
    this.promptKeyEl.textContent = intK;

    this.controlsLine1.innerHTML = `<kbd>${fwd}${left}${back}${right}</kbd> Move · <kbd>${sprint}</kbd> Sprint · <kbd>${jump}</kbd> Jump`;
    this.controlsLine2.innerHTML = `<kbd>${intK}</kbd> Interact · <kbd>${chat}</kbd> Chat · <kbd>RMB</kbd> Orbit`;
  }

  private renderSkills(): void {
    const grid = this.q('[data-el="skills-grid"]');
    grid.innerHTML = '';
    for (const sk of this.skills) {
      const card = document.createElement('div');
      card.className = 'skill-card';
      card.innerHTML = `
        <div class="skill-card-top">
          <span class="skill-icon">${sk.icon}</span>
          <span class="skill-name">${sk.name}</span>
          <span class="skill-level">Lv ${sk.level}</span>
        </div>
        <div class="skill-xp-track"><div class="skill-xp-fill" style="width: 0%"></div></div>
      `;
      grid.appendChild(card);
    }
  }

  isSkillsOpen(): boolean {
    return this.skillsOpen;
  }

  toggleSkills(): void {
    this.setSkillsOpen(!this.skillsOpen);
  }

  setSkillsOpen(open: boolean): void {
    if (this.skillsOpen === open) return;
    this.skillsOpen = open;
    this.skillsModal.classList.toggle('hidden', !open);
    this.skillsToggleBtn.classList.toggle('active', open);
    if (open && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    this.callbacks.onSkillsVisibilityChange(open);
  }

  setInventoryButtonActive(active: boolean): void {
    this.invToggleBtn.classList.toggle('active', active);
  }

  setDevButtonActive(active: boolean): void {
    this.devToggleBtn.classList.toggle('active', active);
  }

  updateVitals(v: PlayerVitals): void {
    this.hpFill.style.width = `${(v.hp / v.maxHp) * 100}%`;
    this.hpText.textContent = `${Math.round(v.hp)} / ${v.maxHp}`;

    this.stamFill.style.width = `${(v.stamina / v.maxStamina) * 100}%`;
    this.stamText.textContent = `${Math.round(v.stamina)} / ${v.maxStamina}`;

    this.manaFill.style.width = `${(v.mana / v.maxMana) * 100}%`;
    this.manaText.textContent = `${Math.round(v.mana)} / ${v.maxMana}`;
  }

  updateZone(zoneLabel: string, x: number, z: number): void {
    if (zoneLabel !== this.lastZoneText) {
      this.lastZoneText = zoneLabel;
      this.zoneNameEl.textContent = zoneLabel;
    }
    this.coordsEl.textContent = `${Math.round(x)}m, ${Math.round(z)}m`;
  }

  updatePointerHint(pointerLocked: boolean, devMode: boolean, flyMode: boolean): void {
    if (flyMode) {
      this.pointerHintEl.textContent = 'No-Clip Fly ON · WASD fly · Space Up · Ctrl/Q Down';
    } else if (devMode) {
      this.pointerHintEl.textContent = 'Dev Mode: Click objects/roads to edit · RMB drag to orbit';
    } else if (pointerLocked) {
      this.pointerHintEl.textContent = 'Pointer-locked — press Esc to release cursor';
    } else {
      this.pointerHintEl.textContent = 'Right-drag or click viewport to orbit';
    }
  }

  updatePrompt(prompt: ActivePrompt | null, suppress: boolean): void {
    if (!prompt || !prompt.visible || this.skillsOpen || suppress) {
      this.promptEl.classList.add('hidden');
      return;
    }
    this.promptEl.classList.remove('hidden');
    this.promptLabelEl.textContent = prompt.interactable.label;
    this.promptEl.style.left = `${prompt.screenX}px`;
    this.promptEl.style.top = `${prompt.screenY}px`;
  }

  addLog(message: string, tone: LogTone = 'info'): void {
    this.chatLog.addLog(message, tone);
  }

  updateSpeechBubble(
    dt: number,
    playerPos: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
    w: number,
    h: number,
  ): void {
    this.chatLog.updateSpeechBubble(dt, playerPos, camera, w, h);
  }
}
