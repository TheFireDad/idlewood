export type EquipSlotId =
  | 'head'
  | 'chest'
  | 'hands'
  | 'legs'
  | 'feet'
  | 'left_hand'
  | 'right_hand'
  | 'belt'
  | 'neck'
  | 'ring_1'
  | 'ring_2';

export type ItemCategory =
  | 'armor'
  | 'weapon'
  | 'tool'
  | 'accessory'
  | 'consumable'
  | 'material';

export interface ItemDef {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: ItemCategory;
  allowedSlots?: EquipSlotId[];
  slotHint?: string;
  maxStack: number;
  accent: string;
}

export interface ItemStack {
  itemId: string;
  count: number;
}

export type ContainerId = 'backpack' | 'equipment' | 'chest';

export interface SlotAddress {
  container: ContainerId;
  index: number;
}

/**
 * Exact 11 equipment slots:
 * Head, Chest, Hands (armor), Legs, Feet, Left Hand (weapons/tools),
 * Right Hand (weapons/tools), Belt, Neck, Ring 1, Ring 2.
 */
export const EQUIP_SLOTS: readonly { id: EquipSlotId; label: string; placeholder: string }[] = [
  { id: 'head', label: 'Head', placeholder: '🪖' },
  { id: 'neck', label: 'Neck', placeholder: '📿' },
  { id: 'chest', label: 'Chest', placeholder: '🦺' },
  { id: 'hands', label: 'Hands', placeholder: '🧤' },
  { id: 'belt', label: 'Belt', placeholder: '🪢' },
  { id: 'legs', label: 'Legs', placeholder: '👖' },
  { id: 'feet', label: 'Feet', placeholder: '🥾' },
  { id: 'left_hand', label: 'Left Hand', placeholder: '🛡' },
  { id: 'right_hand', label: 'Right Hand', placeholder: '⚔' },
  { id: 'ring_1', label: 'Ring 1', placeholder: '💍' },
  { id: 'ring_2', label: 'Ring 2', placeholder: '💍' },
];

export const BACKPACK_SIZE = 24;
export const CHEST_SIZE = 16;

export const ITEM_CATALOG: Record<string, ItemDef> = {
  rusty_hatchet: {
    id: 'rusty_hatchet',
    name: 'Rusty Hatchet',
    description: 'A notched iron woodcutting hatchet. Equip in Left or Right Hand.',
    icon: '🪓',
    category: 'tool',
    allowedSlots: ['left_hand', 'right_hand'],
    slotHint: 'Left / Right Hand (Tool)',
    maxStack: 1,
    accent: '#c4834b',
  },
  wooden_pickaxe: {
    id: 'wooden_pickaxe',
    name: 'Wooden Pickaxe',
    description: 'Rough oak pickaxe suited for chipping copper and tin in the North Quarry.',
    icon: '⛏',
    category: 'tool',
    allowedSlots: ['left_hand', 'right_hand'],
    slotHint: 'Left / Right Hand (Tool)',
    maxStack: 1,
    accent: '#a88454',
  },
  worn_shortsword: {
    id: 'worn_shortsword',
    name: 'Worn Shortsword',
    description: 'A balanced traveler’s blade scarred from road skirmishes.',
    icon: '🗡',
    category: 'weapon',
    allowedSlots: ['left_hand', 'right_hand'],
    slotHint: 'Left / Right Hand (Weapon)',
    maxStack: 1,
    accent: '#9eb4c4',
  },
  oak_buckler: {
    id: 'oak_buckler',
    name: 'Oak Buckler',
    description: 'Iron-rimmed wooden shield crafted for parrying wild boars.',
    icon: '🛡',
    category: 'weapon',
    allowedSlots: ['left_hand', 'right_hand'],
    slotHint: 'Left / Right Hand (Shield)',
    maxStack: 1,
    accent: '#9c784c',
  },
  leather_jerkin: {
    id: 'leather_jerkin',
    name: 'Leather Jerkin',
    description: 'Supple tanned hide vest stitched at the Idlewood leatherworker.',
    icon: '🧥',
    category: 'armor',
    allowedSlots: ['chest'],
    slotHint: 'Chest (Armor)',
    maxStack: 1,
    accent: '#a66b3c',
  },
  leather_gloves: {
    id: 'leather_gloves',
    name: 'Leather Gloves',
    description: 'Reinforced work gloves that guard against splinters and bowstring bite.',
    icon: '🧤',
    category: 'armor',
    allowedSlots: ['hands'],
    slotHint: 'Hands (Armor)',
    maxStack: 1,
    accent: '#94623d',
  },
  travelers_boots: {
    id: 'travelers_boots',
    name: "Traveler's Boots",
    description: 'Sturdy cobbled boots worn smooth on the Idlewood crossroads.',
    icon: '🥾',
    category: 'armor',
    allowedSlots: ['feet'],
    slotHint: 'Feet (Armor)',
    maxStack: 1,
    accent: '#6e4e34',
  },
  travelers_hood: {
    id: 'travelers_hood',
    name: "Traveler's Hood",
    description: 'Weathered green wool hood that keeps meadow rain at bay.',
    icon: '🧢',
    category: 'armor',
    allowedSlots: ['head'],
    slotHint: 'Head (Armor)',
    maxStack: 1,
    accent: '#5d8a5a',
  },
  woven_trousers: {
    id: 'woven_trousers',
    name: 'Woven Trousers',
    description: 'Sturdy flax-spun trousers reinforced at the knees.',
    icon: '👖',
    category: 'armor',
    allowedSlots: ['legs'],
    slotHint: 'Legs (Armor)',
    maxStack: 1,
    accent: '#7d6e58',
  },
  utility_belt: {
    id: 'utility_belt',
    name: 'Leather Utility Belt',
    description: 'Wide buckled belt with loops for pouches and herb satchels.',
    icon: '🪢',
    category: 'accessory',
    allowedSlots: ['belt'],
    slotHint: 'Belt',
    maxStack: 1,
    accent: '#8c5d33',
  },
  amber_pendant: {
    id: 'amber_pendant',
    name: 'Amber Pendant',
    description: 'Warm pine-resin charm strung on waxed linen cord.',
    icon: '📿',
    category: 'accessory',
    allowedSlots: ['neck'],
    slotHint: 'Neck',
    maxStack: 1,
    accent: '#e39e36',
  },
  copper_ring: {
    id: 'copper_ring',
    name: 'Hammered Copper Ring',
    description: 'Simple band forged from North Quarry copper. Fits Ring 1 or Ring 2.',
    icon: '💍',
    category: 'accessory',
    allowedSlots: ['ring_1', 'ring_2'],
    slotHint: 'Ring 1 / Ring 2',
    maxStack: 1,
    accent: '#d47c42',
  },
  bread: {
    id: 'bread',
    name: 'Bread',
    description: 'Warm hearth-baked loaf from the Idlewood Inn. Restores vigor.',
    icon: '🍞',
    category: 'consumable',
    maxStack: 10,
    accent: '#d9a452',
  },
  cooked_trout: {
    id: 'cooked_trout',
    name: 'Cooked Trout',
    description: 'Crisp lake trout roasted over oak embers. Smells wonderful.',
    icon: '🐟',
    category: 'consumable',
    maxStack: 10,
    accent: '#6fa8c7',
  },
  linen_bandage: {
    id: 'linen_bandage',
    name: 'Linen Bandage',
    description: 'Clean herbal-scented cloth wrap prepared by the Apothecary.',
    icon: '🩹',
    category: 'consumable',
    maxStack: 12,
    accent: '#d9cfbc',
  },
  flax_bundle: {
    id: 'flax_bundle',
    name: 'Flax Bundle',
    description: 'Freshly harvested blue-blossomed flax for spinning linen thread.',
    icon: '🌾',
    category: 'material',
    maxStack: 20,
    accent: '#82b562',
  },
  copper_ore: {
    id: 'copper_ore',
    name: 'Copper Ore',
    description: 'Heavy raw ore chunk veined with warm bronze metal.',
    icon: '🪨',
    category: 'material',
    maxStack: 20,
    accent: '#cc703b',
  },
};

const STORAGE_KEY = 'idlewood_inventory_v2';

interface PersistedInventory {
  backpack: Array<ItemStack | null>;
  equipment: Array<ItemStack | null>;
  chest: Array<ItemStack | null>;
}

export interface MoveResult {
  moved: boolean;
  message?: string;
}

export class InventorySystem {
  backpack: Array<ItemStack | null>;
  equipment: Array<ItemStack | null>;
  chest: Array<ItemStack | null>;
  private readonly listeners = new Set<() => void>();

  constructor() {
    const loaded = this.load();
    this.backpack = loaded.backpack;
    this.equipment = loaded.equipment;
    this.chest = loaded.chest;
  }

  private createDefaultState(): PersistedInventory {
    const backpack: Array<ItemStack | null> = Array.from({ length: BACKPACK_SIZE }, () => null);
    const equipment: Array<ItemStack | null> = Array.from({ length: EQUIP_SLOTS.length }, () => null);
    const chest: Array<ItemStack | null> = Array.from({ length: CHEST_SIZE }, () => null);

    // Pre-populated starter test items
    backpack[0] = { itemId: 'rusty_hatchet', count: 1 };
    backpack[1] = { itemId: 'wooden_pickaxe', count: 1 };
    backpack[2] = { itemId: 'bread', count: 3 };
    backpack[3] = { itemId: 'cooked_trout', count: 2 };
    backpack[4] = { itemId: 'linen_bandage', count: 4 };
    backpack[5] = { itemId: 'worn_shortsword', count: 1 };
    backpack[6] = { itemId: 'leather_jerkin', count: 1 };
    backpack[7] = { itemId: 'leather_gloves', count: 1 };
    backpack[8] = { itemId: 'travelers_boots', count: 1 };
    backpack[9] = { itemId: 'copper_ring', count: 1 };
    backpack[10] = { itemId: 'flax_bundle', count: 5 };

    // Inn Storage Chest starter items
    chest[0] = { itemId: 'travelers_hood', count: 1 };
    chest[1] = { itemId: 'woven_trousers', count: 1 };
    chest[2] = { itemId: 'oak_buckler', count: 1 };
    chest[3] = { itemId: 'utility_belt', count: 1 };
    chest[4] = { itemId: 'amber_pendant', count: 1 };
    chest[5] = { itemId: 'copper_ore', count: 4 };

    return { backpack, equipment, chest };
  }

  private load(): PersistedInventory {
    const fallback = this.createDefaultState();
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<PersistedInventory>;
      const sanitize = (arr: unknown, len: number): Array<ItemStack | null> => {
        if (!Array.isArray(arr)) return Array.from({ length: len }, () => null);
        return Array.from({ length: len }, (_, i) => {
          const s = arr[i] as Partial<ItemStack> | null | undefined;
          if (!s || typeof s.itemId !== 'string' || !ITEM_CATALOG[s.itemId]) return null;
          const count = typeof s.count === 'number' && s.count > 0 ? Math.floor(s.count) : 1;
          return { itemId: s.itemId, count: Math.min(count, ITEM_CATALOG[s.itemId].maxStack) };
        });
      };
      return {
        backpack: sanitize(parsed.backpack, BACKPACK_SIZE),
        equipment: sanitize(parsed.equipment, EQUIP_SLOTS.length),
        chest: sanitize(parsed.chest, CHEST_SIZE),
      };
    } catch {
      return fallback;
    }
  }

  private save(): void {
    try {
      const payload: PersistedInventory = {
        backpack: this.backpack,
        equipment: this.equipment,
        chest: this.chest,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }

  private notify(): void {
    this.save();
    for (const cb of this.listeners) cb();
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  private getArray(container: ContainerId): Array<ItemStack | null> {
    if (container === 'backpack') return this.backpack;
    if (container === 'equipment') return this.equipment;
    return this.chest;
  }

  getSlot(addr: SlotAddress): ItemStack | null {
    const arr = this.getArray(addr.container);
    return arr[addr.index] ?? null;
  }

  canPlaceInSlot(itemId: string, target: SlotAddress): boolean {
    if (target.container !== 'equipment') return true;
    const def = ITEM_CATALOG[itemId];
    const slotMeta = EQUIP_SLOTS[target.index];
    if (!def || !slotMeta || !def.allowedSlots) return false;
    return def.allowedSlots.includes(slotMeta.id);
  }

  moveOrSwap(from: SlotAddress, to: SlotAddress): MoveResult {
    if (from.container === to.container && from.index === to.index) {
      return { moved: false };
    }

    const srcArr = this.getArray(from.container);
    const dstArr = this.getArray(to.container);
    const src = srcArr[from.index];
    const dst = dstArr[to.index];
    if (!src) return { moved: false };

    const srcDef = ITEM_CATALOG[src.itemId];
    if (!srcDef) return { moved: false };

    if (!this.canPlaceInSlot(src.itemId, to)) {
      const slotLabel = EQUIP_SLOTS[to.index]?.label ?? 'that slot';
      return {
        moved: false,
        message: `${srcDef.name} cannot be equipped in ${slotLabel}.`,
      };
    }

    if (dst && !this.canPlaceInSlot(dst.itemId, from)) {
      const slotLabel = EQUIP_SLOTS[from.index]?.label ?? 'that slot';
      const dstDef = ITEM_CATALOG[dst.itemId];
      return {
        moved: false,
        message: `${dstDef?.name ?? 'Item'} cannot fit in ${slotLabel}.`,
      };
    }

    if (
      dst &&
      dst.itemId === src.itemId &&
      to.container !== 'equipment' &&
      srcDef.maxStack > 1 &&
      dst.count < srcDef.maxStack
    ) {
      const space = srcDef.maxStack - dst.count;
      const transfer = Math.min(space, src.count);
      dst.count += transfer;
      src.count -= transfer;
      if (src.count <= 0) {
        srcArr[from.index] = null;
      }
      this.notify();
      return { moved: true };
    }

    dstArr[to.index] = src;
    srcArr[from.index] = dst ?? null;
    this.notify();
    return { moved: true };
  }

  quickEquip(from: SlotAddress): MoveResult {
    const stack = this.getSlot(from);
    if (!stack) return { moved: false };
    const def = ITEM_CATALOG[stack.itemId];
    if (!def?.allowedSlots || def.allowedSlots.length === 0) return { moved: false };

    if (from.container === 'equipment') {
      const emptyIdx = this.backpack.findIndex((s) => s === null);
      if (emptyIdx === -1) return { moved: false, message: 'Backpack is full.' };
      return this.moveOrSwap(from, { container: 'backpack', index: emptyIdx });
    }

    // Prefer an empty allowed slot; otherwise swap with the first allowed slot
    for (const slotId of def.allowedSlots) {
      const idx = EQUIP_SLOTS.findIndex((s) => s.id === slotId);
      if (idx !== -1 && this.equipment[idx] === null) {
        return this.moveOrSwap(from, { container: 'equipment', index: idx });
      }
    }
    const firstIdx = EQUIP_SLOTS.findIndex((s) => s.id === def.allowedSlots![0]);
    if (firstIdx === -1) return { moved: false };
    return this.moveOrSwap(from, { container: 'equipment', index: firstIdx });
  }
}
