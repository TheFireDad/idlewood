import type { ItemStack } from './inventorySystem.ts';

export type SleeveLength = 'short' | 'long';
export type HairStyleId =
  | 'default'
  | 'ponytail'
  | 'bald'
  | 'short_crop'
  | 'slick_back'
  | 'long_hair';
export type FacialHairId = 'none' | 'mustache' | 'goatee' | 'full_beard' | 'long_beard';
export type ShirtStyleId =
  | 'plain_tunic'
  | 'laced_vest'
  | 'trimmed_jerkin'
  | 'collared_shirt';

export interface CharacterAppearance {
  hairColor: string;
  hairStyle: HairStyleId;
  facialHair: FacialHairId;
  tunicTint: string;
  shirtStyle: ShirtStyleId;
  sleeveLength: SleeveLength;
  pantsTint: string;
  bootsTint: string;
  cuffsTint: string;
  skinTone: string;
}

export interface AppearancePreset {
  label: string;
  hex: string;
}

/**
 * Unified, generous medieval + neutral + earth + vibrant color swatch palette
 * shared across Hair, Shirt/Tunic, Pants, Boots, and Gloves/Cuffs.
 */
export const UNIFIED_COLOR_PALETTE: readonly AppearancePreset[] = [
  // Neutrals & Metals
  { label: 'Raven Black', hex: '#23201e' },
  { label: 'Charcoal', hex: '#454340' },
  { label: 'Stone Grey', hex: '#78746d' },
  { label: 'Silver Mist', hex: '#bcb9b0' },
  { label: 'Natural Linen', hex: '#ded4be' },
  { label: 'Warm Cream', hex: '#f0e4c8' },
  // Warm Earth & Woods
  { label: 'Dark Oak', hex: '#4a2c17' },
  { label: 'Chestnut', hex: '#6b4024' },
  { label: 'Russet Hide', hex: '#8b4d29' },
  { label: 'Worn Tan', hex: '#ad7b4b' },
  { label: 'Ash Blonde', hex: '#d4b270' },
  { label: 'Harvest Ochre', hex: '#c89236' },
  // Medieval Reds & Warm Accents
  { label: 'Copper Red', hex: '#b24b26' },
  { label: 'Auburn', hex: '#7c3022' },
  { label: 'Tavern Crimson', hex: '#943530' },
  { label: 'Plum Berry', hex: '#6b3556' },
  // Greens & Blues
  { label: 'Forest Moss', hex: '#385738' },
  { label: 'Meadow Green', hex: '#5c8252' },
  { label: 'Sage Olive', hex: '#7d8252' },
  { label: 'Teal Pine', hex: '#356969' },
  { label: 'Quarry Slate', hex: '#4e6c88' },
  { label: 'Royal Indigo', hex: '#374470' },
];

export const SKIN_TONE_PRESETS: readonly AppearancePreset[] = [
  { label: 'Fair', hex: '#f4dcc6' },
  { label: 'Warm Peach', hex: '#e8c29e' },
  { label: 'Sunlit Tan', hex: '#d1a074' },
  { label: 'Golden Brown', hex: '#a9744d' },
  { label: 'Deep Umber', hex: '#744b32' },
];

export const SHIRT_STYLE_OPTIONS: readonly { id: ShirtStyleId; label: string }[] = [
  { id: 'plain_tunic', label: 'Plain Tunic' },
  { id: 'laced_vest', label: 'Laced Vest' },
  { id: 'trimmed_jerkin', label: 'Trimmed Jerkin' },
  { id: 'collared_shirt', label: 'Collared Shirt' },
];

export const HAIR_STYLE_OPTIONS: readonly { id: HairStyleId; label: string }[] = [
  { id: 'default', label: 'Default' },
  { id: 'ponytail', label: 'Ponytail' },
  { id: 'short_crop', label: 'Short Crop' },
  { id: 'slick_back', label: 'Slick Back' },
  { id: 'long_hair', label: 'Long' },
  { id: 'bald', label: 'Bald' },
];

export const FACIAL_HAIR_OPTIONS: readonly { id: FacialHairId; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'mustache', label: 'Mustache' },
  { id: 'goatee', label: 'Goatee' },
  { id: 'full_beard', label: 'Full Beard' },
  { id: 'long_beard', label: 'Long Beard' },
];

export const SLEEVE_LENGTH_OPTIONS: readonly { id: SleeveLength; label: string }[] = [
  { id: 'long', label: 'Long Sleeves' },
  { id: 'short', label: 'Short Sleeves' },
];

export const DEFAULT_APPEARANCE: CharacterAppearance = {
  hairColor: '#6b4024',
  hairStyle: 'default',
  facialHair: 'none',
  tunicTint: '#ded4be',
  shirtStyle: 'laced_vest',
  sleeveLength: 'long',
  pantsTint: '#454340',
  bootsTint: '#4a2c17',
  cuffsTint: '#6b4024',
  skinTone: SKIN_TONE_PRESETS[1].hex,
};

export interface SavedInventoryState {
  backpack: Array<ItemStack | null>;
  equipment: Array<ItemStack | null>;
  chest: Array<ItemStack | null>;
}

export interface SavedVitalsState {
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  mana: number;
  maxMana: number;
}

export interface SavedSkillState {
  level: number;
  xp: number;
}

export interface QuestSaveState {
  activeQuestId: string | null;
  completedQuestIds: string[];
  stepIndex: number;
  flags: Record<string, boolean>;
}

export interface CharacterSaveData {
  version: 1;
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  appearance: CharacterAppearance;
  inventory: SavedInventoryState;
  vitals: SavedVitalsState;
  skills: Record<string, SavedSkillState>;
  coins: number;
  position: { x: number; y: number; z: number };
  facingYaw: number;
  quests: QuestSaveState;
}

const INDEX_KEY = 'idlewood_character_index_v1';
const LAST_ACTIVE_KEY = 'idlewood_last_character_id_v1';
const CHAR_KEY_PREFIX = 'idlewood_character_save_v1_';

interface CharacterIndex {
  ids: string[];
}

function readIndex(): CharacterIndex {
  try {
    const raw = window.localStorage.getItem(INDEX_KEY);
    if (!raw) return { ids: [] };
    const parsed = JSON.parse(raw) as Partial<CharacterIndex>;
    if (Array.isArray(parsed.ids)) {
      return { ids: parsed.ids.filter((id): id is string => typeof id === 'string' && id.length > 0) };
    }
  } catch {
    // Ignore storage errors
  }
  return { ids: [] };
}

function writeIndex(index: CharacterIndex): void {
  try {
    window.localStorage.setItem(INDEX_KEY, JSON.stringify(index));
  } catch {
    // Ignore storage errors
  }
}

export function makeCharacterId(name: string): string {
  const slug =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 20) || 'adventurer';
  return `${slug}_${Date.now().toString(36)}`;
}

export function getLastActiveCharacterId(): string | null {
  try {
    return window.localStorage.getItem(LAST_ACTIVE_KEY);
  } catch {
    return null;
  }
}

export function setLastActiveCharacterId(id: string): void {
  try {
    window.localStorage.setItem(LAST_ACTIVE_KEY, id);
  } catch {
    // Ignore storage errors
  }
}

function sanitizeShirtStyle(val: unknown): ShirtStyleId {
  if (val === 'bandit_sash') {
    return 'plain_tunic';
  }
  if (
    val === 'plain_tunic' ||
    val === 'laced_vest' ||
    val === 'trimmed_jerkin' ||
    val === 'collared_shirt'
  ) {
    return val;
  }
  return DEFAULT_APPEARANCE.shirtStyle;
}

function sanitizeHairStyle(val: unknown): HairStyleId {
  if (
    val === 'default' ||
    val === 'ponytail' ||
    val === 'bald' ||
    val === 'short_crop' ||
    val === 'slick_back' ||
    val === 'long_hair'
  ) {
    return val;
  }
  return 'default';
}

function sanitizeFacialHair(val: unknown): FacialHairId {
  if (
    val === 'none' ||
    val === 'mustache' ||
    val === 'goatee' ||
    val === 'full_beard' ||
    val === 'long_beard'
  ) {
    return val;
  }
  return 'none';
}

function sanitizeSleeveLength(val: unknown): SleeveLength {
  return val === 'short' ? 'short' : 'long';
}

export function loadCharacterSave(id: string): CharacterSaveData | null {
  try {
    const raw = window.localStorage.getItem(`${CHAR_KEY_PREFIX}${id}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CharacterSaveData>;
    if (!parsed || typeof parsed.id !== 'string' || typeof parsed.name !== 'string') {
      return null;
    }

    const appearance: CharacterAppearance = {
      hairColor: parsed.appearance?.hairColor ?? DEFAULT_APPEARANCE.hairColor,
      hairStyle: sanitizeHairStyle(parsed.appearance?.hairStyle),
      facialHair: sanitizeFacialHair(parsed.appearance?.facialHair),
      tunicTint: parsed.appearance?.tunicTint ?? DEFAULT_APPEARANCE.tunicTint,
      shirtStyle: sanitizeShirtStyle(parsed.appearance?.shirtStyle),
      sleeveLength: sanitizeSleeveLength(parsed.appearance?.sleeveLength),
      pantsTint: parsed.appearance?.pantsTint ?? DEFAULT_APPEARANCE.pantsTint,
      bootsTint: parsed.appearance?.bootsTint ?? DEFAULT_APPEARANCE.bootsTint,
      cuffsTint: parsed.appearance?.cuffsTint ?? DEFAULT_APPEARANCE.cuffsTint,
      skinTone: parsed.appearance?.skinTone ?? DEFAULT_APPEARANCE.skinTone,
    };

    return {
      version: 1,
      id: parsed.id,
      name: parsed.name,
      createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      appearance,
      inventory: {
        backpack: Array.isArray(parsed.inventory?.backpack) ? parsed.inventory.backpack : [],
        equipment: Array.isArray(parsed.inventory?.equipment) ? parsed.inventory.equipment : [],
        chest: Array.isArray(parsed.inventory?.chest) ? parsed.inventory.chest : [],
      },
      vitals: {
        hp: typeof parsed.vitals?.hp === 'number' ? parsed.vitals.hp : 100,
        maxHp: typeof parsed.vitals?.maxHp === 'number' ? parsed.vitals.maxHp : 100,
        stamina: typeof parsed.vitals?.stamina === 'number' ? parsed.vitals.stamina : 100,
        maxStamina: typeof parsed.vitals?.maxStamina === 'number' ? parsed.vitals.maxStamina : 100,
        mana: typeof parsed.vitals?.mana === 'number' ? parsed.vitals.mana : 100,
        maxMana: typeof parsed.vitals?.maxMana === 'number' ? parsed.vitals.maxMana : 100,
      },
      skills: parsed.skills && typeof parsed.skills === 'object' ? parsed.skills : {},
      coins:
        typeof parsed.coins === 'number' && Number.isFinite(parsed.coins)
          ? Math.max(0, Math.floor(parsed.coins))
          : 0,
      position: {
        x: typeof parsed.position?.x === 'number' ? parsed.position.x : -15.2,
        y: typeof parsed.position?.y === 'number' ? parsed.position.y : 0.05,
        z: typeof parsed.position?.z === 'number' ? parsed.position.z : -13.8,
      },
      facingYaw: typeof parsed.facingYaw === 'number' ? parsed.facingYaw : 0,
      quests: {
        activeQuestId: parsed.quests?.activeQuestId ?? null,
        completedQuestIds: Array.isArray(parsed.quests?.completedQuestIds)
          ? parsed.quests.completedQuestIds
          : [],
        stepIndex: typeof parsed.quests?.stepIndex === 'number' ? parsed.quests.stepIndex : 0,
        flags:
          parsed.quests?.flags && typeof parsed.quests.flags === 'object'
            ? parsed.quests.flags
            : {},
      },
    };
  } catch {
    return null;
  }
}

export function saveCharacterData(data: CharacterSaveData): void {
  const stamped: CharacterSaveData = {
    ...data,
    version: 1,
    updatedAt: Date.now(),
  };

  try {
    window.localStorage.setItem(`${CHAR_KEY_PREFIX}${stamped.id}`, JSON.stringify(stamped));
    const idx = readIndex();
    if (!idx.ids.includes(stamped.id)) {
      idx.ids.unshift(stamped.id);
      writeIndex(idx);
    }
    setLastActiveCharacterId(stamped.id);
  } catch {
    // Ignore storage quota errors
  }
}

export function deleteCharacterSave(id: string): void {
  try {
    window.localStorage.removeItem(`${CHAR_KEY_PREFIX}${id}`);
    const idx = readIndex();
    idx.ids = idx.ids.filter((existing) => existing !== id);
    writeIndex(idx);
    if (getLastActiveCharacterId() === id) {
      if (idx.ids.length > 0) {
        setLastActiveCharacterId(idx.ids[0]);
      } else {
        window.localStorage.removeItem(LAST_ACTIVE_KEY);
      }
    }
  } catch {
    // Ignore storage errors
  }
}

export function listSavedCharacters(): CharacterSaveData[] {
  const idx = readIndex();
  const list: CharacterSaveData[] = [];
  for (const id of idx.ids) {
    const save = loadCharacterSave(id);
    if (save) list.push(save);
  }
  list.sort((a, b) => b.updatedAt - a.updatedAt);
  return list;
}
