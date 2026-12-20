import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DEFAULT_APPEARANCE, type CharacterAppearance } from '../systems/saveSystem.ts';
import { PLAYER_TARGET_HEIGHT } from '../world/assets.ts';
import { getPbrMaterials } from '../world/textures.ts';
import { applyPlayerModelAppearance, type EquippedSlotVisibility } from './playerEquipment.ts';

const STUDIO_EMPTY_SLOTS: EquippedSlotVisibility = {
  hasBack: false,
  hasShoulders: false,
  hasBelt: false,
  hasChest: false,
  hasHands: false,
};

/**
 * Isolated, well-lit 3D Character Creator Studio scene.
 * Completely separated from the live Idlewood world scene so active world players
 * never see someone in Character Creation, and the creator never sees world players.
 * Manual rotation only (click-and-drag or Front/Back/Left/Right buttons — zero auto-spin).
 */
export class CharacterCreatorStudio {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private readonly characterPivot: THREE.Group;
  private modelRoot: THREE.Object3D | null = null;
  private appearance: CharacterAppearance = { ...DEFAULT_APPEARANCE };
  private yaw = 0.12;
  private targetYaw = 0.12;
  private idleTime = 0;
  private disposed = false;

  // Rigify bone references for natural relaxed standing pose + subtle idle breathing
  private spineMidBone: THREE.Object3D | null = null;
  private chestBone: THREE.Object3D | null = null;
  private headBone: THREE.Object3D | null = null;
  private leftUpperArm: THREE.Object3D | null = null;
  private rightUpperArm: THREE.Object3D | null = null;
  private leftForearm: THREE.Object3D | null = null;
  private rightForearm: THREE.Object3D | null = null;
  private readonly restQuats = new Map<THREE.Object3D, THREE.Quaternion>();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpQuat = new THREE.Quaternion();

  constructor(aspect: number) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1f1914');
    this.scene.fog = new THREE.Fog('#1b1611', 9, 22);

    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 40);
    // Offset slightly left so character frames cleanly on the right side beside the creation panel
    this.camera.position.set(-0.68, 1.24, 3.25);
    this.camera.lookAt(-0.55, 0.96, 0);

    // Balanced 3-point medieval studio lighting (key + fill + rim + warm hemisphere)
    const hemi = new THREE.HemisphereLight('#f6ecdc', '#524538', 0.92);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff4df', 2.25);
    keyLight.position.set(2.8, 4.4, 3.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    keyLight.shadow.camera.left = -2.2;
    keyLight.shadow.camera.right = 2.2;
    keyLight.shadow.camera.top = 2.6;
    keyLight.shadow.camera.bottom = -0.6;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#dce9fa', 1.15);
    fillLight.position.set(-3.6, 2.5, 3.2);
    this.scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#ffd28c', 1.25);
    rimLight.position.set(-1.6, 3.4, -3.5);
    this.scene.add(rimLight);

    // Handcrafted faceted stone plinth & warm burlap mat (matching docs/art-style.md)
    const pbr = getPbrMaterials();
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.08, 1.22, 0.24, 12),
      pbr.roughStone,
    );
    plinth.position.y = -0.12;
    plinth.receiveShadow = true;
    this.scene.add(plinth);

    const rimRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.1, 0.032, 6, 12),
      pbr.coolForgedIron,
    );
    rimRing.rotation.x = Math.PI / 2;
    rimRing.position.y = -0.01;
    this.scene.add(rimRing);

    const matDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.84, 0.86, 0.02, 12),
      pbr.burlapLinen,
    );
    matDisc.position.y = -0.005;
    matDisc.receiveShadow = true;
    this.scene.add(matDisc);

    // Subtle dark timber floor expanse underneath
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(10, 16),
      pbr.timberDark,
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.24;
    floor.receiveShadow = true;
    this.scene.add(floor);

    this.characterPivot = new THREE.Group();
    this.characterPivot.name = 'studio_character_pivot';
    this.characterPivot.rotation.y = this.yaw;
    this.scene.add(this.characterPivot);

    this.loadPreviewModel();
  }

  private loadPreviewModel(): void {
    const loader = new GLTFLoader();
    loader.load(
      '/models/player_01.glb',
      (gltf: GLTF) => {
        if (this.disposed) return;

        const model = gltf.scene;
        model.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.castShadow = true;
            child.receiveShadow = true;
            child.frustumCulled = false;
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            const cloned = mats.map((m) => (m instanceof THREE.MeshStandardMaterial ? m.clone() : m));
            child.material = Array.isArray(child.material) ? cloned : cloned[0];
          }
        });

        model.position.set(0, 0, 0);
        model.rotation.set(0, 0, 0);
        model.scale.set(1, 1, 1);
        model.updateMatrixWorld(true);

        const rawBox = new THREE.Box3().setFromObject(model);
        const rawSize = new THREE.Vector3();
        rawBox.getSize(rawSize);
        const scaleFactor = PLAYER_TARGET_HEIGHT / Math.max(rawSize.y, 0.01);
        model.scale.setScalar(scaleFactor);

        const wrapper = new THREE.Group();
        wrapper.add(model);
        wrapper.updateMatrixWorld(true);

        const scaledBox = new THREE.Box3().setFromObject(model);
        const scaledCenter = new THREE.Vector3();
        scaledBox.getCenter(scaledCenter);
        model.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);

        // Bind Rigify bones to drop T-pose arms into a natural standing pose
        model.traverse((obj) => {
          if (!(obj instanceof THREE.Bone)) return;
          const lower = obj.name.toLowerCase();
          if (lower === 'spine.002') this.spineMidBone = obj;
          else if (lower === 'spine.003') this.chestBone = obj;
          else if (lower === 'spine.006') this.headBone = obj;
          else if (lower === 'upper_arm.l') this.leftUpperArm = obj;
          else if (lower === 'upper_arm.r') this.rightUpperArm = obj;
          else if (lower === 'forearm.l') this.leftForearm = obj;
          else if (lower === 'forearm.r') this.rightForearm = obj;
        });

        for (const b of [
          this.spineMidBone,
          this.chestBone,
          this.headBone,
          this.leftUpperArm,
          this.rightUpperArm,
          this.leftForearm,
          this.rightForearm,
        ]) {
          if (b) this.restQuats.set(b, b.quaternion.clone());
        }

        this.modelRoot = model;
        this.characterPivot.add(wrapper);

        // Apply clean starting appearance (zero cloak, shoulder pads, belt, or axe)
        applyPlayerModelAppearance(model, this.appearance, STUDIO_EMPTY_SLOTS);
        this.applyRelaxedPose();
      },
      undefined,
      (err) => {
        console.warn('[CharacterStudio] Failed to load preview player_01.glb:', err);
      },
    );
  }

  private setBoneEuler(
    bone: THREE.Object3D | null,
    rx: number,
    ry: number,
    rz: number,
    order: THREE.EulerOrder = 'XYZ',
  ): void {
    if (!bone) return;
    const rest = this.restQuats.get(bone);
    if (!rest) return;
    this.tmpEuler.set(rx, ry, rz, order);
    this.tmpQuat.setFromEuler(this.tmpEuler);
    bone.quaternion.copy(rest).multiply(this.tmpQuat);
  }

  private applyRelaxedPose(): void {
    const breath = Math.sin(this.idleTime * 2.0);
    this.setBoneEuler(this.leftUpperArm, 0.06, 0, -(1.24 - breath * 0.02), 'ZXY');
    this.setBoneEuler(this.rightUpperArm, 0.06, 0, 1.24 - breath * 0.02, 'ZXY');
    this.setBoneEuler(this.leftForearm, 0.24, 0, 0, 'XYZ');
    this.setBoneEuler(this.rightForearm, 0.24, 0, 0, 'XYZ');
    this.setBoneEuler(this.spineMidBone, breath * 0.015, 0, 0, 'XYZ');
    this.setBoneEuler(this.chestBone, breath * 0.012, 0, 0, 'XYZ');
    this.setBoneEuler(this.headBone, -breath * 0.01, 0, 0, 'XYZ');
  }

  setAppearance(next: CharacterAppearance): void {
    this.appearance = { ...next };
    if (this.modelRoot) {
      applyPlayerModelAppearance(this.modelRoot, this.appearance, STUDIO_EMPTY_SLOTS);
    }
  }

  /** Manual rotation only (click-and-drag or Left/Right buttons). */
  rotateBy(deltaRad: number): void {
    this.targetYaw += deltaRad;
  }

  /** Snap directly to Front (0.12 rad) or Back (Math.PI + 0.12 rad). */
  setTargetYaw(yawRad: number): void {
    this.targetYaw = yawRad;
  }

  update(dt: number, aspect: number): void {
    this.idleTime += dt;
    if (Math.abs(this.camera.aspect - aspect) > 1e-4) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }

    // Smoothly interpolate toward manually selected yaw (zero auto-spin)
    this.yaw += (this.targetYaw - this.yaw) * Math.min(1, dt * 14);
    this.characterPivot.rotation.y = this.yaw;
    this.applyRelaxedPose();
  }

  render(renderer: THREE.WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.disposed = true;
    this.scene.clear();
  }
}
