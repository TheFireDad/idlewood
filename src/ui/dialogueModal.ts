export interface DialogueChoice {
  label: string;
  nextNodeId?: string;
  onSelect?: () => void;
}

export interface DialogueNode {
  id: string;
  speaker: string;
  icon?: string;
  text: string;
  choices: DialogueChoice[];
}

export interface DialogueCallbacks {
  onVisibilityChange: (open: boolean) => void;
  onLog: (msg: string, tone?: 'info' | 'action' | 'zone' | 'rest') => void;
}

/**
 * Classic OSRS-style branching NPC dialogue overlay with clickable choices
 * and keyboard shortcuts (1-3 to pick an option, Space/Enter for single-choice continue, Esc to close).
 */
export class DialogueModal {
  private readonly root: HTMLElement;
  private readonly speakerEl: HTMLElement;
  private readonly iconEl: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly choicesEl: HTMLElement;
  private readonly callbacks: DialogueCallbacks;

  private open = false;
  private nodes = new Map<string, DialogueNode>();
  private activeNode: DialogueNode | null = null;
  private readonly onKeyDown: (e: KeyboardEvent) => void;

  constructor(parent: HTMLElement, callbacks: DialogueCallbacks) {
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'dialogue-overlay hidden';
    this.root.innerHTML = `
      <div class="dialogue-box" role="dialog" aria-label="NPC Dialogue">
        <div class="dialogue-header">
          <div class="dialogue-speaker-badge">
            <span class="dialogue-icon" data-el="icon">🍺</span>
            <span class="dialogue-speaker" data-el="speaker">Innkeeper</span>
          </div>
          <button type="button" class="panel-close" data-el="close" aria-label="Close Dialogue">✕</button>
        </div>
        <div class="dialogue-body" data-el="body"></div>
        <div class="dialogue-choices" data-el="choices"></div>
      </div>
    `;
    parent.appendChild(this.root);

    this.iconEl = this.root.querySelector<HTMLElement>('[data-el="icon"]')!;
    this.speakerEl = this.root.querySelector<HTMLElement>('[data-el="speaker"]')!;
    this.bodyEl = this.root.querySelector<HTMLElement>('[data-el="body"]')!;
    this.choicesEl = this.root.querySelector<HTMLElement>('[data-el="choices"]')!;

    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
    this.root.querySelector('[data-el="close"]')?.addEventListener('click', () => this.close());

    this.onKeyDown = (e: KeyboardEvent) => {
      if (!this.open || !this.activeNode || e.repeat) return;

      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.close();
        return;
      }

      const choices = this.activeNode.choices;
      if ((e.code === 'Space' || e.code === 'Enter') && choices.length === 1) {
        e.preventDefault();
        e.stopPropagation();
        this.choose(choices[0]);
        return;
      }

      if (e.code === 'Digit1' && choices[0]) {
        e.preventDefault();
        e.stopPropagation();
        this.choose(choices[0]);
      } else if (e.code === 'Digit2' && choices[1]) {
        e.preventDefault();
        e.stopPropagation();
        this.choose(choices[1]);
      } else if (e.code === 'Digit3' && choices[2]) {
        e.preventDefault();
        e.stopPropagation();
        this.choose(choices[2]);
      }
    };

    window.addEventListener('keydown', this.onKeyDown, true);
  }

  isOpen(): boolean {
    return this.open;
  }

  startTree(nodes: DialogueNode[], startNodeId: string): void {
    this.nodes.clear();
    for (const n of nodes) {
      this.nodes.set(n.id, n);
    }
    const start = this.nodes.get(startNodeId);
    if (!start) return;

    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    this.open = true;
    this.root.classList.remove('hidden');
    this.callbacks.onVisibilityChange(true);
    this.showNode(start);
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.activeNode = null;
    this.root.classList.add('hidden');
    this.callbacks.onVisibilityChange(false);
  }

  private showNode(node: DialogueNode): void {
    this.activeNode = node;
    this.iconEl.textContent = node.icon ?? '💬';
    this.speakerEl.textContent = node.speaker;
    this.bodyEl.textContent = node.text;
    this.callbacks.onLog(`${node.speaker}: "${node.text}"`, 'info');

    this.choicesEl.innerHTML = '';
    node.choices.forEach((choice, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dialogue-choice-btn';
      btn.innerHTML = `<span class="dialogue-choice-num">${idx + 1}.</span><span>${choice.label}</span>`;
      btn.addEventListener('click', () => this.choose(choice));
      this.choicesEl.appendChild(btn);
    });
  }

  private choose(choice: DialogueChoice): void {
    choice.onSelect?.();
    if (choice.nextNodeId) {
      const next = this.nodes.get(choice.nextNodeId);
      if (next) {
        this.showNode(next);
        return;
      }
    }
    this.close();
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.root.remove();
  }
}
