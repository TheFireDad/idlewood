import * as THREE from 'three';
import type { Interactable, SceneContext } from './types.ts';

export interface ActivePrompt {
  interactable: Interactable;
  screenX: number;
  screenY: number;
  visible: boolean;
}

/**
 * Finds the best nearby interactable and projects its world anchor into 2D screen coordinates
 * for the floating [E] <label> prompt.
 */
export class InteractionSystem {
  private interactables: Interactable[];
  private active: Interactable | null = null;
  private readonly tmpVec = new THREE.Vector3();

  constructor(interactables: Interactable[]) {
    this.interactables = interactables;
  }

  setTargets(interactables: Interactable[]): void {
    this.interactables = interactables;
    this.active = null;
  }

  getActive(): Interactable | null {
    return this.active;
  }

  triggerActive(): boolean {
    if (!this.active) return false;
    this.active.onInteract();
    return true;
  }

  update(
    scene: SceneContext,
    playerPos: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
    viewportWidth: number,
    viewportHeight: number,
  ): ActivePrompt | null {
    const camForward = new THREE.Vector3();
    camera.getWorldDirection(camForward);
    camForward.y = 0;
    camForward.normalize();

    let best: Interactable | null = null;
    let bestScore = Infinity;

    for (const item of this.interactables) {
      if (item.scene !== scene) continue;
      if (item.targetMesh && !item.targetMesh.visible) continue;

      const anchor =
        item.category === 'creature' && item.targetMesh
          ? this.tmpVec.set(
              item.targetMesh.position.x,
              item.targetMesh.position.y + 1.25,
              item.targetMesh.position.z,
            )
          : item.position;

      const dx = anchor.x - playerPos.x;
      const dz = anchor.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > item.radius) continue;

      const dirX = dist > 1e-4 ? dx / dist : 0;
      const dirZ = dist > 1e-4 ? dz / dist : 0;
      const facingDot = dirX * camForward.x + dirZ * camForward.z;
      const score = dist - facingDot * 0.85;
      if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    }

    this.active = best;
    if (!best) return null;

    const anchor =
      best.category === 'creature' && best.targetMesh
        ? new THREE.Vector3(
            best.targetMesh.position.x,
            best.targetMesh.position.y + 1.35,
            best.targetMesh.position.z,
          )
        : best.position.clone().add(new THREE.Vector3(0, 0.45, 0));

    anchor.project(camera);
    const inFront = anchor.z < 1;
    let sx = (anchor.x * 0.5 + 0.5) * viewportWidth;
    let sy = (-anchor.y * 0.5 + 0.5) * viewportHeight;

    if (!inFront) {
      sx = viewportWidth * 0.5;
      sy = viewportHeight * 0.62;
    } else {
      sx = THREE.MathUtils.clamp(sx, 120, viewportWidth - 120);
      sy = THREE.MathUtils.clamp(sy, 72, viewportHeight - 120);
    }

    return {
      interactable: best,
      screenX: sx,
      screenY: sy,
      visible: true,
    };
  }
}
