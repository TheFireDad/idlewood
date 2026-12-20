import type { EquipSlotId } from './types.ts';

export type { EquipSlotId };

export type ItemCategory =
  | 'armor'
  | 'weapon'
  | 'tool'
  | 'accessory'
  | 'consumable'
  | 'material';

export interface ItemCombatStats {
  /** Base melee swing damage (hand items). */
  damage?: number;
  /** Melee reach in meters (hand items). */
  reach?: number;
  /** Seconds between swings (hand items). */
  attackCooldown?: number;
  /** Stamina drained per swing (hand items). */
  staminaCost?: number;
  /** Fraction of incoming damage reduced when blocking (0..1). */
  blockMitigation?: number;
  /** Knockback impulse applied to hit targets (m/s). */
  knockback?: number;
  /** Marks item as a shield for parry bonus & guard pose priority. */
  isShield?: boolean;
  /** Passive armor rating contributed by armor/accessory slots. */
  armor?: number;
  /** Flat bonus melee damage from gloves/rings/accessories. */
  damageBonus?: number;
  /** Bonus maximum HP while equipped. */
  maxHpBonus?: number;
  /** Bonus maximum Stamina while equipped. */
  staminaBonus?: number;
  /** Additive block mitigation bonus from accessories (e.g. amulet). */
  blockBonus?: number;
}

export interface ResolvedHandCombatStats {
  itemId: string | null;
  itemName: string;
  damage: number;
  reach: number;
  attackCooldown: number;
  staminaCost: number;
  blockMitigation: number;
  knockback: number;
  isShield: boolean;
}

export interface CombatLoadoutStats {
  attackHand: 'right_hand' | 'left_hand' | 'unarmed';
  attackWeapon: ResolvedHandCombatStats;
  blockItemName: string;
  blockMitigation: number;
  hasShield: boolean;
  totalArmor: number;
  armorMitigation: number;
  damageBonus: number;
  effectiveDamage: number;
  maxHpBonus: number;
  staminaBonus: number;
}

export const UNARMED_COMBAT_STATS: ResolvedHandCombatStats = {
  itemId: null,
  itemName: 'Unarmed Strike',
  damage: 6,
  reach: 1.95,
  attackCooldown: 0.42,
  staminaCost: 8,
  blockMitigation: 0.32,
  knockback: 4.2,
  isShield: false,
};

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
  combat?: ItemCombatStats;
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
 * 13 equipment slots:
 * Head, Neck, Shoulders (pauldrons), Back (cloaks/capes), Chest, Hands (armor),
 * Belt, Legs, Feet, Left Hand (weapons/tools/shields), Right Hand (weapons/tools/shields),
 * Ring 1, Ring 2.
 */
export const EQUIP_SLOTS: readonly { id: EquipSlotId; label: string; placeholder: string }[] = [
  { id: 'head', label: 'Head', placeholder: '🪖' },
  { id: 'neck', label: 'Neck', placeholder: '📿' },
  { id: 'shoulders', label: 'Shoulders', placeholder: '⛨' },
  { id: 'back', label: 'Back', placeholder: '🧣' },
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
    combat: {
      damage: 13,
      reach: 2.35,
      attackCooldown: 0.56,
      staminaCost: 13,
      blockMitigation: 0.36,
      knockback: 6.2,
    },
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
    combat: {
      damage: 11,
      reach: 2.45,
      attackCooldown: 0.64,
      staminaCost: 15,
      blockMitigation: 0.30,
      knockback: 6.8,
    },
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
    combat: {
      damage: 16,
      reach: 2.65,
      attackCooldown: 0.48,
      staminaCost: 11,
      blockMitigation: 0.48,
      knockback: 5.5,
    },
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
    combat: {
      damage: 8,
      reach: 2.05,
      attackCooldown: 0.54,
      staminaCost: 10,
      blockMitigation: 0.80,
      knockback: 7.6,
      isShield: true,
    },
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
    combat: {
      armor: 8,
      maxHpBonus: 10,
    },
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
    combat: {
      armor: 3,
      damageBonus: 2,
    },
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
    combat: {
      armor: 4,
      staminaBonus: 5,
    },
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
    combat: {
      armor: 3,
      staminaBonus: 5,
    },
  },
  travelers_cloak: {
    id: 'travelers_cloak',
    name: "Traveler's Cloak",
    description: 'Heavy woven crimson mantle draped over the shoulders and back.',
    icon: '🧣',
    category: 'armor',
    allowedSlots: ['back'],
    slotHint: 'Back (Cloak / Cape)',
    maxStack: 1,
    accent: '#9c3e36',
    combat: {
      armor: 2,
      staminaBonus: 5,
    },
  },
  leather_pauldrons: {
    id: 'leather_pauldrons',
    name: 'Leather Shoulder Guard',
    description: 'Boiled-hide shoulder pauldron riveted with forged iron straps.',
    icon: '⛨',
    category: 'armor',
    allowedSlots: ['shoulders'],
    slotHint: 'Shoulders (Pauldrons)',
    maxStack: 1,
    accent: '#8a5934',
    combat: {
      armor: 4,
      maxHpBonus: 5,
    },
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
    combat: {
      armor: 5,
    },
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
    combat: {
      armor: 2,
      staminaBonus: 10,
    },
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
    combat: {
      armor: 2,
      maxHpBonus: 10,
      blockBonus: 0.05,
    },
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
    combat: {
      armor: 1,
      damageBonus: 2,
    },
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

    // Inn Storage Chest starter items (including Back Cloak & Shoulders Pauldrons, unequipped)
    chest[0] = { itemId: 'travelers_hood', count: 1 };
    chest[1] = { itemId: 'woven_trousers', count: 1 };
    chest[2] = { itemId: 'oak_buckler', count: 1 };
    chest[3] = { itemId: 'utility_belt', count: 1 };
    chest[4] = { itemId: 'amber_pendant', count: 1 };
    chest[5] = { itemId: 'travelers_cloak', count: 1 };
    chest[6] = { itemId: 'leather_pauldrons', count: 1 };
    chest[7] = { itemId: 'copper_ore', count: 4 };

    return { backpack, equipment, chest };
  }

  private load(): PersistedInventory {
    const fallback = this.createDefaultState();
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<PersistedInventory>;
      return this.sanitizeInventory(parsed);
    } catch {
      return fallback;
    }
  }

  private sanitizeInventory(parsed: Partial<PersistedInventory>): PersistedInventory {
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
  }

  exportState(): PersistedInventory {
    const cloneArr = (arr: Array<ItemStack | null>) =>
      arr.map((s) => (s ? { itemId: s.itemId, count: s.count } : null));
    return {
      backpack: cloneArr(this.backpack),
      equipment: cloneArr(this.equipment),
      chest: cloneArr(this.chest),
    };
  }

  loadState(state: Partial<PersistedInventory>): void {
    const clean = this.sanitizeInventory(state);
    this.backpack = clean.backpack;
    this.equipment = clean.equipment;
    this.chest = clean.chest;
    this.notify();
  }

  resetToDefault(): void {
    const fresh = this.createDefaultState();
    this.backpack = fresh.backpack;
    this.equipment = fresh.equipment;
    this.chest = fresh.chest;
    this.notify();
  }

  hasAnyEquippedItem(): boolean {
    return this.equipment.some((s) => s !== null);
  }

  addItem(itemId: string, count = 1): boolean {
    const def = ITEM_CATALOG[itemId];
    if (!def || count <= 0) return false;
    let remaining = Math.floor(count);

    // Fill existing stacks first
    if (def.maxStack > 1) {
      for (const stack of this.backpack) {
        if (stack && stack.itemId === itemId && stack.count < def.maxStack) {
          const add = Math.min(def.maxStack - stack.count, remaining);
          stack.count += add;
          remaining -= add;
          if (remaining <= 0) break;
        }
      }
    }

    // Fill empty slots
    while (remaining > 0) {
      const emptyIdx = this.backpack.findIndex((s) => s === null);
      if (emptyIdx === -1) break;
      const add = Math.min(def.maxStack, remaining);
      this.backpack[emptyIdx] = { itemId, count: add };
      remaining -= add;
    }

    if (remaining < count) {
      this.notify();
      return true;
    }
    return false;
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

/**
 * Resolves melee & block combat stats for any hand-equipped item (or fallback defaults
 * if a new/non-weapon item is ever held in Left/Right Hand).
 */
export function getHandCombatStats(itemId: string | null | undefined): ResolvedHandCombatStats {
  if (!itemId) return { ...UNARMED_COMBAT_STATS };
  const def = ITEM_CATALOG[itemId];
  if (!def) return { ...UNARMED_COMBAT_STATS };
  const c = def.combat ?? {};
  const isTool = def.category === 'tool';
  const isWeapon = def.category === 'weapon';
  const isShield = Boolean(c.isShield);

  return {
    itemId: def.id,
    itemName: def.name,
    damage: c.damage ?? (isShield ? 8 : isWeapon ? 14 : isTool ? 10 : UNARMED_COMBAT_STATS.damage),
    reach: c.reach ?? (isShield ? 2.0 : isWeapon ? 2.5 : isTool ? 2.3 : UNARMED_COMBAT_STATS.reach),
    attackCooldown: c.attackCooldown ?? (isTool ? 0.58 : isWeapon ? 0.50 : UNARMED_COMBAT_STATS.attackCooldown),
    staminaCost: c.staminaCost ?? (isTool ? 13 : isWeapon ? 11 : UNARMED_COMBAT_STATS.staminaCost),
    blockMitigation: c.blockMitigation ?? (isShield ? 0.78 : isWeapon ? 0.45 : UNARMED_COMBAT_STATS.blockMitigation),
    knockback: c.knockback ?? (isShield ? 7.0 : isTool ? 6.0 : 5.2),
    isShield,
  };
}

/**
 * Aggregates effective melee, block, armor, and vital bonuses across all 11 equipment slots.
 */
export function computeCombatLoadout(equipment: ReadonlyArray<ItemStack | null>): CombatLoadoutStats {
  const bySlot = new Map<EquipSlotId, ItemStack | null>();
  EQUIP_SLOTS.forEach((slot, idx) => {
    bySlot.set(slot.id, equipment[idx] ?? null);
  });

  const rightStack = bySlot.get('right_hand');
  const leftStack = bySlot.get('left_hand');
  const rightStats = rightStack ? getHandCombatStats(rightStack.itemId) : null;
  const leftStats = leftStack ? getHandCombatStats(leftStack.itemId) : null;

  // Choose primary attack weapon: prefer non-shield in Right Hand, then non-shield in Left Hand,
  // then any item in Right Hand, then Left Hand, else Unarmed.
  let attackHand: 'right_hand' | 'left_hand' | 'unarmed' = 'unarmed';
  let attackWeapon: ResolvedHandCombatStats = { ...UNARMED_COMBAT_STATS };

  if (rightStats && !rightStats.isShield) {
    attackHand = 'right_hand';
    attackWeapon = rightStats;
  } else if (leftStats && !leftStats.isShield) {
    attackHand = 'left_hand';
    attackWeapon = leftStats;
  } else if (rightStats) {
    attackHand = 'right_hand';
    attackWeapon = rightStats;
  } else if (leftStats) {
    attackHand = 'left_hand';
    attackWeapon = leftStats;
  }

  // Sum passive armor & stat bonuses across all non-hand slots (and any passive bonuses on hand items)
  let totalArmor = 0;
  let damageBonus = 0;
  let maxHpBonus = 0;
  let staminaBonus = 0;
  let blockBonus = 0;

  for (const stack of equipment) {
    if (!stack) continue;
    const c = ITEM_CATALOG[stack.itemId]?.combat;
    if (!c) continue;
    totalArmor += c.armor ?? 0;
    damageBonus += c.damageBonus ?? 0;
    maxHpBonus += c.maxHpBonus ?? 0;
    staminaBonus += c.staminaBonus ?? 0;
    blockBonus += c.blockBonus ?? 0;
  }

  // Choose best blocking implement across both hands (shields naturally win)
  const blockCandidates: ResolvedHandCombatStats[] = [UNARMED_COMBAT_STATS];
  if (leftStats) blockCandidates.push(leftStats);
  if (rightStats) blockCandidates.push(rightStats);
  blockCandidates.sort((a, b) => b.blockMitigation - a.blockMitigation);
  const bestBlocker = blockCandidates[0];

  const hasShield = Boolean(leftStats?.isShield || rightStats?.isShield);
  const blockMitigation = Math.min(0.92, bestBlocker.blockMitigation + blockBonus);
  // Smooth diminishing returns armor curve: 15 armor ≈ 30%, 28 armor ≈ 44%
  const armorMitigation = totalArmor > 0 ? totalArmor / (totalArmor + 35) : 0;

  return {
    attackHand,
    attackWeapon,
    blockItemName: bestBlocker.itemName,
    blockMitigation,
    hasShield,
    totalArmor,
    armorMitigation,
    damageBonus,
    effectiveDamage: attackWeapon.damage + damageBonus,
    maxHpBonus,
    staminaBonus,
  };
}

/**
 * Formats a concise human-readable combat stat summary for tooltips and combat/equip logs.
 */
export function formatItemCombatStats(itemId: string): string[] {
  const def = ITEM_CATALOG[itemId];
  if (!def) return [];
  const parts: string[] = [];
  const isHandItem = Boolean(
    def.allowedSlots?.includes('left_hand') || def.allowedSlots?.includes('right_hand'),
  );

  if (isHandItem) {
    const s = getHandCombatStats(itemId);
    parts.push(`⚔ ${s.damage} DMG`);
    parts.push(`${s.reach.toFixed(1)}m Reach`);
    parts.push(`${s.staminaCost} STA`);
    parts.push(`🛡 ${Math.round(s.blockMitigation * 100)}% Block`);
  }

  const c = def.combat;
  if (c) {
    if (c.armor) parts.push(`🛡 +${c.armor} Armor`);
    if (c.damageBonus) parts.push(`⚔ +${c.damageBonus} DMG`);
    if (c.maxHpBonus) parts.push(`❤ +${c.maxHpBonus} Max HP`);
    if (c.staminaBonus) parts.push(`⚡ +${c.staminaBonus} Max STA`);
    if (c.blockBonus) parts.push(`🛡 +${Math.round(c.blockBonus * 100)}% Block`);
  }

  return parts;
}
