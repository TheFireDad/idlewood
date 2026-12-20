import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { WorldLayout } from '../world/types.ts';
import type { Collider, CombatEnemy } from '../systems/types.ts';
import type { ItemStack } from '../systems/inventorySystem.ts';
import type { CombatAnimSnapshot, CombatSystem } from '../systems/combatSystem.ts';
import { DEFAULT_APPEARANCE, type CharacterAppearance } from '../systems/saveSystem.ts';
import {
  PLAYER_CAPSULE_RADIUS,
  PLAYER_TARGET_HEIGHT,
  checkBuildingClearance,
  createPlayerRig,
  type PlayerRig,
} from '../world/assets.ts';
import { getWalkableHeight, isDeepWater } from '../world/terrain.ts';
import { keybindManager } from '../systems/keybindManager.ts';
import {
  PlayerEquipmentController,
  applyPlayerModelAppearance,
  createFallbackEquipmentAnchors,
  createGlbEquipmentAnchors,
  type BoneLookup,
} from './playerEquipment.ts';

export interface PlayerVitals {
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  mana: number;
  maxMana: number;
}

export const PLAYER_MODEL_URL = '/models/player_01.glb';
/** player_01.glb natively faces +Z, which matches PlayerController.facingYaw (atan2(dirX, dirZ)). */
export const PLAYER_MODEL_YAW_OFFSET = 0;

const PLAYER_RADIUS = PLAYER_CAPSULE_RADIUS;
const WALK_SPEED = 5.4;
const SPRINT_SPEED = 9.2;
const FLY_SPEED = 14.0;
const FLY_BOOST_SPEED = 28.0;
const JUMP_SPEED = 7.6;
const GRAVITY = -21.0;

type AnimStateKey = 'idle' | 'walk' | 'run' | 'jump';

interface LoadedGlbCharacter {
  wrapper: THREE.Group;
  model: THREE.Object3D;
  bones: BoneLookup;
  restQuats: Map<THREE.Object3D, THREE.Quaternion>;
  hasSkeleton: boolean;
  mixer: THREE.AnimationMixer | null;
  actions: Partial<Record<AnimStateKey, THREE.AnimationAction>>;
  activeActionKey: AnimStateKey | null;
}

function findBone(byLower: Map<string, THREE.Object3D>, exactNames: string[], patterns: RegExp[]): THREE.Object3D | undefined {
  for (const name of exactNames) {
    const hit = byLower.get(name.toLowerCase());
    if (hit) return hit;
  }
  for (const pat of patterns) {
    for (const [lower, obj] of byLower.entries()) {
      if (pat.test(lower)) return obj;
    }
  }
  return undefined;
}

export function mapSkeletonBones(root: THREE.Object3D): {
  bones: BoneLookup;
  allBoneNames: string[];
  allMeshNames: string[];
} {
  const byLower = new Map<string, THREE.Object3D>();
  const allBoneNames: string[] = [];
  const allMeshNames: string[] = [];

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      allMeshNames.push(obj.name || '(unnamed_mesh)');
    }
    if (obj instanceof THREE.Bone) {
      allBoneNames.push(obj.name || '(unnamed_bone)');
      if (obj.name) {
        byLower.set(obj.name.toLowerCase(), obj);
      }
    }
  });

  if (allBoneNames.length === 0) {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) && obj !== root && obj.name) {
        byLower.set(obj.name.toLowerCase(), obj);
      }
    });
  }

  const bones: BoneLookup = {
    hips: findBone(byLower, ['spine', 'hips', 'pelvis', 'mixamorig:hips'], [/^(mixamorig:)?(hips|pelvis|root_hips)$/]),
    waist: findBone(byLower, ['spine.001', 'spine1', 'waist'], [/spine\.?0*1$|waist/]),
    spineMid: findBone(byLower, ['spine.002', 'spine2', 'chest'], [/spine\.?0*2$|mid.?spine/]),
    chest: findBone(byLower, ['spine.003', 'upperchest', 'chest'], [/spine\.?0*3$|upper.?chest|chest/]),
    neck: findBone(byLower, ['spine.004', 'spine.005', 'neck'], [/spine\.?0*4$|neck/]),
    head: findBone(byLower, ['spine.006', 'head'], [/spine\.?0*6$|head$/]),
    leftShoulder: findBone(byLower, ['shoulder.l', 'leftshoulder'], [/shoulder.*l$|left.*shoulder|clavicle.*l$/]),
    rightShoulder: findBone(byLower, ['shoulder.r', 'rightshoulder'], [/shoulder.*r$|right.*shoulder|clavicle.*r$/]),
    leftUpperArm: findBone(byLower, ['upper_arm.l', 'leftarm', 'upperarm.l'], [/upper.?arm.*l$|left.?arm$/]),
    rightUpperArm: findBone(byLower, ['upper_arm.r', 'rightarm', 'upperarm.r'], [/upper.?arm.*r$|right.?arm$/]),
    leftForearm: findBone(byLower, ['forearm.l', 'leftforearm', 'lower_arm.l'], [/fore.?arm.*l$|left.?fore.?arm|lower.?arm.*l$/]),
    rightForearm: findBone(byLower, ['forearm.r', 'rightforearm', 'lower_arm.r'], [/fore.?arm.*r$|right.?fore.?arm|lower.?arm.*r$/]),
    leftHand: findBone(byLower, ['hand.l', 'lefthand', 'wrist.l'], [/hand\.?l$|left.?hand$|wrist\.?l$/]),
    rightHand: findBone(byLower, ['hand.r', 'righthand', 'wrist.r'], [/hand\.?r$|right.?hand$|wrist\.?r$/]),
    leftThigh: findBone(byLower, ['thigh.l', 'leftupleg', 'upper_leg.l'], [/thigh.*l$|left.?up.?leg|upper.?leg.*l$/]),
    rightThigh: findBone(byLower, ['thigh.r', 'rightupleg', 'upper_leg.r'], [/thigh.*r$|right.?up.?leg|upper.?leg.*r$/]),
    leftShin: findBone(byLower, ['shin.l', 'leftleg', 'lower_leg.l', 'calf.l'], [/shin.*l$|left.?leg$|lower.?leg.*l$|calf.*l$/]),
    rightShin: findBone(byLower, ['shin.r', 'rightleg', 'lower_leg.r', 'calf.r'], [/shin.*r$|right.?leg$|lower.?leg.*r$|calf.*r$/]),
    leftFoot: findBone(byLower, ['foot.l', 'leftfoot'], [/foot.*l$|left.?foot$/]),
    rightFoot: findBone(byLower, ['foot.r', 'rightfoot'], [/foot.*r$|right.?foot$/]),
  };

  return { bones, allBoneNames, allMeshNames };
}

/**
 * Clamps imported GLB material roughness/metalness so the player stays matte and cohesive
 * with docs/art-style.md (Warm Oak, Forged Iron, Burlap/Cloth — zero shiny plastic,
 * and correcting glTF's default metallicFactor=1.0 when omitted without a metalnessMap).
 */
export function normalizePlayerMaterials(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.castShadow = true;
    child.receiveShadow = true;
    child.frustumCulled = false;

    const mats = Array.isArray(child.material) ? child.material : [child.material];
    const patched = mats.map((m) => {
      if (m instanceof THREE.MeshStandardMaterial) {
        const mat = m.clone();
        const isLikelyMetal = /iron|steel|metal|armor|blade|buckle/i.test(mat.name);
        if (!mat.metalnessMap && mat.metalness >= 0.95 && !isLikelyMetal) {
          mat.metalness = 0.04;
        }
        if (mat.metalness < 0.35) {
          mat.metalness = THREE.MathUtils.clamp(mat.metalness, 0.0, 0.08);
          mat.roughness = THREE.MathUtils.clamp(mat.roughness, 0.82, 0.95);
        } else {
          mat.metalness = THREE.MathUtils.clamp(mat.metalness, 0.55, 0.78);
          mat.roughness = THREE.MathUtils.clamp(mat.roughness, 0.56, 0.76);
        }
        mat.needsUpdate = true;
        return mat;
      }
      return m;
    });
    child.material = Array.isArray(child.material) ? patched : patched[0];
  });
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export class PlayerController {
  readonly rig: PlayerRig;
  readonly position: THREE.Vector3;
  readonly vitals: PlayerVitals;

  private readonly equipmentController: PlayerEquipmentController;
  private glbChar: LoadedGlbCharacter | null = null;
  private appearance: CharacterAppearance = { ...DEFAULT_APPEARANCE };
  private menuPreviewMode: 'none' | 'title' | 'create' = 'none';
  private menuOrbitAngle = 0.45;
  private previewTurntableYaw = 0.28;
  private disposed = false;

  private velocityY = 0;
  private isGrounded = true;
  private facingYaw = Math.PI;
  private walkCycle = 0;
  private idleTime = 0;
  private moveBlend = 0;
  private sprintBlend = 0;
  private airBlend = 0;
  private blockPoseBlend = 0;

  // Reusable scratch math objects for zero-GC procedural bone animation
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpPush = new THREE.Vector3();

  // Third-person over-the-shoulder orbit camera state
  private cameraYaw = 0;
  private cameraPitch = 0.34;
  private cameraDist = 6.2;
  private targetCameraDist = 6.2;
  private cameraShake = 0;
  private readonly currentCamPos = new THREE.Vector3();
  private readonly currentLookAt = new THREE.Vector3();
  private cameraInitialized = false;
  private readonly camRaycaster = new THREE.Raycaster();

  // Input & mode state
  private readonly keys = new Set<string>();
  private isRightDragging = false;
  private isRightMouseDown = false;
  private rightDragMoved = false;
  private pendingAttackTrigger = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private staminaRegenDelay = 0;
  private lockedInput = false;
  private clickToLockEnabled = true;
  private combatEnabled = true;
  private scrollZoomEnabled = true;
  private flyMode = false;

  private layout: WorldLayout;
  private readonly domElement: HTMLElement;
  private readonly cleanupFns: Array<() => void> = [];

  constructor(layout: WorldLayout, domElement: HTMLElement) {
    this.layout = layout;
    this.domElement = domElement;

    this.rig = createPlayerRig();
    this.equipmentController = new PlayerEquipmentController(
      createFallbackEquipmentAnchors(this.rig),
    );

    const sp = layout.meta.spawnPoint;
    const spawnY = Math.max(sp.y, getWalkableHeight(sp.x, sp.z, layout));
    this.position = new THREE.Vector3(sp.x, spawnY, sp.z);
    this.setFacing(sp.facing ?? 'north');
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.facingYaw;

    this.vitals = {
      hp: 100,
      maxHp: 100,
      stamina: 100,
      maxStamina: 100,
      mana: 100,
      maxMana: 100,
    };

    this.bindEvents();
    this.loadGlbPlayerModel(PLAYER_MODEL_URL);
  }

  /**
   * Syncs the player's visible 3D equipment across all 13 slots with InventorySystem.equipment
   * and toggles built-in cloak/shoulder/belt meshes on player_01.glb cleanly.
   */
  syncEquipment(equipment: ReadonlyArray<ItemStack | null>): void {
    this.equipmentController.syncEquipment(equipment);
    this.refreshModelAppearanceAndSlots();
  }

  /**
   * Returns the player's current facing yaw angle in radians (consistent with
   * movement/camera forward and `rig.root.rotation.y`).
   */
  getFacingYaw(): number {
    return this.facingYaw;
  }

  get facingYawRad(): number {
    return this.facingYaw;
  }

  triggerCameraShake(intensity: number): void {
    this.cameraShake = Math.max(this.cameraShake, Math.min(0.24, intensity));
  }

  /**
   * Applies Hair, Tunic/Shirt, Pants, Boots, and Skin Tone controls + slot-driven
   * mesh visibility (Back/Scarf, Shoulders/Shoulder Guard, Belt/Pocket) onto player_01.glb.
   */
  applyAppearance(next: CharacterAppearance): void {
    this.appearance = { ...next };
    this.refreshModelAppearanceAndSlots();
  }

  private refreshModelAppearanceAndSlots(): void {
    if (!this.glbChar) return;
    const slotVis = this.equipmentController.getEquippedVisibility();
    applyPlayerModelAppearance(this.glbChar.model, this.appearance, slotVis);
  }

  getAppearance(): CharacterAppearance {
    return { ...this.appearance };
  }

  setMenuPreviewMode(mode: 'none' | 'title' | 'create'): void {
    this.menuPreviewMode = mode;
    // Keep the player hidden in the live Idlewood world while on Main Menu / Character Creator
    this.rig.root.visible = mode === 'none';
    if (mode === 'none') {
      this.cameraInitialized = false;
    }
  }

  rotatePreviewCharacter(deltaRad: number): void {
    this.previewTurntableYaw += deltaRad;
  }

  /**
   * Restores exact player world position and facing yaw (aligned cleanly with camera behind player).
   */
  setPositionAndYaw(x: number, y: number, z: number, facingYaw: number): void {
    const b = this.layout.meta.bounds;
    const margin = 4.5;
    const cx = THREE.MathUtils.clamp(x, b.minX + margin, b.maxX - margin);
    const cz = THREE.MathUtils.clamp(z, b.minZ + margin, b.maxZ - margin);
    const floorY = getWalkableHeight(cx, cz, this.layout);
    this.position.set(cx, Math.max(y, floorY), cz);
    this.velocityY = 0;
    this.isGrounded = true;
    this.facingYaw = facingYaw;
    this.cameraYaw = facingYaw - Math.PI;
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.facingYaw;
    this.cameraInitialized = false;
  }

  private loadGlbPlayerModel(url: string): void {
    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf: GLTF) => {
        if (this.disposed) return;

        const model = gltf.scene;
        normalizePlayerMaterials(model);

        model.position.set(0, 0, 0);
        model.rotation.set(0, 0, 0);
        model.scale.set(1, 1, 1);
        model.updateMatrixWorld(true);

        const rawBox = new THREE.Box3().setFromObject(model);
        const rawSize = new THREE.Vector3();
        rawBox.getSize(rawSize);
        const rawHeight = Math.max(rawSize.y, 0.01);

        const scaleFactor = PLAYER_TARGET_HEIGHT / rawHeight;
        model.scale.setScalar(scaleFactor);
        model.rotation.y = PLAYER_MODEL_YAW_OFFSET;

        const wrapper = new THREE.Group();
        wrapper.name = 'player_glb_wrapper';
        wrapper.add(model);
        wrapper.updateMatrixWorld(true);

        const scaledBox = new THREE.Box3().setFromObject(model);
        const scaledCenter = new THREE.Vector3();
        const scaledSize = new THREE.Vector3();
        scaledBox.getCenter(scaledCenter);
        scaledBox.getSize(scaledSize);

        model.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);
        wrapper.updateMatrixWorld(true);

        const groundedBox = new THREE.Box3().setFromObject(wrapper);

        const { bones, allBoneNames, allMeshNames } = mapSkeletonBones(model);
        const hasSkeleton = allBoneNames.length > 0;

        const restQuats = new Map<THREE.Object3D, THREE.Quaternion>();
        for (const bone of Object.values(bones)) {
          if (bone) {
            restQuats.set(bone, bone.quaternion.clone());
          }
        }

        let mixer: THREE.AnimationMixer | null = null;
        const actions: Partial<Record<AnimStateKey, THREE.AnimationAction>> = {};
        const clipNames = gltf.animations.map((c) => c.name || '(unnamed)');

        if (gltf.animations.length > 0) {
          mixer = new THREE.AnimationMixer(model);
          const pickClip = (pattern: RegExp) =>
            gltf.animations.find((c) => pattern.test(c.name));

          const idleClip = pickClip(/idle|stand|breath/i) ?? gltf.animations[0];
          const walkClip = pickClip(/walk|stride/i);
          const runClip = pickClip(/run|sprint|jog/i);
          const jumpClip = pickClip(/jump|air|fall|leap/i);

          if (idleClip) actions.idle = mixer.clipAction(idleClip);
          if (walkClip) actions.walk = mixer.clipAction(walkClip);
          if (runClip) actions.run = mixer.clipAction(runClip);
          if (jumpClip) {
            actions.jump = mixer.clipAction(jumpClip);
            actions.jump.setLoop(THREE.LoopRepeat, Infinity);
          }

          if (actions.idle) {
            actions.idle.play();
          }
        }

        const glbAnchors = createGlbEquipmentAnchors(model, bones, scaledSize);
        this.equipmentController.setAnchors(glbAnchors);

        this.rig.body.visible = false;
        this.rig.root.add(wrapper);

        this.glbChar = {
          wrapper,
          model,
          bones,
          restQuats,
          hasSkeleton,
          mixer,
          actions,
          activeActionKey: actions.idle ? 'idle' : null,
        };

        if (!mixer && hasSkeleton) {
          this.applyProceduralSkeletonPose(0, 0, 0, false, null);
        }

        // Apply active character appearance tints & slot visibility immediately once GLB loads
        this.refreshModelAppearanceAndSlots();

        const standingWidth = Math.min(scaledSize.x, PLAYER_CAPSULE_RADIUS * 2);
        const clearance = checkBuildingClearance(scaledSize.y, standingWidth);

        console.info('[PlayerModel] Loaded & normalized /models/player_01.glb', {
          rawBoxSize: rawSize.toArray().map((n) => Number(n.toFixed(3))),
          normalizedHeight: Number(scaledSize.y.toFixed(3)),
          groundedMinY: Number(groundedBox.min.y.toFixed(4)),
          scaleFactor: Number(scaleFactor.toFixed(4)),
          meshes: allMeshNames,
          appearanceMapping: {
            hair: ['Hair (Cube.003)', 'Eyebrow (Cube.004)'],
            skinTone: ['Head (Cube.002) cell(13,2)', 'Body neck cell(13,3)'],
            tunic: ['Body (Cube.001) cell(13,0) torso/sleeves/hem'],
            pants: ['Body (Cube.001) cell(9,15) y<0.75 legs only'],
            boots: ['Body (Cube.001) cells(13,10 & 13,12) y<=0.30'],
            backSlotMesh: 'Scarf (Circle) — hidden when Back slot empty',
            shouldersSlotMesh: 'Shoulder Guard (Plane) — hidden when Shoulders slot empty',
            beltSlotMesh: 'Pocket (Cube) + Body waist belt cells — hidden when Belt slot empty',
          },
          boneCount: allBoneNames.length,
          bones: allBoneNames,
          mappedBones: Object.fromEntries(
            Object.entries(bones).map(([k, v]) => [k, v?.name ?? null]),
          ),
          animations: clipNames.length > 0 ? clipNames : 'none (procedural skeletal animation active)',
          buildingClearance: clearance,
        });
      },
      undefined,
      (err) => {
        console.warn(
          '[PlayerModel] Failed to load /models/player_01.glb; keeping procedural fallback rig:',
          err,
        );
      },
    );
  }

  private setBoneLocalEuler(
    bone: THREE.Object3D | undefined,
    rx: number,
    ry: number,
    rz: number,
    order: THREE.EulerOrder = 'XYZ',
  ): void {
    if (!bone || !this.glbChar) return;
    const rest = this.glbChar.restQuats.get(bone);
    if (!rest) return;
    this.tmpEuler.set(rx, ry, rz, order);
    this.tmpQuat.setFromEuler(this.tmpEuler);
    bone.quaternion.copy(rest).multiply(this.tmpQuat);
  }

  private addBoneLocalEuler(
    bone: THREE.Object3D | undefined,
    rx: number,
    ry: number,
    rz: number,
    order: THREE.EulerOrder = 'XYZ',
  ): void {
    if (!bone) return;
    this.tmpEuler.set(rx, ry, rz, order);
    this.tmpQuat.setFromEuler(this.tmpEuler);
    bone.quaternion.multiply(this.tmpQuat);
  }

  private transitionMixerAction(targetKey: AnimStateKey, timeScale = 1): void {
    if (!this.glbChar || !this.glbChar.mixer) return;
    const { actions } = this.glbChar;
    const resolvedKey: AnimStateKey =
      actions[targetKey]
        ? targetKey
        : targetKey === 'run' && actions.walk
          ? 'walk'
          : targetKey === 'jump' && actions.idle
            ? 'idle'
            : actions.idle
              ? 'idle'
              : (Object.keys(actions)[0] as AnimStateKey);

    const nextAction = actions[resolvedKey];
    if (!nextAction) return;
    nextAction.timeScale = timeScale;

    if (this.glbChar.activeActionKey === resolvedKey) return;

    const prevAction = this.glbChar.activeActionKey
      ? actions[this.glbChar.activeActionKey]
      : undefined;
    nextAction.reset().fadeIn(0.18).play();
    if (prevAction && prevAction !== nextAction) {
      prevAction.fadeOut(0.18);
    }
    this.glbChar.activeActionKey = resolvedKey;
  }

  /**
   * Computes procedural upper-body & arm combat overlay angles for horizontal melee cleaves
   * (wind-up -> snappy alternating cleave -> follow-through) and shield blocking.
   */
  private computeCombatOverlay(combatAnim: CombatAnimSnapshot | null): {
    swingWeight: number;
    swingArmSide: 'right' | 'left';
    swingArmX: number;
    swingArmY: number;
    swingArmZ: number;
    swingElbowX: number;
    swingOffArmX: number;
    swingSpineX: number;
    swingSpineY: number;
    blockWeight: number;
    blockRecoil: number;
  } {
    const blockWeight = this.blockPoseBlend;
    const blockRecoil = combatAnim?.blockRecoil ?? 0;

    if (!combatAnim || !combatAnim.isSwinging) {
      return {
        swingWeight: 0,
        swingArmSide: 'right',
        swingArmX: 0,
        swingArmY: 0,
        swingArmZ: 1.24,
        swingElbowX: 0.24,
        swingOffArmX: 0,
        swingSpineX: 0,
        swingSpineY: 0,
        blockWeight,
        blockRecoil,
      };
    }

    const p = combatAnim.swingProgress;
    const dir = combatAnim.comboDir; // +1 = R->L forehand, -1 = L->R backhand
    const swingArmSide: 'right' | 'left' =
      combatAnim.attackHand === 'left_hand' ? 'left' : 'right';

    // Target keypoints for forehand (dir=+1) vs alternating backhand (dir=-1)
    const windArmX = dir === 1 ? 0.24 : 1.18;
    const windArmY = dir === 1 ? 0.16 : -0.48;
    const windArmZ = dir === 1 ? 0.44 : 0.62;
    const windElbow = dir === 1 ? 0.46 : 0.72;
    const windSpineY = dir === 1 ? -0.46 : 0.44;

    const endArmX = dir === 1 ? 1.36 : 0.34;
    const endArmY = dir === 1 ? -0.58 : 0.28;
    const endArmZ = dir === 1 ? 0.56 : 0.38;
    const endElbow = dir === 1 ? 0.54 : 0.44;
    const endSpineY = dir === 1 ? 0.56 : -0.50;

    let swingWeight = 1;
    let armX = windArmX;
    let armY = windArmY;
    let armZ = windArmZ;
    let elbowX = windElbow;
    let spineY = windSpineY;
    let spineX = 0.10;

    if (p < 0.28) {
      // Smooth wind-up coil
      const w = Math.sin((p / 0.28) * (Math.PI / 2));
      swingWeight = w;
      armX = windArmX;
      armY = windArmY;
      armZ = windArmZ;
      elbowX = windElbow;
      spineY = windSpineY;
      spineX = 0.06;
    } else if (p < 0.64) {
      // Snappy horizontal cleave sweep across the forward arc
      const s = easeInOutCubic((p - 0.28) / 0.36);
      swingWeight = 1;
      armX = THREE.MathUtils.lerp(windArmX, endArmX, s);
      armY = THREE.MathUtils.lerp(windArmY, endArmY, s);
      armZ = THREE.MathUtils.lerp(windArmZ, endArmZ, s);
      elbowX = THREE.MathUtils.lerp(windElbow, endElbow, s);
      spineY = THREE.MathUtils.lerp(windSpineY, endSpineY, s);
      spineX = 0.14;
    } else {
      // Brief follow-through blend back to locomotion/idle
      const f = 1 - (p - 0.64) / 0.36;
      swingWeight = Math.max(0, f * f);
      armX = endArmX;
      armY = endArmY;
      armZ = endArmZ;
      elbowX = endElbow;
      spineY = endSpineY;
      spineX = 0.08;
    }

    // Mirror yaw/roll when swinging with Left Hand only
    const sideSign = swingArmSide === 'right' ? 1 : -1;

    return {
      swingWeight,
      swingArmSide,
      swingArmX: armX,
      swingArmY: armY * sideSign,
      swingArmZ: armZ * sideSign,
      swingElbowX: elbowX,
      swingOffArmX: -0.22 * swingWeight,
      swingSpineX: spineX,
      swingSpineY: spineY * sideSign,
      blockWeight,
      blockRecoil,
    };
  }

  /**
   * Drives smooth procedural skeletal animation on Player_01_metarig when no embedded
   * AnimationClips are present, seamlessly blending idle/walk/run/jump with melee swings & shield blocks.
   */
  private applyProceduralSkeletonPose(
    moveBlend: number,
    sprintBlend: number,
    airBlend: number,
    isFlying: boolean,
    combatAnim: CombatAnimSnapshot | null,
  ): void {
    if (!this.glbChar) return;
    const { bones, wrapper } = this.glbChar;
    const combat = this.computeCombatOverlay(combatAnim);

    const breath = Math.sin(this.idleTime * 2.15);
    const swing = Math.sin(this.walkCycle);
    const legAmp = (0.48 + 0.30 * sprintBlend) * moveBlend * (1 - airBlend);
    const armAmp = (0.42 + 0.32 * sprintBlend) * moveBlend * (1 - airBlend);

    // Base locomotion arm angles (lowering T-pose arms to natural medieval stance)
    const armDownAngle = 1.24 - airBlend * 0.24 - (isFlying ? 0.14 : 0);
    const idleArmBreath = breath * 0.03 * (1 - moveBlend);

    let leftArmX = 0.06 - swing * armAmp + airBlend * 0.32;
    let leftArmY = 0;
    let leftArmZ = -(armDownAngle - idleArmBreath);
    let leftElbow =
      0.24 +
      Math.max(0, -swing * armAmp) * 0.55 +
      sprintBlend * 0.28 * moveBlend +
      airBlend * 0.25;

    let rightArmX = 0.06 + swing * armAmp + airBlend * 0.32;
    let rightArmY = 0;
    let rightArmZ = armDownAngle - idleArmBreath;
    let rightElbow =
      0.24 +
      Math.max(0, swing * armAmp) * 0.55 +
      sprintBlend * 0.28 * moveBlend +
      airBlend * 0.25;

    // Spine base angles
    const forwardLean = sprintBlend * 0.12 * moveBlend + (isFlying ? 0.22 : 0);
    const torsoTwist = swing * (0.07 + 0.05 * sprintBlend) * moveBlend * (1 - airBlend);
    let spineX = forwardLean + breath * 0.018;
    let spineY = torsoTwist;

    // 1. Blend Shield Block Pose (raises LeftHand/shield arm across chest + slight forward torso brace)
    if (combat.blockWeight > 0.001) {
      const bw = combat.blockWeight * (1 - combat.swingWeight);
      const recoil = combat.blockRecoil;

      leftArmX = THREE.MathUtils.lerp(leftArmX, 0.92 - recoil * 0.22, bw);
      leftArmY = THREE.MathUtils.lerp(leftArmY, 0.38 - recoil * 0.1, bw);
      leftArmZ = THREE.MathUtils.lerp(leftArmZ, -0.94 - recoil * 0.08, bw);
      leftElbow = THREE.MathUtils.lerp(leftElbow, 1.15 - recoil * 0.15, bw);

      // Keep weapon arm poised slightly back & ready while blocking
      rightArmX = THREE.MathUtils.lerp(rightArmX, 0.18, bw);
      rightArmZ = THREE.MathUtils.lerp(rightArmZ, 1.06, bw);
      rightElbow = THREE.MathUtils.lerp(rightElbow, 0.42, bw);

      spineX = THREE.MathUtils.lerp(spineX, 0.16 - recoil * 0.18, bw);
      spineY = THREE.MathUtils.lerp(spineY, -0.24 + recoil * 0.14, bw);
    }

    // 2. Blend Melee Swing Pose (wind-up -> snappy horizontal cleave -> follow-through)
    if (combat.swingWeight > 0.001) {
      const sw = combat.swingWeight;
      if (combat.swingArmSide === 'right') {
        rightArmX = THREE.MathUtils.lerp(rightArmX, combat.swingArmX, sw);
        rightArmY = THREE.MathUtils.lerp(rightArmY, combat.swingArmY, sw);
        rightArmZ = THREE.MathUtils.lerp(rightArmZ, combat.swingArmZ, sw);
        rightElbow = THREE.MathUtils.lerp(rightElbow, combat.swingElbowX, sw);
        leftArmX = THREE.MathUtils.lerp(leftArmX, leftArmX + combat.swingOffArmX, sw);
      } else {
        leftArmX = THREE.MathUtils.lerp(leftArmX, combat.swingArmX, sw);
        leftArmY = THREE.MathUtils.lerp(leftArmY, combat.swingArmY, sw);
        leftArmZ = THREE.MathUtils.lerp(leftArmZ, combat.swingArmZ, sw);
        leftElbow = THREE.MathUtils.lerp(leftElbow, combat.swingElbowX, sw);
        rightArmX = THREE.MathUtils.lerp(rightArmX, rightArmX + combat.swingOffArmX, sw);
      }
      spineX = THREE.MathUtils.lerp(spineX, combat.swingSpineX, sw);
      spineY = THREE.MathUtils.lerp(spineY, combat.swingSpineY, sw);
    }

    // Apply upper-body & arm rotations (with graceful fallback to wrapper pivot if arm bones missing)
    const hasArmBones = Boolean(bones.rightUpperArm || bones.leftUpperArm);
    if (hasArmBones) {
      this.setBoneLocalEuler(bones.leftUpperArm, leftArmX, leftArmY, leftArmZ, 'ZXY');
      this.setBoneLocalEuler(bones.rightUpperArm, rightArmX, rightArmY, rightArmZ, 'ZXY');
      this.setBoneLocalEuler(bones.leftForearm, leftElbow, 0, -0.32 * combat.blockWeight * (1 - combat.swingWeight), 'XYZ');
      this.setBoneLocalEuler(bones.rightForearm, rightElbow, 0, 0, 'XYZ');
      this.setBoneLocalEuler(bones.leftHand, 0.04, 0, 0, 'XYZ');
      this.setBoneLocalEuler(bones.rightHand, 0.04, 0, 0, 'XYZ');
      wrapper.rotation.set(0, 0, 0);
    } else {
      // Fallback: upper-body/mesh pivot twist & lean when arm bones are absent
      wrapper.rotation.y = combat.swingSpineY * combat.swingWeight - 0.18 * combat.blockWeight;
      wrapper.rotation.x = 0.1 * combat.blockWeight + 0.08 * combat.swingWeight;
    }

    // Legs: unchanged stride & jump animation so player can move freely while swinging or blocking!
    const leftThighX = -swing * legAmp - airBlend * (isFlying ? -0.18 : 0.34);
    const rightThighX = swing * legAmp - airBlend * (isFlying ? 0.22 : -0.18);
    this.setBoneLocalEuler(bones.leftThigh, leftThighX, 0, 0, 'XYZ');
    this.setBoneLocalEuler(bones.rightThigh, rightThighX, 0, 0, 'XYZ');

    const leftKnee =
      Math.max(0, Math.sin(this.walkCycle + 0.9)) * (0.45 + 0.35 * sprintBlend) * moveBlend * (1 - airBlend) +
      airBlend * (isFlying ? 0.25 : 0.55);
    const rightKnee =
      Math.max(0, Math.sin(this.walkCycle + Math.PI + 0.9)) * (0.45 + 0.35 * sprintBlend) * moveBlend * (1 - airBlend) +
      airBlend * (isFlying ? 0.32 : 0.32);
    this.setBoneLocalEuler(bones.leftShin, leftKnee, 0, 0, 'XYZ');
    this.setBoneLocalEuler(bones.rightShin, rightKnee, 0, 0, 'XYZ');

    this.setBoneLocalEuler(bones.leftFoot, -leftKnee * 0.35, 0, 0, 'XYZ');
    this.setBoneLocalEuler(bones.rightFoot, -rightKnee * 0.35, 0, 0, 'XYZ');

    // Spine & head counter-stabilization (keeps head looking forward toward the fight!)
    this.setBoneLocalEuler(bones.spineMid, spineX, spineY, 0, 'XYZ');
    this.setBoneLocalEuler(bones.chest, breath * 0.014, spineY * 0.35, 0, 'XYZ');
    this.setBoneLocalEuler(bones.head, -spineX * 0.5 - breath * 0.012, -spineY * 0.65, 0, 'XYZ');

    const strideBob = Math.abs(Math.sin(this.walkCycle)) * (0.042 + 0.025 * sprintBlend) * moveBlend * (1 - airBlend);
    const idleBob = (breath * 0.5 + 0.5) * 0.008 * (1 - moveBlend) * (1 - airBlend);
    wrapper.position.y = strideBob + idleBob;
  }

  /**
   * Additive procedural swing/block override layered cleanly on top of THREE.AnimationMixer
   * whenever an imported GLB includes embedded idle/walk/run AnimationClips.
   */
  private applyAdditiveCombatOverlayOnMixer(combatAnim: CombatAnimSnapshot | null): void {
    if (!this.glbChar) return;
    const combat = this.computeCombatOverlay(combatAnim);
    const { bones, wrapper } = this.glbChar;

    const hasOverlay = combat.swingWeight > 0.001 || combat.blockWeight > 0.001;
    if (!hasOverlay) {
      wrapper.rotation.set(0, 0, 0);
      return;
    }

    if (bones.rightUpperArm || bones.leftUpperArm || bones.spineMid) {
      if (combat.blockWeight > 0.001) {
        const bw = combat.blockWeight * (1 - combat.swingWeight);
        this.addBoneLocalEuler(bones.leftUpperArm, 0.72 * bw, 0.3 * bw, 0.25 * bw, 'ZXY');
        this.addBoneLocalEuler(bones.leftForearm, 0.85 * bw, 0, 0, 'XYZ');
        this.addBoneLocalEuler(bones.spineMid, (0.14 - combat.blockRecoil * 0.16) * bw, -0.2 * bw, 0, 'XYZ');
      }
      if (combat.swingWeight > 0.001) {
        const sw = combat.swingWeight;
        const armBone = combat.swingArmSide === 'right' ? bones.rightUpperArm : bones.leftUpperArm;
        const foreBone = combat.swingArmSide === 'right' ? bones.rightForearm : bones.leftForearm;
        this.addBoneLocalEuler(armBone, combat.swingArmX * 0.65 * sw, combat.swingArmY * sw, 0, 'ZXY');
        this.addBoneLocalEuler(foreBone, combat.swingElbowX * 0.5 * sw, 0, 0, 'XYZ');
        this.addBoneLocalEuler(bones.spineMid, combat.swingSpineX * sw, combat.swingSpineY * sw, 0, 'XYZ');
      }
      wrapper.rotation.set(0, 0, 0);
    } else {
      wrapper.rotation.y = combat.swingSpineY * combat.swingWeight - 0.18 * combat.blockWeight;
      wrapper.rotation.x = 0.1 * combat.blockWeight + 0.08 * combat.swingWeight;
    }
  }

  private updateCharacterVisuals(
    dt: number,
    moveSpeed: number,
    isSprinting: boolean,
    isFlying: boolean,
    combatAnim: CombatAnimSnapshot | null,
  ): void {
    const isMoving = moveSpeed > 0.1;
    const isAirborne = isFlying || !this.isGrounded;
    const frozen = Boolean(combatAnim?.hitstopActive);
    const animDt = frozen ? 0 : dt;

    this.idleTime += animDt;
    if (isMoving && !isAirborne) {
      const cycleRate = isSprinting ? 13.4 : 9.2;
      this.walkCycle += animDt * cycleRate;
    }

    const blendRate = Math.min(1, dt * 11);
    this.moveBlend += ((isMoving ? 1 : 0) - this.moveBlend) * blendRate;
    this.sprintBlend += ((isSprinting && isMoving ? 1 : 0) - this.sprintBlend) * blendRate;
    this.airBlend += ((isAirborne ? 1 : 0) - this.airBlend) * blendRate;

    const targetBlock = combatAnim?.isBlocking ? 1 : 0;
    const blockRate = Math.min(1, dt * (targetBlock > 0.5 ? 15 : 11));
    this.blockPoseBlend += (targetBlock - this.blockPoseBlend) * blockRate;

    if (this.glbChar) {
      if (this.glbChar.mixer) {
        if (isAirborne) {
          this.transitionMixerAction('jump', 1.0);
        } else if (isMoving && isSprinting) {
          this.transitionMixerAction('run', 1.15);
        } else if (isMoving) {
          this.transitionMixerAction('walk', 1.0);
        } else {
          this.transitionMixerAction('idle', 1.0);
        }
        this.glbChar.mixer.update(animDt);
        this.glbChar.wrapper.position.y = 0;
        this.applyAdditiveCombatOverlayOnMixer(combatAnim);
      } else if (this.glbChar.hasSkeleton) {
        this.applyProceduralSkeletonPose(
          this.moveBlend,
          this.sprintBlend,
          this.airBlend,
          isFlying,
          combatAnim,
        );
      } else {
        // Unrigged GLB fallback: subtle breathing, bobbing + upper-body twist on swing/block
        const combat = this.computeCombatOverlay(combatAnim);
        const breath = Math.sin(this.idleTime * 2.2);
        const bob = Math.abs(Math.sin(this.walkCycle)) * 0.055 * this.moveBlend * (1 - this.airBlend);
        this.glbChar.wrapper.position.y = bob + (breath * 0.5 + 0.5) * 0.01 * (1 - this.moveBlend);
        this.glbChar.wrapper.rotation.y =
          combat.swingSpineY * combat.swingWeight - 0.2 * combat.blockWeight;
        this.glbChar.wrapper.rotation.x =
          0.12 * combat.blockWeight + 0.08 * combat.swingWeight;
        this.glbChar.wrapper.rotation.z =
          Math.sin(this.walkCycle) * 0.035 * this.moveBlend * (1 - this.airBlend);
      }
      return;
    }

    // Procedural fallback rig animation (while player_01.glb loads or if unavailable)
    const combat = this.computeCombatOverlay(combatAnim);
    if (isFlying) {
      this.rig.leftLeg.rotation.x = 0.22;
      this.rig.rightLeg.rotation.x = -0.18;
      this.rig.leftArm.rotation.x = -0.25;
      this.rig.rightArm.rotation.x = 0.25;
      this.rig.cloak.rotation.x = 0.42;
      this.rig.body.position.y = 0;
    } else if (!this.isGrounded) {
      this.rig.leftLeg.rotation.x = 0.45;
      this.rig.rightLeg.rotation.x = -0.35;
      this.rig.leftArm.rotation.x = -0.55;
      this.rig.rightArm.rotation.x = 0.45;
      this.rig.body.position.y = 0;
    } else if (isMoving) {
      const swing = Math.sin(this.walkCycle) * (isSprinting ? 0.78 : 0.54);
      this.rig.leftLeg.rotation.x = swing;
      this.rig.rightLeg.rotation.x = -swing;
      this.rig.leftArm.rotation.x = -swing * 0.85;
      this.rig.rightArm.rotation.x = swing * 0.85;
      this.rig.body.position.y = Math.abs(Math.sin(this.walkCycle)) * 0.08;
      this.rig.cloak.rotation.x = isSprinting ? 0.34 : 0.16;
    } else {
      const relax = Math.min(1, dt * 10);
      this.rig.leftLeg.rotation.x *= 1 - relax;
      this.rig.rightLeg.rotation.x *= 1 - relax;
      this.rig.leftArm.rotation.x *= 1 - relax;
      this.rig.rightArm.rotation.x *= 1 - relax;
      this.rig.body.position.y *= 1 - relax;
      this.rig.cloak.rotation.x *= 1 - relax;
    }

    // Apply swing / block override on fallback procedural rig too
    this.rig.body.rotation.y = combat.swingSpineY * combat.swingWeight - 0.18 * combat.blockWeight;
    if (combat.blockWeight > 0.05) {
      this.rig.leftArm.rotation.x = THREE.MathUtils.lerp(this.rig.leftArm.rotation.x, -1.1, combat.blockWeight);
    }
    if (combat.swingWeight > 0.05) {
      this.rig.rightArm.rotation.x = THREE.MathUtils.lerp(
        this.rig.rightArm.rotation.x,
        -1.35 * combat.swingWeight,
        combat.swingWeight,
      );
    }
  }

  setInputLocked(locked: boolean): void {
    this.lockedInput = locked;
    if (locked) {
      this.keys.clear();
      this.isRightDragging = false;
      this.isRightMouseDown = false;
      this.rightDragMoved = false;
      this.pendingAttackTrigger = false;
    }
  }

  setCombatEnabled(enabled: boolean): void {
    this.combatEnabled = enabled;
    if (!enabled) {
      this.pendingAttackTrigger = false;
      this.isRightMouseDown = false;
      this.rightDragMoved = false;
    }
  }

  setClickToLockEnabled(enabled: boolean): void {
    this.clickToLockEnabled = enabled;
    if (!enabled && document.pointerLockElement === this.domElement) {
      document.exitPointerLock?.();
    }
  }

  setScrollZoomEnabled(enabled: boolean): void {
    this.scrollZoomEnabled = enabled;
  }

  setFlyMode(enabled: boolean): void {
    if (this.flyMode === enabled) return;
    this.flyMode = enabled;
    this.velocityY = 0;
    if (!enabled) {
      const groundY = getWalkableHeight(this.position.x, this.position.z, this.layout);
      if (this.position.y < groundY) {
        this.position.y = groundY;
      }
      this.isGrounded = this.position.y <= groundY + 0.08;
    }
  }

  isFlyMode(): boolean {
    return this.flyMode;
  }

  toggleFlyMode(): boolean {
    this.setFlyMode(!this.flyMode);
    return this.flyMode;
  }

  dispose(): void {
    this.disposed = true;
    this.glbChar?.mixer?.stopAllAction();
    for (const fn of this.cleanupFns) fn();
    this.cleanupFns.length = 0;
  }

  setLayout(layout: WorldLayout): void {
    this.layout = layout;
  }

  teleport(x: number, z: number): void {
    const b = this.layout.meta.bounds;
    const margin = 4.5;
    const cx = THREE.MathUtils.clamp(x, b.minX + margin, b.maxX - margin);
    const cz = THREE.MathUtils.clamp(z, b.minZ + margin, b.maxZ - margin);
    const groundY = getWalkableHeight(cx, cz, this.layout);
    this.position.set(cx, this.flyMode ? Math.max(groundY + 4, this.position.y) : groundY, cz);
    this.velocityY = 0;
    this.isGrounded = !this.flyMode;
    this.rig.root.position.copy(this.position);
  }

  setFacing(facing: 'north' | 'south' | 'east' | 'west'): void {
    switch (facing) {
      case 'north':
        this.cameraYaw = 0;
        this.facingYaw = Math.PI;
        break;
      case 'south':
        this.cameraYaw = Math.PI;
        this.facingYaw = 0;
        break;
      case 'east':
        this.cameraYaw = -Math.PI / 2;
        this.facingYaw = Math.PI / 2;
        break;
      case 'west':
        this.cameraYaw = Math.PI / 2;
        this.facingYaw = -Math.PI / 2;
        break;
    }
    this.rig.root.rotation.y = this.facingYaw;
  }

  restoreAllVitals(): void {
    this.vitals.hp = this.vitals.maxHp;
    this.vitals.stamina = this.vitals.maxStamina;
    this.vitals.mana = this.vitals.maxMana;
  }

  isPointerLocked(): boolean {
    return document.pointerLockElement === this.domElement;
  }

  private bindEvents(): void {
    const onKeyDown = (e: KeyboardEvent) => {
      if (this.lockedInput) return;
      if (e.repeat && e.code === 'Space') return;
      this.keys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };
    const onBlur = () => {
      this.keys.clear();
      this.isRightDragging = false;
      this.isRightMouseDown = false;
      this.rightDragMoved = false;
      this.pendingAttackTrigger = false;
    };
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 2) {
        this.isRightDragging = true;
        this.isRightMouseDown = true;
        this.rightDragMoved = false;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      } else if (e.button === 0) {
        // Trigger melee swing when clicking the game canvas during active gameplay
        if (
          this.combatEnabled &&
          !this.lockedInput &&
          !this.flyMode &&
          e.target === this.domElement
        ) {
          this.pendingAttackTrigger = true;
        }
        if (
          this.clickToLockEnabled &&
          !this.lockedInput &&
          document.pointerLockElement !== this.domElement
        ) {
          this.domElement.requestPointerLock?.();
        }
      }
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 2) {
        this.isRightDragging = false;
        this.isRightMouseDown = false;
        this.rightDragMoved = false;
      }
    };
    const onMouseMove = (e: MouseEvent) => {
      const sensitivity = 0.0042;
      if (document.pointerLockElement === this.domElement) {
        this.cameraYaw -= e.movementX * sensitivity;
        this.cameraPitch = THREE.MathUtils.clamp(
          this.cameraPitch + e.movementY * sensitivity,
          -0.38,
          1.25,
        );
      } else if (this.isRightDragging) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        if (Math.hypot(dx, dy) > 2) {
          this.rightDragMoved = true;
        }
        this.cameraYaw -= dx * sensitivity * 1.15;
        this.cameraPitch = THREE.MathUtils.clamp(
          this.cameraPitch + dy * sensitivity * 1.15,
          -0.38,
          1.25,
        );
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (!this.scrollZoomEnabled) return;
      e.preventDefault();
      this.targetCameraDist = THREE.MathUtils.clamp(
        this.targetCameraDist + e.deltaY * 0.005,
        2.6,
        20.0,
      );
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    this.domElement.addEventListener('contextmenu', onContextMenu);
    this.domElement.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    this.domElement.addEventListener('wheel', onWheel, { passive: false });

    this.cleanupFns.push(
      () => window.removeEventListener('keydown', onKeyDown),
      () => window.removeEventListener('keyup', onKeyUp),
      () => window.removeEventListener('blur', onBlur),
      () => this.domElement.removeEventListener('contextmenu', onContextMenu),
      () => this.domElement.removeEventListener('mousedown', onMouseDown),
      () => window.removeEventListener('mouseup', onMouseUp),
      () => window.removeEventListener('mousemove', onMouseMove),
      () => this.domElement.removeEventListener('wheel', onWheel),
    );
  }

  update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    colliders: Collider[],
    cameraOccluders: THREE.Object3D[],
    combat?: CombatSystem,
    enemies?: readonly CombatEnemy[],
  ): void {
    if (this.menuPreviewMode !== 'none') {
      combat?.setBlocking(false);
      this.pendingAttackTrigger = false;

      if (this.menuPreviewMode === 'title') {
        // Main Menu scenic sunlit orbit around Idlewood Crossroads & Idlewood Inn
        this.menuOrbitAngle += dt * 0.14;
        const center = new THREE.Vector3(-4, 2.6, -5);
        const radius = 24;
        const camPos = new THREE.Vector3(
          center.x + Math.cos(this.menuOrbitAngle) * radius,
          9.2,
          center.z + Math.sin(this.menuOrbitAngle) * radius,
        );
        camera.position.lerp(camPos, Math.min(1, dt * 3));
        camera.lookAt(center);
      }
      // In 'create' mode, CharacterCreatorStudio renders its own isolated studio scene & camera
      return;
    }

    const prevX = this.position.x;
    const prevZ = this.position.z;

    let moveForward = 0;
    let moveRight = 0;
    if (!this.lockedInput) {
      if (keybindManager.isActionPressed('moveForward', this.keys) || this.keys.has('ArrowUp')) {
        moveForward += 1;
      }
      if (keybindManager.isActionPressed('moveBack', this.keys) || this.keys.has('ArrowDown')) {
        moveForward -= 1;
      }
      if (keybindManager.isActionPressed('moveRight', this.keys) || this.keys.has('ArrowRight')) {
        moveRight += 1;
      }
      if (keybindManager.isActionPressed('moveLeft', this.keys) || this.keys.has('ArrowLeft')) {
        moveRight -= 1;
      }
    }

    const hasMove = moveForward !== 0 || moveRight !== 0;

    if (this.flyMode) {
      combat?.setBlocking(false);
      this.pendingAttackTrigger = false;

      const boost = !this.lockedInput && keybindManager.isActionPressed('sprint', this.keys);
      const speed = boost ? FLY_BOOST_SPEED : FLY_SPEED;

      const lookFwd = new THREE.Vector3();
      camera.getWorldDirection(lookFwd);
      if (lookFwd.lengthSq() < 1e-4) {
        lookFwd.set(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw));
      } else {
        lookFwd.normalize();
      }
      const rightVec = new THREE.Vector3(Math.cos(this.cameraYaw), 0, -Math.sin(this.cameraYaw));

      const vel = new THREE.Vector3();
      if (hasMove) {
        vel.addScaledVector(lookFwd, moveForward);
        vel.addScaledVector(rightVec, moveRight);
      }
      if (!this.lockedInput) {
        if (keybindManager.isActionPressed('jump', this.keys) || this.keys.has('Space')) {
          vel.y += 1;
        }
        if (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('KeyQ')) {
          vel.y -= 1;
        }
      }

      if (vel.lengthSq() > 1e-4) {
        vel.normalize().multiplyScalar(speed * dt);
        this.position.add(vel);

        if (Math.hypot(vel.x, vel.z) > 1e-4) {
          const targetYaw = Math.atan2(vel.x, vel.z);
          const diff = Math.atan2(
            Math.sin(targetYaw - this.facingYaw),
            Math.cos(targetYaw - this.facingYaw),
          );
          this.facingYaw += diff * Math.min(1, dt * 10);
        }
      }

      const b = this.layout.meta.bounds;
      this.position.x = THREE.MathUtils.clamp(this.position.x, b.minX, b.maxX);
      this.position.z = THREE.MathUtils.clamp(this.position.z, b.minZ, b.maxZ);
      this.position.y = THREE.MathUtils.clamp(this.position.y, -2.0, 95.0);

      this.rig.root.position.copy(this.position);
      this.rig.root.rotation.y = this.facingYaw;
      this.updateCharacterVisuals(dt, hasMove ? speed : 0, boost, true, null);

      this.updateCamera(dt, camera, [], true);
      return;
    }

    // Combat input: Block (Hold F or Hold RMB in pointer-lock / stationary unlocked RMB) & LMB Swing
    const blockKeyHeld = !this.lockedInput && keybindManager.isActionPressed('block', this.keys);
    const rmbBlockHeld = this.isRightMouseDown && (this.isPointerLocked() || !this.rightDragMoved);
    const wantsBlock = this.combatEnabled && !this.lockedInput && (blockKeyHeld || rmbBlockHeld);
    combat?.setBlocking(wantsBlock);

    // Camera forward yaw for free-aim melee direction when attacking/blocking from standstill
    const camAimYaw = Math.atan2(-Math.sin(this.cameraYaw), -Math.cos(this.cameraYaw));

    if (this.pendingAttackTrigger) {
      this.pendingAttackTrigger = false;
      if (combat && enemies && this.combatEnabled && !this.lockedInput) {
        // Align character toward camera look direction when initiating a free-aim swing
        if (!hasMove) {
          this.facingYaw = camAimYaw;
        }
        const res = combat.tryStartAttack(this.position, this.facingYaw, this.vitals, enemies);
        if (res.started) {
          this.staminaRegenDelay = 0.72;
        }
      }
    }

    const combatAnim = combat ? combat.getAnimSnapshot() : null;
    const isBlockingNow = Boolean(combatAnim?.isBlocking);
    const isSwingingNow = Boolean(combatAnim?.isSwinging);

    // Subtle soft-aim turn nudge during swing wind-up toward closest enemy in forward arc
    const softAimYaw = combat?.getSoftAimTargetYaw() ?? null;
    if (softAimYaw !== null) {
      const diff = Math.atan2(
        Math.sin(softAimYaw - this.facingYaw),
        Math.cos(softAimYaw - this.facingYaw),
      );
      this.facingYaw += diff * Math.min(1, dt * 10);
    } else if (isBlockingNow && !hasMove) {
      // Face shield smoothly toward camera look direction when bracing in place
      const diff = Math.atan2(
        Math.sin(camAimYaw - this.facingYaw),
        Math.cos(camAimYaw - this.facingYaw),
      );
      this.facingYaw += diff * Math.min(1, dt * 12);
    }

    // Standard grounded third-person traversal
    const wantsSprint =
      !this.lockedInput &&
      !isBlockingNow &&
      !isSwingingNow &&
      keybindManager.isActionPressed('sprint', this.keys) &&
      hasMove &&
      this.vitals.stamina > 1.5;

    if (wantsSprint) {
      this.vitals.stamina = Math.max(0, this.vitals.stamina - 22 * dt);
      this.staminaRegenDelay = 0.55;
    } else {
      if (this.staminaRegenDelay > 0) {
        this.staminaRegenDelay = Math.max(0, this.staminaRegenDelay - dt);
      } else {
        const regenRate = isBlockingNow ? 6.5 : 18;
        this.vitals.stamina = Math.min(this.vitals.maxStamina, this.vitals.stamina + regenRate * dt);
      }
    }

    this.vitals.mana = Math.min(this.vitals.maxMana, this.vitals.mana + 2.5 * dt);

    const baseSpeed = wantsSprint ? SPRINT_SPEED : WALK_SPEED;
    const speed = isBlockingNow ? baseSpeed * 0.65 : isSwingingNow ? baseSpeed * 0.78 : baseSpeed;
    let moveMag = 0;

    if (hasMove) {
      const len = Math.hypot(moveForward, moveRight);
      const nf = moveForward / len;
      const nr = moveRight / len;

      const fwdX = -Math.sin(this.cameraYaw);
      const fwdZ = -Math.cos(this.cameraYaw);
      const rightX = Math.cos(this.cameraYaw);
      const rightZ = -Math.sin(this.cameraYaw);

      const dirX = fwdX * nf + rightX * nr;
      const dirZ = fwdZ * nf + rightZ * nr;

      this.position.x += dirX * speed * dt;
      this.position.z += dirZ * speed * dt;
      moveMag = speed;

      // While blocking, keep shield pointed toward camera aim; otherwise face movement direction
      if (isBlockingNow) {
        const diff = Math.atan2(
          Math.sin(camAimYaw - this.facingYaw),
          Math.cos(camAimYaw - this.facingYaw),
        );
        this.facingYaw += diff * Math.min(1, dt * 12);
      } else if (softAimYaw === null) {
        const targetYaw = Math.atan2(dirX, dirZ);
        const diff = Math.atan2(
          Math.sin(targetYaw - this.facingYaw),
          Math.cos(targetYaw - this.facingYaw),
        );
        this.facingYaw += diff * Math.min(1, dt * 13);
      }
    }

    // Apply any queued pushback/recoil from blocking or taking a hit
    if (combat && combat.consumePlayerPush(this.tmpPush)) {
      this.position.x += this.tmpPush.x;
      this.position.z += this.tmpPush.z;
    }

    // Jump & gravity
    if (
      !this.lockedInput &&
      keybindManager.isActionPressed('jump', this.keys) &&
      this.isGrounded &&
      this.vitals.stamina >= 6
    ) {
      this.velocityY = JUMP_SPEED;
      this.isGrounded = false;
      this.vitals.stamina = Math.max(0, this.vitals.stamina - 7);
      this.staminaRegenDelay = 0.45;
    }

    // Collision & world bounds resolution
    this.resolveCollisions(colliders);

    if (isDeepWater(this.position.x, this.position.z, this.layout)) {
      this.position.x = prevX;
      this.position.z = prevZ;
    }

    const b = this.layout.meta.bounds;
    const margin = 4.5;
    this.position.x = THREE.MathUtils.clamp(this.position.x, b.minX + margin, b.maxX - margin);
    this.position.z = THREE.MathUtils.clamp(this.position.z, b.minZ + margin, b.maxZ - margin);

    const groundY = getWalkableHeight(this.position.x, this.position.z, this.layout, this.position.y);
    if (!this.isGrounded || this.position.y > groundY + 0.36) {
      this.velocityY += GRAVITY * dt;
      this.position.y += this.velocityY * dt;
      if (this.position.y <= groundY) {
        this.position.y = groundY;
        this.velocityY = 0;
        this.isGrounded = true;
      }
    } else {
      this.position.y = groundY;
      this.velocityY = 0;
      this.isGrounded = true;
    }

    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.facingYaw;
    this.updateCharacterVisuals(dt, moveMag, wantsSprint, false, combatAnim);

    this.updateCamera(dt, camera, cameraOccluders, false);
  }

  private updateCamera(
    dt: number,
    camera: THREE.PerspectiveCamera,
    cameraOccluders: THREE.Object3D[],
    isFlying: boolean,
  ): void {
    const desiredDist = THREE.MathUtils.clamp(this.targetCameraDist, 2.6, isFlying ? 20.0 : 14.5);
    this.cameraDist += (desiredDist - this.cameraDist) * Math.min(1, dt * 10);

    const shoulderRight = 0.52;
    const rightX = Math.cos(this.cameraYaw);
    const rightZ = -Math.sin(this.cameraYaw);

    const pivot = new THREE.Vector3(
      this.position.x + rightX * shoulderRight,
      this.position.y + 1.56,
      this.position.z + rightZ * shoulderRight,
    );

    const horizDist = Math.cos(this.cameraPitch) * this.cameraDist;
    const camTargetPos = new THREE.Vector3(
      pivot.x + Math.sin(this.cameraYaw) * horizDist,
      pivot.y + Math.sin(this.cameraPitch) * this.cameraDist,
      pivot.z + Math.cos(this.cameraYaw) * horizDist,
    );

    if (!isFlying && cameraOccluders.length > 0) {
      const rayOrigin = new THREE.Vector3(this.position.x, this.position.y + 1.56, this.position.z);
      const rayDir = camTargetPos.clone().sub(rayOrigin);
      const maxLen = rayDir.length();
      if (maxLen > 0.1) {
        rayDir.divideScalar(maxLen);
        this.camRaycaster.set(rayOrigin, rayDir);
        this.camRaycaster.near = 0.15;
        this.camRaycaster.far = maxLen;
        const hits = this.camRaycaster.intersectObjects(cameraOccluders, true);
        if (hits.length > 0) {
          const safeDist = Math.max(1.25, hits[0].distance - 0.35);
          camTargetPos.copy(rayOrigin).addScaledVector(rayDir, safeDist);
        }
      }
    }

    if (!isFlying) {
      const terrainAtCam = getWalkableHeight(camTargetPos.x, camTargetPos.z, this.layout);
      camTargetPos.y = Math.max(camTargetPos.y, terrainAtCam + 0.6);
    }

    const lookTarget = new THREE.Vector3(
      pivot.x - Math.sin(this.cameraYaw) * 1.4,
      pivot.y + 0.08,
      pivot.z - Math.cos(this.cameraYaw) * 1.4,
    );

    if (!this.cameraInitialized) {
      this.currentCamPos.copy(camTargetPos);
      this.currentLookAt.copy(lookTarget);
      this.cameraInitialized = true;
    } else {
      const followAlpha = Math.min(1, dt * 15);
      this.currentCamPos.lerp(camTargetPos, followAlpha);
      this.currentLookAt.lerp(lookTarget, followAlpha);
    }

    camera.position.copy(this.currentCamPos);

    // Subtle damped combat camera shake on impact/block/parry
    if (this.cameraShake > 0.001) {
      const amp = this.cameraShake;
      camera.position.x += (Math.random() - 0.5) * amp;
      camera.position.y += (Math.random() - 0.5) * amp * 0.7;
      this.cameraShake = Math.max(0, this.cameraShake - dt * 0.85);
    }

    camera.lookAt(this.currentLookAt);
  }

  private resolveCollisions(colliders: Collider[]): void {
    for (const col of colliders) {
      if (col.enabled === false) continue;

      if (col.kind === 'circle') {
        const dx = this.position.x - col.x;
        const dz = this.position.z - col.z;
        const minDist = col.radius + PLAYER_RADIUS;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDist * minDist && distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = minDist - dist;
          this.position.x += (dx / dist) * push;
          this.position.z += (dz / dist) * push;
        }
      } else {
        const dx = this.position.x - col.x;
        const dz = this.position.z - col.z;
        const cos = Math.cos(col.rotationY);
        const sin = Math.sin(col.rotationY);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;

        const cx = THREE.MathUtils.clamp(lx, -col.hx, col.hx);
        const cz = THREE.MathUtils.clamp(lz, -col.hz, col.hz);
        const diffX = lx - cx;
        const diffZ = lz - cz;
        const distSq = diffX * diffX + diffZ * diffZ;

        if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
          let pushLX = 0;
          let pushLZ = 0;
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const push = PLAYER_RADIUS - dist;
            pushLX = (diffX / dist) * push;
            pushLZ = (diffZ / dist) * push;
          } else {
            const ox = col.hx - Math.abs(lx) + PLAYER_RADIUS;
            const oz = col.hz - Math.abs(lz) + PLAYER_RADIUS;
            if (ox < oz) {
              pushLX = lx >= 0 ? ox : -ox;
            } else {
              pushLZ = lz >= 0 ? oz : -oz;
            }
          }
          this.position.x += pushLX * cos + pushLZ * sin;
          this.position.z += -pushLX * sin + pushLZ * cos;
        }
      }
    }
  }
}
