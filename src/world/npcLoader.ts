import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  PLAYER_MODEL_URL,
  PLAYER_MODEL_YAW_OFFSET,
  mapSkeletonBones,
  normalizePlayerMaterials,
} from '../player/playerController.ts';
import {
  applyPlayerModelAppearance,
  type BoneLookup,
  type EquippedSlotVisibility,
} from '../player/playerEquipment.ts';
import { PLAYER_TARGET_HEIGHT } from './assets.ts';
import {
  SKIN_TONE_PRESETS,
  type CharacterAppearance,
  type FacialHairId,
  type HairStyleId,
  type ShirtStyleId,
  type SleeveLength,
} from '../systems/saveSystem.ts';

const MEDIEVAL_HAIR_HEX = [
  '#231e1b', // Raven
  '#3a281c', // Espresso
  '#5c3d28', // Chestnut
  '#7a3c24', // Auburn
  '#9e7d4b', // Dirty Blonde
  '#bda472', // Flaxen
  '#7b7872', // Ash Grey
  '#b5b0a5', // Weathered Silver
] as const;

const MEDIEVAL_SHIRT_HEX = [
  '#c7bca7', // Natural Linen
  '#a6906d', // Raw Burlap
  '#3e573b', // Forest Wool
  '#526442', // Moss Green
  '#394c66', // Woad Indigo
  '#4e5f70', // Slate Blue
  '#7c3d30', // Madder Rust
  '#693138', // Burgundy Wool
  '#9c7a3e', // Warm Ochre
  '#5c4432', // Bark Brown
  '#3b3835', // Charcoal Wool
  '#626547', // Olive Drab
] as const;

const MEDIEVAL_PANTS_HEX = [
  '#3a2b21', // Dark Leather
  '#4e3c2e', // Peat Brown
  '#33312f', // Charcoal Wool
  '#464d54', // Slate Wool
  '#4d523f', // Muted Olive
  '#3e4d5c', // Weathered Woad
  '#5c432f', // Saddle Brown
  '#6a645a', // Ash Linen
] as const;

const MEDIEVAL_BOOTS_HEX = [
  '#2a2019', // Dark Hide
  '#3d2b1f', // Oiled Leather
  '#583d28', // Saddle Tan
  '#463326', // Smoked Brown
  '#352b24', // Muddy Peat
  '#292726', // Charcoal Hide
] as const;

const HAIR_STYLES: readonly HairStyleId[] = [
  'default',
  'ponytail',
  'short_crop',
  'slick_back',
  'long_hair',
  'bald',
];

const FACIAL_HAIRS: readonly FacialHairId[] = [
  'none',
  'mustache',
  'goatee',
  'full_beard',
  'long_beard',
];

const SHIRT_STYLES: readonly ShirtStyleId[] = [
  'plain_tunic',
  'laced_vest',
  'trimmed_jerkin',
  'collared_shirt',
];

const NPC_CLEAN_SLOTS: EquippedSlotVisibility = {
  hasBack: false,
  hasShoulders: false,
  hasBelt: false,
  hasChest: false,
  hasHands: false,
};

let cachedPlayerGlbPromise: Promise<GLTF> | null = null;

function loadSharedPlayerGlb(): Promise<GLTF> {
  if (!cachedPlayerGlbPromise) {
    const loader = new GLTFLoader();
    cachedPlayerGlbPromise = new Promise<GLTF>((resolve, reject) => {
      loader.load(PLAYER_MODEL_URL, resolve, undefined, reject);
    });
  }
  return cachedPlayerGlbPromise;
}

/** Deterministic FNV-1a 32-bit string hash -> Mulberry32 PRNG */
function createStringRng(seedKey: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedKey.length; i++) {
    h ^= seedKey.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  let state = h || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

/**
 * Deterministically generates a grounded medieval appearance for an Idlewood NPC
 * seeded by their stable ID & role so villagers stay consistent across reloads.
 */
export function generateDeterministicNpcAppearance(
  npcId: string,
  role: string,
): CharacterAppearance {
  const key = `${npcId.toLowerCase()}::${role.toLowerCase()}`;
  const rng = createStringRng(key);
  const roleLower = role.toLowerCase();

  let hairStyle = pick(HAIR_STYLES, rng);
  let facialHair = pick(FACIAL_HAIRS, rng);
  let shirtStyle = pick(SHIRT_STYLES, rng);
  let sleeveLength: SleeveLength = rng() < 0.62 ? 'long' : 'short';
  let tunicTint: string = pick(MEDIEVAL_SHIRT_HEX, rng);
  const hairColor: string = pick(MEDIEVAL_HAIR_HEX, rng);
  const pantsTint: string = pick(MEDIEVAL_PANTS_HEX, rng);
  const bootsTint: string = pick(MEDIEVAL_BOOTS_HEX, rng);
  const skinTone: string = pick(SKIN_TONE_PRESETS, rng).hex;

  // Keep ponytail villagers clean-shaven by default for a natural village mix
  if (hairStyle === 'ponytail' && rng() < 0.85) {
    facialHair = 'none';
  }

  // Subtle trade-appropriate touches while keeping full seeded variety
  if (roleLower.includes('innkeeper')) {
    shirtStyle = rng() < 0.5 ? 'collared_shirt' : 'trimmed_jerkin';
    tunicTint = pick(['#7c3d30', '#693138', '#9c7a3e', '#c7bca7'] as const, rng);
    sleeveLength = 'long';
  } else if (roleLower.includes('blacksmith')) {
    sleeveLength = 'short';
    tunicTint = pick(['#3b3835', '#5c4432', '#693138'] as const, rng);
    facialHair = pick(['full_beard', 'long_beard', 'goatee'] as const, rng);
  } else if (roleLower.includes('lumberjack')) {
    tunicTint = pick(['#3e573b', '#7c3d30', '#5c4432'] as const, rng);
    facialHair = pick(['full_beard', 'long_beard'] as const, rng);
  } else if (roleLower.includes('tailor')) {
    shirtStyle = 'collared_shirt';
    tunicTint = pick(['#394c66', '#693138', '#9c7a3e'] as const, rng);
  } else if (roleLower.includes('apothecary')) {
    tunicTint = pick(['#526442', '#3e573b', '#c7bca7', '#626547'] as const, rng);
    if (hairStyle === 'bald') hairStyle = 'ponytail';
  } else if (roleLower.includes('fisherman')) {
    tunicTint = pick(['#4e5f70', '#394c66', '#a6906d'] as const, rng);
    sleeveLength = 'short';
  }

  return {
    hairColor,
    tunicTint,
    pantsTint,
    bootsTint,
    cuffsTint: tunicTint,
    skinTone,
    shirtStyle,
    sleeveLength,
    hairStyle,
    facialHair,
  };
}

export interface NpcGlbHandle {
  wrapper: THREE.Group;
  appearance: CharacterAppearance;
  updateIdle: (elapsed: number) => void;
}

function setBonePose(
  bone: THREE.Object3D | undefined,
  restQuats: Map<THREE.Object3D, THREE.Quaternion>,
  rx: number,
  ry: number,
  rz: number,
  order: THREE.EulerOrder,
  tmpEuler: THREE.Euler,
  tmpQuat: THREE.Quaternion,
): void {
  if (!bone) return;
  const rest = restQuats.get(bone);
  if (!rest) return;
  tmpEuler.set(rx, ry, rz, order);
  tmpQuat.setFromEuler(tmpEuler);
  bone.quaternion.copy(rest).multiply(tmpQuat);
}

/**
 * Loads the shared /models/player_01.glb, clones its skeleton & per-NPC geometry/materials,
 * applies a deterministic medieval appearance (hiding shoulder pads/cloaks/belts/axes cleanly),
 * grounds feet strictly at y = 0, and swaps it into `container` replacing the placeholder mesh.
 */
export async function attachGlbNpcVariant(
  container: THREE.Group,
  npcId: string,
  role: string,
  phase = 0,
): Promise<NpcGlbHandle | null> {
  try {
    const gltf = await loadSharedPlayerGlb();
    const model = SkeletonUtils.clone(gltf.scene);

    // Clone geometry & material per NPC so vertex color/UV/texture customization is fully isolated
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry = obj.geometry.clone();
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map((m) => m.clone());
        } else if (obj.material) {
          obj.material = obj.material.clone();
        }
      }
    });

    normalizePlayerMaterials(model);

    model.position.set(0, 0, 0);
    model.rotation.set(0, 0, 0);
    model.scale.set(1, 1, 1);
    model.updateMatrixWorld(true);

    const rng = createStringRng(`height::${npcId}::${role}`);
    const targetHeight = PLAYER_TARGET_HEIGHT * (0.965 + rng() * 0.065);

    const rawBox = new THREE.Box3().setFromObject(model);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);
    const scaleFactor = targetHeight / Math.max(rawSize.y, 0.01);
    model.scale.setScalar(scaleFactor);
    model.rotation.y = PLAYER_MODEL_YAW_OFFSET;

    const wrapper = new THREE.Group();
    wrapper.name = `npc_glb_${npcId}`;
    wrapper.add(model);
    wrapper.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(model);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);
    model.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);
    wrapper.updateMatrixWorld(true);

    const { bones } = mapSkeletonBones(model);
    const restQuats = new Map<THREE.Object3D, THREE.Quaternion>();
    for (const bone of Object.values(bones)) {
      if (bone) restQuats.set(bone, bone.quaternion.clone());
    }

    const appearance = generateDeterministicNpcAppearance(npcId, role);
    applyPlayerModelAppearance(model, appearance, NPC_CLEAN_SLOTS);

    const tmpEuler = new THREE.Euler();
    const tmpQuat = new THREE.Quaternion();

    const applyRelaxedStandingPose = (elapsed: number) => {
      const breath = Math.sin(elapsed * 2.0 + phase);
      const sway = Math.sin(elapsed * 0.9 + phase * 1.7);
      const b: BoneLookup = bones;

      // Drop Rigify T-pose arms smoothly to natural resting sides
      setBonePose(b.leftUpperArm, restQuats, 0.06 + breath * 0.012, 0, -1.24 + breath * 0.016, 'ZXY', tmpEuler, tmpQuat);
      setBonePose(b.rightUpperArm, restQuats, 0.06 - breath * 0.012, 0, 1.24 - breath * 0.016, 'ZXY', tmpEuler, tmpQuat);
      setBonePose(b.leftForearm, restQuats, 0.24, 0, 0, 'XYZ', tmpEuler, tmpQuat);
      setBonePose(b.rightForearm, restQuats, 0.24, 0, 0, 'XYZ', tmpEuler, tmpQuat);
      setBonePose(b.leftHand, restQuats, 0.04, 0, 0, 'XYZ', tmpEuler, tmpQuat);
      setBonePose(b.rightHand, restQuats, 0.04, 0, 0, 'XYZ', tmpEuler, tmpQuat);
      setBonePose(b.spineMid, restQuats, 0.02 + breath * 0.01, sway * 0.025, 0, 'XYZ', tmpEuler, tmpQuat);
      setBonePose(b.chest, restQuats, breath * 0.014, sway * 0.02, 0, 'XYZ', tmpEuler, tmpQuat);
      setBonePose(b.head, restQuats, -breath * 0.01, -sway * 0.045, 0, 'XYZ', tmpEuler, tmpQuat);
    };

    applyRelaxedStandingPose(0);

    // Replace fallback procedural placeholder children while keeping the outer container's
    // world transform, Dev Editor binding, collider, and interactable references intact
    for (let i = container.children.length - 1; i >= 0; i--) {
      container.remove(container.children[i]);
    }
    container.add(wrapper);

    return {
      wrapper,
      appearance,
      updateIdle: applyRelaxedStandingPose,
    };
  } catch (err) {
    console.warn(`[NpcLoader] Could not load player_01.glb for NPC "${npcId}", keeping fallback mesh:`, err);
    return null;
  }
}
