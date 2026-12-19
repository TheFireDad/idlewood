import * as THREE from 'three';
import { keybindManager } from '../systems/keybindManager.ts';

export type LogTone = 'info' | 'action' | 'zone' | 'rest';

export interface ChatLogCallbacks {
  onChatFocusChange: (focused: boolean) => void;
}

export class ChatLogPanel {
  private readonly root: HTMLElement;
  private readonly chatTabBtn: HTMLElement;
  private readonly logTabBtn: HTMLElement;
  private readonly chatBadge: HTMLElement;
  private readonly logBadge: HTMLElement;
  private readonly chatPane: HTMLElement;
  private readonly logPane: HTMLElement;
  private readonly chatList: HTMLElement;
  private readonly logList: HTMLElement;
  private readonly chatInput: HTMLInputElement;

  private readonly speechBubble: HTMLElement;
  private readonly speechTextEl: HTMLElement;
  private speechRemaining = 0;
  private readonly speechDuration = 4.6;

  private activeTab: 'chat' | 'log' = 'chat';
  private inputFocused = false;
  private readonly callbacks: ChatLogCallbacks;
  private readonly tmpVec = new THREE.Vector3();

  constructor(parent: HTMLElement, callbacks: ChatLogCallbacks) {
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'hud-chat-box';
    this.root.innerHTML = `
      <div class="chat-tabs" role="tablist">
        <button type="button" class="chat-tab active" data-tab="chat" role="tab" aria-selected="true">
          Chat <span class="tab-dot hidden" data-el="chat-dot"></span>
        </button>
        <button type="button" class="chat-tab" data-tab="log" role="tab" aria-selected="false">
          Log <span class="tab-dot hidden" data-el="log-dot"></span>
        </button>
      </div>
      <div class="chat-pane" data-el="chat-pane">
        <div class="chat-messages" data-el="chat-list" aria-live="polite"></div>
        <div class="chat-input-row">
          <input
            type="text"
            class="chat-input"
            data-el="chat-input"
            maxlength="140"
            autocomplete="off"
            placeholder="Press Enter to chat…"
          />
        </div>
      </div>
      <div class="log-pane hidden" data-el="log-pane">
        <div class="event-log-list" data-el="log-list" aria-live="polite"></div>
      </div>
    `;
    parent.appendChild(this.root);

    this.speechBubble = document.createElement('div');
    this.speechBubble.className = 'speech-bubble hidden';
    this.speechBubble.innerHTML = `<span class="speech-bubble-text" data-el="speech-text"></span>`;
    parent.appendChild(this.speechBubble);
    this.speechTextEl = this.speechBubble.querySelector<HTMLElement>('[data-el="speech-text"]')!;

    this.chatTabBtn = this.root.querySelector<HTMLElement>('[data-tab="chat"]')!;
    this.logTabBtn = this.root.querySelector<HTMLElement>('[data-tab="log"]')!;
    this.chatBadge = this.root.querySelector<HTMLElement>('[data-el="chat-dot"]')!;
    this.logBadge = this.root.querySelector<HTMLElement>('[data-el="log-dot"]')!;
    this.chatPane = this.root.querySelector<HTMLElement>('[data-el="chat-pane"]')!;
    this.logPane = this.root.querySelector<HTMLElement>('[data-el="log-pane"]')!;
    this.chatList = this.root.querySelector<HTMLElement>('[data-el="chat-list"]')!;
    this.logList = this.root.querySelector<HTMLElement>('[data-el="log-list"]')!;
    this.chatInput = this.root.querySelector<HTMLInputElement>('[data-el="chat-input"]')!;

    this.root.addEventListener('mousedown', (e) => e.stopPropagation());

    this.chatTabBtn.addEventListener('click', () => this.setTab('chat'));
    this.logTabBtn.addEventListener('click', () => this.setTab('log'));

    this.chatInput.addEventListener('focus', () => {
      if (!this.inputFocused) {
        this.inputFocused = true;
        if (document.pointerLockElement) document.exitPointerLock?.();
        this.callbacks.onChatFocusChange(true);
      }
    });

    this.chatInput.addEventListener('blur', () => {
      if (this.inputFocused) {
        this.inputFocused = false;
        this.callbacks.onChatFocusChange(false);
      }
    });

    this.chatInput.addEventListener('keydown', (e) => {
      // Prevent game hotkeys/movement while typing
      e.stopPropagation();

      if (e.code === 'Enter') {
        e.preventDefault();
        const text = this.chatInput.value.trim();
        this.chatInput.value = '';
        if (text.length > 0) {
          this.addChatMessage('You', text, 'player');
          this.showSpeechBubble(text);
        }
        this.chatInput.blur();
      } else if (e.code === 'Escape') {
        e.preventDefault();
        this.chatInput.value = '';
        this.chatInput.blur();
      }
    });

    const syncPlaceholder = () => {
      this.chatInput.placeholder = `Press [${keybindManager.getLabel('chatFocus')}] to say something…`;
    };
    keybindManager.subscribe(syncPlaceholder);
    syncPlaceholder();

    this.addChatMessage('Idlewood', 'Warm winds drift across the crossroads. Say hello!', 'world');
  }

  isInputFocused(): boolean {
    return this.inputFocused;
  }

  focusInput(): void {
    this.setTab('chat');
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.chatInput.focus();
  }

  blurInput(): void {
    this.chatInput.blur();
  }

  setTab(tab: 'chat' | 'log'): void {
    this.activeTab = tab;
    const isChat = tab === 'chat';
    this.chatTabBtn.classList.toggle('active', isChat);
    this.logTabBtn.classList.toggle('active', !isChat);
    this.chatTabBtn.setAttribute('aria-selected', String(isChat));
    this.logTabBtn.setAttribute('aria-selected', String(!isChat));
    this.chatPane.classList.toggle('hidden', !isChat);
    this.logPane.classList.toggle('hidden', isChat);

    if (isChat) {
      this.chatBadge.classList.add('hidden');
      this.chatList.scrollTop = this.chatList.scrollHeight;
    } else {
      this.logBadge.classList.add('hidden');
      this.logList.scrollTop = this.logList.scrollHeight;
    }
  }

  addChatMessage(sender: string, text: string, kind: 'player' | 'world' = 'world'): void {
    const entry = document.createElement('div');
    entry.className = `chat-entry kind-${kind}`;
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');

    const timeSpan = document.createElement('span');
    timeSpan.className = 'log-time';
    timeSpan.textContent = `[${hh}:${mm}] `;

    const senderSpan = document.createElement('span');
    senderSpan.className = 'chat-sender';
    senderSpan.textContent = `${sender}: `;

    const bodySpan = document.createElement('span');
    bodySpan.className = 'chat-text';
    bodySpan.textContent = text;

    entry.append(timeSpan, senderSpan, bodySpan);
    this.chatList.appendChild(entry);
    while (this.chatList.children.length > 30) {
      this.chatList.removeChild(this.chatList.firstChild!);
    }
    this.chatList.scrollTop = this.chatList.scrollHeight;

    if (this.activeTab !== 'chat') {
      this.chatBadge.classList.remove('hidden');
    }
  }

  addLog(message: string, tone: LogTone = 'info'): void {
    const entry = document.createElement('div');
    entry.className = `event-log-entry tone-${tone}`;
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');

    const timeSpan = document.createElement('span');
    timeSpan.className = 'log-time';
    timeSpan.textContent = `[${hh}:${mm}] `;

    const msgSpan = document.createElement('span');
    msgSpan.className = 'log-msg';
    msgSpan.textContent = message;

    entry.append(timeSpan, msgSpan);
    this.logList.appendChild(entry);
    while (this.logList.children.length > 30) {
      this.logList.removeChild(this.logList.firstChild!);
    }
    this.logList.scrollTop = this.logList.scrollHeight;

    if (this.activeTab !== 'log') {
      this.logBadge.classList.remove('hidden');
    }
  }

  private showSpeechBubble(text: string): void {
    this.speechTextEl.textContent = text;
    this.speechRemaining = this.speechDuration;
    this.speechBubble.classList.remove('hidden');
    this.speechBubble.style.opacity = '1';
  }

  updateSpeechBubble(
    dt: number,
    playerPos: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
    viewportWidth: number,
    viewportHeight: number,
  ): void {
    if (this.speechRemaining <= 0) return;

    this.speechRemaining = Math.max(0, this.speechRemaining - dt);
    if (this.speechRemaining <= 0) {
      this.speechBubble.classList.add('hidden');
      return;
    }

    this.tmpVec.set(playerPos.x, playerPos.y + 2.35, playerPos.z);
    this.tmpVec.project(camera);

    if (this.tmpVec.z >= 1) {
      this.speechBubble.classList.add('hidden');
      return;
    }

    this.speechBubble.classList.remove('hidden');
    const sx = THREE.MathUtils.clamp((this.tmpVec.x * 0.5 + 0.5) * viewportWidth, 90, viewportWidth - 90);
    const sy = THREE.MathUtils.clamp((-this.tmpVec.y * 0.5 + 0.5) * viewportHeight, 56, viewportHeight - 80);

    this.speechBubble.style.left = `${sx}px`;
    this.speechBubble.style.top = `${sy}px`;
    const fade = this.speechRemaining < 0.65 ? this.speechRemaining / 0.65 : 1;
    this.speechBubble.style.opacity = String(fade);
  }
}
