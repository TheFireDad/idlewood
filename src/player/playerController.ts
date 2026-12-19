import * as THREE from 'three';
import type { WorldLayout } from '../world/types.ts';
import type { Collider } from '../systems/types.ts';
import { PLAYER_CAPSULE_RADIUS, createPlayerRig, type PlayerRig } from '../world/assets.ts';
import { getWalkableHeight, isDeepWater } from '../world/terrain.ts';
import { keybindManager } from '../systems/keybindManager.ts';

export interface PlayerVitals {
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  mana: number;
  maxMana: number;
}

const PLAYER_RADIUS = PLAYER_CAPSULE_RADIUS;
const WALK_SPEED = 5.4;
const SPRINT_SPEED = 9.2;
const FLY_SPEED = 14.0;
const FLY_BOOST_SPEED = 28.0;
const JUMP_SPEED = 7.6;
const GRAVITY = -21.0;

export class PlayerController {
  readonly rig: PlayerRig;
  readonly position: THREE.Vector3;
  readonly vitals: PlayerVitals;

  private velocityY = 0;
  private isGrounded = true;
  private facingYaw = Math.PI;
  private walkCycle = 0;

  // Third-person over-the-shoulder orbit camera state
  private cameraYaw = 0;
  private cameraPitch = 0.34;
  private cameraDist = 6.2;
  private targetCameraDist = 6.2;
  private readonly currentCamPos = new THREE.Vector3();
  private readonly currentLookAt = new THREE.Vector3();
  private cameraInitialized = false;
  private readonly camRaycaster = new THREE.Raycaster();

  // Input & mode state
  private readonly keys = new Set<string>();
  private isRightDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private staminaRegenDelay = 0;
  private lockedInput = false;
  private clickToLockEnabled = true;
  private scrollZoomEnabled = true;
  private flyMode = false;

  private layout: WorldLayout;
  private readonly domElement: HTMLElement;
  private readonly cleanupFns: Array<() => void> = [];

  constructor(layout: WorldLayout, domElement: HTMLElement) {
    this.layout = layout;
    this.domElement = domElement;
    this.rig = createPlayerRig();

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
  }

  setInputLocked(locked: boolean): void {
    this.lockedInput = locked;
    if (locked) {
      this.keys.clear();
      this.isRightDragging = false;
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
    for (const fn of this.cleanupFns) fn();
    this.cleanupFns.length = 0;
  }

  setLayout(layout: WorldLayout): void {
    this.layout = layout;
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
      if (e.repeat && e.code === 'Space') return;
      this.keys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };
    const onBlur = () => {
      this.keys.clear();
      this.isRightDragging = false;
    };
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 2) {
        this.isRightDragging = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      } else if (
        e.button === 0 &&
        this.clickToLockEnabled &&
        !this.lockedInput &&
        document.pointerLockElement !== this.domElement
      ) {
        this.domElement.requestPointerLock?.();
      }
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 2) {
        this.isRightDragging = false;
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
  ): void {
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
      // No-Clip Free-Flying Mode: WASD along 3D camera look direction, Space up, Ctrl/Q down, Shift boost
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
      this.rig.leftLeg.rotation.x = 0.22;
      this.rig.rightLeg.rotation.x = -0.18;
      this.rig.leftArm.rotation.x = -0.25;
      this.rig.rightArm.rotation.x = 0.25;
      this.rig.cloak.rotation.x = 0.42;
      this.rig.body.position.y = 0;

      this.updateCamera(dt, camera, [], true);
      return;
    }

    // Standard grounded third-person traversal
    const wantsSprint =
      !this.lockedInput &&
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
        this.vitals.stamina = Math.min(this.vitals.maxStamina, this.vitals.stamina + 18 * dt);
      }
    }

    this.vitals.mana = Math.min(this.vitals.maxMana, this.vitals.mana + 2.5 * dt);

    const speed = wantsSprint ? SPRINT_SPEED : WALK_SPEED;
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

      const targetYaw = Math.atan2(dirX, dirZ);
      const diff = Math.atan2(
        Math.sin(targetYaw - this.facingYaw),
        Math.cos(targetYaw - this.facingYaw),
      );
      this.facingYaw += diff * Math.min(1, dt * 13);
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

    const groundY = getWalkableHeight(this.position.x, this.position.z, this.layout);
    if (!this.isGrounded || this.position.y > groundY + 0.05) {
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

    // Character limb animation
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.facingYaw;

    if (!this.isGrounded) {
      this.rig.leftLeg.rotation.x = 0.45;
      this.rig.rightLeg.rotation.x = -0.35;
      this.rig.leftArm.rotation.x = -0.55;
      this.rig.rightArm.rotation.x = 0.45;
      this.rig.body.position.y = 0;
    } else if (moveMag > 0.1) {
      const cycleRate = wantsSprint ? 13.5 : 9.2;
      this.walkCycle += dt * cycleRate;
      const swing = Math.sin(this.walkCycle) * (wantsSprint ? 0.78 : 0.54);
      this.rig.leftLeg.rotation.x = swing;
      this.rig.rightLeg.rotation.x = -swing;
      this.rig.leftArm.rotation.x = -swing * 0.85;
      this.rig.rightArm.rotation.x = swing * 0.85;
      this.rig.body.position.y = Math.abs(Math.sin(this.walkCycle)) * 0.08;
      this.rig.cloak.rotation.x = wantsSprint ? 0.34 : 0.16;
    } else {
      const relax = Math.min(1, dt * 10);
      this.rig.leftLeg.rotation.x *= 1 - relax;
      this.rig.rightLeg.rotation.x *= 1 - relax;
      this.rig.leftArm.rotation.x *= 1 - relax;
      this.rig.rightArm.rotation.x *= 1 - relax;
      this.rig.body.position.y *= 1 - relax;
      this.rig.cloak.rotation.x *= 1 - relax;
    }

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

    // Smooth camera wall/roof collision pull-in for seamless walk-in building interiors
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
