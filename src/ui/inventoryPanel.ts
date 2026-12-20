import {
  BACKPACK_SIZE,
  CHEST_SIZE,
  EQUIP_SLOTS,
  ITEM_CATALOG,
  formatItemCombatStats,
  type ContainerId,
  type InventorySystem,
  type SlotAddress,
} from '../systems/inventorySystem.ts';

export interface InventoryPanelCallbacks {
  onLog: (msg: string, tone?: 'info' | 'action') => void;
  onVisibilityChange: (open: boolean, chestOpen: boolean) => void;
}

interface DragState {
  from: SlotAddress;
  itemId: string;
  count: number;
  startX: number;
  startY: number;
  active: boolean;
}

export class InventoryPanel {
  private readonly inventory: InventorySystem;
  private readonly callbacks: InventoryPanelCallbacks;

  private readonly wrapper: HTMLElement;
  private readonly equipGrid: HTMLElement;
  private readonly backpackGrid: HTMLElement;
  private readonly chestSection: HTMLElement;
  private readonly chestGrid: HTMLElement;
  private readonly tooltip: HTMLElement;
  private readonly dragGhost: HTMLElement;

  private open = false;
  private chestMode = false;
  private drag: DragState | null = null;

  constructor(
    parent: HTMLElement,
    inventory: InventorySystem,
    callbacks: InventoryPanelCallbacks,
  ) {
    this.inventory = inventory;
    this.callbacks = callbacks;

    this.wrapper = document.createElement('div');
    this.wrapper.className = 'inventory-overlay hidden';
    this.wrapper.innerHTML = `
      <div class="inventory-layout">
        <!-- Player Inventory & Equipment -->
        <div class="inventory-panel" role="dialog" aria-label="Inventory">
          <div class="panel-header">
            <div>
              <h2>Adventurer Satchel</h2>
              <p class="panel-subtitle">Drag to rearrange or equip · Double-click gear to quick-equip</p>
            </div>
            <button type="button" class="panel-close" data-el="close" aria-label="Close Inventory">✕</button>
          </div>
          <div class="inventory-body">
            <div class="equip-column">
              <div class="section-label">Equipment</div>
              <div class="equip-grid" data-el="equip-grid"></div>
            </div>
            <div class="backpack-column">
              <div class="section-label">Backpack (24 Slots)</div>
              <div class="slot-grid backpack-grid" data-el="backpack-grid"></div>
            </div>
          </div>
        </div>

        <!-- Inn Storage Chest (visible when opened at inn_room_01 chest) -->
        <div class="chest-panel hidden" data-el="chest-section" role="dialog" aria-label="Inn Storage Chest">
          <div class="panel-header">
            <div>
              <h2>Inn Storage Chest</h2>
              <p class="panel-subtitle">Drag items between chest &amp; satchel</p>
            </div>
          </div>
          <div class="section-label">Storage (16 Slots)</div>
          <div class="slot-grid chest-grid" data-el="chest-grid"></div>
        </div>
      </div>
    `;
    parent.appendChild(this.wrapper);

    this.tooltip = document.createElement('div');
    this.tooltip.className = 'item-tooltip hidden';
    parent.appendChild(this.tooltip);

    this.dragGhost = document.createElement('div');
    this.dragGhost.className = 'drag-ghost hidden';
    parent.appendChild(this.dragGhost);

    this.equipGrid = this.wrapper.querySelector<HTMLElement>('[data-el="equip-grid"]')!;
    this.backpackGrid = this.wrapper.querySelector<HTMLElement>('[data-el="backpack-grid"]')!;
    this.chestSection = this.wrapper.querySelector<HTMLElement>('[data-el="chest-section"]')!;
    this.chestGrid = this.wrapper.querySelector<HTMLElement>('[data-el="chest-grid"]')!;

    this.wrapper.addEventListener('mousedown', (e) => e.stopPropagation());
    this.wrapper.querySelector('[data-el="close"]')?.addEventListener('click', () => this.close());

    this.inventory.subscribe(() => this.render());
    this.bindGlobalPointerEvents();
    this.render();
  }

  isOpen(): boolean {
    return this.open;
  }

  isChestOpen(): boolean {
    return this.open && this.chestMode;
  }

  toggle(): void {
    if (this.open) {
      this.close();
    } else {
      this.openPanel(false);
    }
  }

  openPanel(withChest: boolean): void {
    this.open = true;
    this.chestMode = withChest;
    this.wrapper.classList.remove('hidden');
    this.chestSection.classList.toggle('hidden', !withChest);
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.render();
    this.callbacks.onVisibilityChange(true, withChest);
  }

  close(): void {
    if (!this.open) return;
    const wasChest = this.chestMode;
    this.open = false;
    this.chestMode = false;
    this.cancelDrag();
    this.hideTooltip();
    this.wrapper.classList.add('hidden');
    this.chestSection.classList.add('hidden');
    this.callbacks.onVisibilityChange(false, wasChest ? false : false);
  }

  private render(): void {
    this.renderContainer(this.equipGrid, 'equipment', EQUIP_SLOTS.length);
    this.renderContainer(this.backpackGrid, 'backpack', BACKPACK_SIZE);
    this.renderContainer(this.chestGrid, 'chest', CHEST_SIZE);
  }

  private renderContainer(el: HTMLElement, container: ContainerId, size: number): void {
    el.innerHTML = '';
    for (let i = 0; i < size; i++) {
      const addr: SlotAddress = { container, index: i };
      const stack = this.inventory.getSlot(addr);
      const slotEl = document.createElement('div');
      slotEl.className = container === 'equipment' ? 'inv-slot equip-slot' : 'inv-slot';
      slotEl.dataset.container = container;
      slotEl.dataset.index = String(i);

      if (container === 'equipment') {
        const meta = EQUIP_SLOTS[i];
        const tag = document.createElement('span');
        tag.className = 'equip-slot-label';
        tag.textContent = meta.label;
        slotEl.appendChild(tag);

        if (!stack) {
          const ph = document.createElement('span');
          ph.className = 'equip-placeholder';
          ph.textContent = meta.placeholder;
          slotEl.appendChild(ph);
        }
      }

      if (stack) {
        const def = ITEM_CATALOG[stack.itemId];
        if (def) {
          slotEl.classList.add('has-item');
          slotEl.style.setProperty('--item-accent', def.accent);

          const icon = document.createElement('span');
          icon.className = 'slot-icon';
          icon.textContent = def.icon;
          slotEl.appendChild(icon);

          if (stack.count > 1) {
            const countBadge = document.createElement('span');
            countBadge.className = 'slot-count';
            countBadge.textContent = String(stack.count);
            slotEl.appendChild(countBadge);
          }

          // Pointer down begins drag
          slotEl.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            this.drag = {
              from: addr,
              itemId: stack.itemId,
              count: stack.count,
              startX: e.clientX,
              startY: e.clientY,
              active: false,
            };
          });

          // Double-click quick-equip/unequip
          slotEl.addEventListener('dblclick', () => {
            const res = this.inventory.quickEquip(addr);
            if (res.moved) {
              this.hideTooltip();
              const statBadges = formatItemCombatStats(def.id);
              const statSuffix = statBadges.length > 0 ? ` (${statBadges.join(' · ')})` : '';
              this.callbacks.onLog(
                addr.container === 'equipment'
                  ? `Unequipped ${def.name}.`
                  : `Equipped ${def.name}${statSuffix}.`,
                'action',
              );
            } else if (res.message) {
              this.callbacks.onLog(res.message, 'info');
            }
          });

          slotEl.addEventListener('pointerenter', (e) => {
            if (!this.drag?.active) {
              this.showTooltip(def.id, stack.count, e.clientX, e.clientY);
            }
          });
          slotEl.addEventListener('pointermove', (e) => {
            if (!this.drag?.active) {
              this.positionTooltip(e.clientX, e.clientY);
            }
          });
          slotEl.addEventListener('pointerleave', () => {
            this.hideTooltip();
          });
        }
      }

      el.appendChild(slotEl);
    }
  }

  private bindGlobalPointerEvents(): void {
    window.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      if (!this.drag.active) {
        const dist = Math.hypot(e.clientX - this.drag.startX, e.clientY - this.drag.startY);
        if (dist < 5) return;
        this.drag.active = true;
        this.hideTooltip();
        this.beginVisualDrag(this.drag);
      }
      this.dragGhost.style.left = `${e.clientX}px`;
      this.dragGhost.style.top = `${e.clientY}px`;
      this.highlightDropTarget(e.clientX, e.clientY);
    });

    window.addEventListener('pointerup', (e) => {
      if (!this.drag) return;
      const d = this.drag;
      if (d.active) {
        const target = this.findSlotAtPoint(e.clientX, e.clientY);
        if (target) {
          const res = this.inventory.moveOrSwap(d.from, target);
          if (res.message) {
            this.callbacks.onLog(res.message, 'info');
          } else if (res.moved && (d.from.container !== target.container)) {
            const def = ITEM_CATALOG[d.itemId];
            if (def) {
              if (target.container === 'equipment') {
                const statBadges = formatItemCombatStats(def.id);
                const statSuffix = statBadges.length > 0 ? ` (${statBadges.join(' · ')})` : '';
                this.callbacks.onLog(`Equipped ${def.name}${statSuffix}.`, 'action');
              } else if (target.container === 'chest') {
                this.callbacks.onLog(`Stored ${def.name} in Inn Storage Chest.`, 'action');
              } else if (d.from.container === 'chest') {
                this.callbacks.onLog(`Took ${def.name} from Inn Storage Chest.`, 'action');
              } else if (d.from.container === 'equipment') {
                this.callbacks.onLog(`Unequipped ${def.name}.`, 'action');
              }
            }
          }
        }
      }
      this.cancelDrag();
    });
  }

  private beginVisualDrag(d: DragState): void {
    const def = ITEM_CATALOG[d.itemId];
    if (!def) return;
    this.dragGhost.innerHTML = `<span class="slot-icon">${def.icon}</span>${
      d.count > 1 ? `<span class="slot-count">${d.count}</span>` : ''
    }`;
    this.dragGhost.classList.remove('hidden');

    // Dim source slot and highlight compatible equipment slots
    const slots = this.wrapper.querySelectorAll<HTMLElement>('.inv-slot');
    slots.forEach((slot) => {
      const c = slot.dataset.container as ContainerId;
      const idx = Number(slot.dataset.index);
      if (c === d.from.container && idx === d.from.index) {
        slot.classList.add('drag-source');
      }
      if (c === 'equipment' && this.inventory.canPlaceInSlot(d.itemId, { container: c, index: idx })) {
        slot.classList.add('equip-compatible');
      }
    });
  }

  private highlightDropTarget(x: number, y: number): void {
    this.wrapper.querySelectorAll('.drop-hover').forEach((el) => el.classList.remove('drop-hover'));
    const els = document.elementsFromPoint(x, y);
    for (const el of els) {
      if (el instanceof HTMLElement && el.classList.contains('inv-slot')) {
        el.classList.add('drop-hover');
        break;
      }
    }
  }

  private findSlotAtPoint(x: number, y: number): SlotAddress | null {
    const els = document.elementsFromPoint(x, y);
    for (const el of els) {
      if (el instanceof HTMLElement && el.classList.contains('inv-slot')) {
        const container = el.dataset.container as ContainerId | undefined;
        const index = Number(el.dataset.index);
        if (container && !Number.isNaN(index)) {
          return { container, index };
        }
      }
    }
    return null;
  }

  private cancelDrag(): void {
    this.drag = null;
    this.dragGhost.classList.add('hidden');
    this.wrapper
      .querySelectorAll('.drag-source, .equip-compatible, .drop-hover')
      .forEach((el) => el.classList.remove('drag-source', 'equip-compatible', 'drop-hover'));
  }

  private showTooltip(itemId: string, count: number, x: number, y: number): void {
    const def = ITEM_CATALOG[itemId];
    if (!def) return;
    const slotTag = def.slotHint
      ? `Equippable: ${def.slotHint}`
      : def.category.charAt(0).toUpperCase() + def.category.slice(1);
    const statBadges = formatItemCombatStats(itemId);
    const statsHtml =
      statBadges.length > 0
        ? `<div class="tooltip-stats">${statBadges.map((s) => `<span class="tooltip-stat-pill">${s}</span>`).join('')}</div>`
        : '';

    this.tooltip.innerHTML = `
      <div class="tooltip-title">
        <span>${def.icon} ${def.name}</span>
        <span class="tooltip-stack">${count} / ${def.maxStack}</span>
      </div>
      <div class="tooltip-meta">${slotTag}</div>
      ${statsHtml}
      <div class="tooltip-desc">${def.description}</div>
    `;
    this.tooltip.classList.remove('hidden');
    this.positionTooltip(x, y);
  }

  private positionTooltip(x: number, y: number): void {
    const pad = 16;
    const rect = this.tooltip.getBoundingClientRect();
    let left = x + pad;
    let top = y + pad;
    if (left + rect.width > window.innerWidth - 12) {
      left = Math.max(12, x - rect.width - pad);
    }
    if (top + rect.height > window.innerHeight - 12) {
      top = Math.max(12, y - rect.height - pad);
    }
    this.tooltip.style.left = `${left}px`;
    this.tooltip.style.top = `${top}px`;
  }

  private hideTooltip(): void {
    this.tooltip.classList.add('hidden');
  }
}
