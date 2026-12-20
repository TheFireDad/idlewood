import * as THREE from 'three';
import type { PlayerVitals } from '../player/playerController.ts';
import type { ActivePrompt } from '../systems/interactionSystem.ts';
import type { FloatingCombatText } from '../systems/types.ts';
import type { QuestTrackerView } from '../systems/questSystem.ts';
import type { SavedSkillState } from '../systems/saveSystem.ts';
import { keybindManager } from '../systems/keybindManager.ts';
import { ChatLogPanel, type LogTone } from './chatLogPanel.ts';

export type { LogTone };

export interface SkillEntry {
  name: string;
  level: number;
  xp: number;
  icon: string;
}

const INITIAL_SKILLS: SkillEntry[] = [
  { name: 'Mining', level: 1, xp: 0, icon: '⛏' },
  { name: 'Woodworking', level: 1, xp: 0, icon: '🪓' },
  { name: 'Fishing', level: 1, xp: 0, icon: '🎣' },
  { name: 'Farming', level: 1, xp: 0, icon: '🌾' },
  { name: 'Blacksmithing', level: 1, xp: 0, icon: '🔨' },
  { name: 'Leatherworking', level: 1, xp: 0, icon: '🛡' },
  { name: 'Tailoring', level: 1, xp: 0, icon: '🧵' },
  { name: 'Cooking', level: 1, xp: 0, icon: '🍲' },
  { name: 'Apothecary', level: 1, xp: 0, icon: '⚗' },
  { name: 'Combat', level: 1, xp: 0, icon: '⚔' },
  { name: 'Archery', level: 1, xp: 0, icon: '🏹' },
  { name: 'Magic', level: 1, xp: 0, icon: '✨' },
];

function xpRequiredForLevel(level: number): number {
  return 50 + (level - 1) * 45;
}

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
  private readonly charNameEl: HTMLElement;
  private readonly coinsEl: HTMLElement;
  private readonly questTrackerEl: HTMLElement;
  private readonly questTitleEl: HTMLElement;
  private readonly questStepEl: HTMLElement;
  private readonly questObjEl: HTMLElement;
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
  private readonly floatingLayer: HTMLElement;
  private readonly floatingTexts: Array<{
    el: HTMLElement;
    worldPos: THREE.Vector3;
    age: number;
    duration: number;
    driftX: number;
  }> = [];
  private readonly tmpFloatVec = new THREE.Vector3();

  constructor(container: HTMLElement, callbacks: HudCallbacks) {
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'hud-root';
    this.root.innerHTML = `
      <!-- Top-Left: Character Banner, Vitals & Active Quest Tracker -->
      <div class="hud-top-left">
        <div class="hud-vitals-panel">
          <div class="hud-char-bar">
            <span class="hud-char-name" data-el="char-name">Adventurer</span>
            <span class="hud-coins" data-el="coins">🪙 0g</span>
          </div>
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

        <div class="quest-tracker" data-el="quest-tracker">
          <div class="quest-tracker-header">
            <span class="quest-tracker-title" data-el="quest-title">Welcome to Idlewood</span>
            <span class="quest-tracker-step" data-el="quest-step">Step 1 / 4</span>
          </div>
          <div class="quest-tracker-obj" data-el="quest-obj"></div>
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
    this.charNameEl = this.q('[data-el="char-name"]');
    this.coinsEl = this.q('[data-el="coins"]');
    this.questTrackerEl = this.q('[data-el="quest-tracker"]');
    this.questTitleEl = this.q('[data-el="quest-title"]');
    this.questStepEl = this.q('[data-el="quest-step"]');
    this.questObjEl = this.q('[data-el="quest-obj"]');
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

    this.floatingLayer = document.createElement('div');
    this.floatingLayer.className = 'floating-combat-layer';
    this.root.appendChild(this.floatingLayer);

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
    const block = keybindManager.getLabel('block');
    const chat = keybindManager.getLabel('chatFocus');

    this.q('[data-key="inventory"]').textContent = invK;
    this.q('[data-key="skills"]').textContent = skillsK;
    this.q('[data-key="devMode"]').textContent = devK;
    this.promptKeyEl.textContent = intK;

    this.controlsLine1.innerHTML = `<kbd>${fwd}${left}${back}${right}</kbd> Move · <kbd>${sprint}</kbd> Sprint · <kbd>${jump}</kbd> Jump`;
    this.controlsLine2.innerHTML = `<kbd>LMB</kbd> Attack · <kbd>RMB</kbd>/<kbd>${block}</kbd> Block · <kbd>${intK}</kbd> Use · <kbd>${chat}</kbd> Chat`;
  }

  private renderSkills(): void {
    const grid = this.q('[data-el="skills-grid"]');
    grid.innerHTML = '';
    for (const sk of this.skills) {
      const nextXp = xpRequiredForLevel(sk.level);
      const pct = Math.min(100, Math.round((sk.xp / nextXp) * 100));
      const card = document.createElement('div');
      card.className = 'skill-card';
      card.title = `${sk.name}: ${sk.xp} / ${nextXp} XP`;
      card.innerHTML = `
        <div class="skill-card-top">
          <span class="skill-icon">${sk.icon}</span>
          <span class="skill-name">${sk.name}</span>
          <span class="skill-level">Lv ${sk.level}</span>
        </div>
        <div class="skill-xp-track"><div class="skill-xp-fill" style="width: ${pct}%"></div></div>
      `;
      grid.appendChild(card);
    }
  }

  setHudVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
  }

  setCharacterInfo(name: string, coins: number): void {
    this.charNameEl.textContent = name;
    this.coinsEl.textContent = `🪙 ${coins}g`;
  }

  updateQuestTracker(view: QuestTrackerView): void {
    this.questTitleEl.textContent = view.title;
    this.questStepEl.textContent = view.stepText;
    this.questObjEl.textContent = view.objective;
    this.questTrackerEl.classList.toggle('is-complete', view.completed);
  }

  awardSkillXp(skillName: string, amount: number): { leveledUp: boolean; newLevel: number } {
    const sk = this.skills.find((s) => s.name.toLowerCase() === skillName.toLowerCase());
    if (!sk || amount <= 0) return { leveledUp: false, newLevel: 1 };

    sk.xp += Math.floor(amount);
    let leveledUp = false;
    while (sk.xp >= xpRequiredForLevel(sk.level)) {
      sk.xp -= xpRequiredForLevel(sk.level);
      sk.level += 1;
      leveledUp = true;
    }
    this.renderSkills();
    return { leveledUp, newLevel: sk.level };
  }

  exportSkillsState(): Record<string, SavedSkillState> {
    const out: Record<string, SavedSkillState> = {};
    for (const sk of this.skills) {
      out[sk.name] = { level: sk.level, xp: sk.xp };
    }
    return out;
  }

  loadSkillsState(saved: Record<string, SavedSkillState>): void {
    for (const sk of this.skills) {
      const s = saved[sk.name];
      if (s && typeof s.level === 'number' && typeof s.xp === 'number') {
        sk.level = Math.max(1, Math.floor(s.level));
        sk.xp = Math.max(0, Math.floor(s.xp));
      } else {
        sk.level = 1;
        sk.xp = 0;
      }
    }
    this.renderSkills();
  }

  resetSkills(): void {
    for (const sk of this.skills) {
      sk.level = 1;
      sk.xp = 0;
    }
    this.renderSkills();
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
    this.updateFloatingCombatTexts(dt, camera, w, h);
  }

  spawnFloatingCombatText(evt: FloatingCombatText): void {
    const el = document.createElement('div');
    el.className = `floating-combat-text tone-${evt.tone}`;
    el.textContent = evt.text;
    this.floatingLayer.appendChild(el);
    this.floatingTexts.push({
      el,
      worldPos: evt.worldPos.clone(),
      age: 0,
      duration: evt.tone === 'parry' || evt.tone === 'crit' ? 1.15 : 0.9,
      driftX: (Math.random() - 0.5) * 28,
    });
  }

  private updateFloatingCombatTexts(
    dt: number,
    camera: THREE.PerspectiveCamera,
    viewportWidth: number,
    viewportHeight: number,
  ): void {
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const item = this.floatingTexts[i];
      item.age += dt;
      if (item.age >= item.duration) {
        item.el.remove();
        this.floatingTexts.splice(i, 1);
        continue;
      }

      const t = item.age / item.duration;
      this.tmpFloatVec.copy(item.worldPos);
      this.tmpFloatVec.y += t * 0.85;
      this.tmpFloatVec.project(camera);

      if (this.tmpFloatVec.z >= 1) {
        item.el.style.opacity = '0';
        continue;
      }

      const sx = (this.tmpFloatVec.x * 0.5 + 0.5) * viewportWidth + item.driftX * t;
      const sy = (-this.tmpFloatVec.y * 0.5 + 0.5) * viewportHeight - t * 22;
      item.el.style.left = `${sx}px`;
      item.el.style.top = `${sy}px`;
      item.el.style.opacity = String(t > 0.65 ? Math.max(0, 1 - (t - 0.65) / 0.35) : 1);
    }
  }
}
