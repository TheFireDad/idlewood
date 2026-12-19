import * as THREE from 'three';
import type { WorldLayout } from './types.ts';
import type { BuildingFootprint } from '../systems/types.ts';
import { createSeededRng } from './layoutLoader.ts';
import {
  getDockWalkHeight,
  getLakeNormalizedDist,
  getTerrainHeight,
  signedDistanceToPaths,
} from './terrain.ts';

interface GrassSample {
  x: number;
  z: number;
  yaw: number;
  scaleX: number;
  scaleY: number;
  color: THREE.Color;
}

/**
 * Builds a low-poly 3-blade crossed grass tuft geometry with y=0 at base and y=1 at tips.
 */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const bladeCount = 3;
  for (let i = 0; i < bladeCount; i++) {
    const angle = (i / bladeCount) * Math.PI + (i * 0.25);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const halfW = 0.085;
    const midW = 0.055;
    const h = 0.72 + (i % 2) * 0.14;
    const lean = 0.12;

    const base = i * 5;
    // Bottom-left, bottom-right, mid-left, mid-right, tip
    positions.push(
      -cos * halfW, 0, -sin * halfW,
      cos * halfW, 0, sin * halfW,
      -cos * midW + sin * lean * 0.4, h * 0.55, -sin * midW - cos * lean * 0.4,
      cos * midW + sin * lean * 0.4, h * 0.55, sin * midW - cos * lean * 0.4,
      sin * lean, h, -cos * lean,
    );

    for (let k = 0; k < 5; k++) {
      normals.push(0, 1, 0);
    }

    indices.push(
      base, base + 1, base + 2,
      base + 1, base + 3, base + 2,
      base + 2, base + 3, base + 4,
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

function isInsideBuilding(x: number, z: number, footprints: BuildingFootprint[]): boolean {
  for (const fp of footprints) {
    const dx = x - fp.x;
    const dz = z - fp.z;
    const c = Math.cos(fp.rotationY);
    const s = Math.sin(fp.rotationY);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (Math.abs(lx) <= fp.hx + 1.0 && Math.abs(lz) <= fp.hz + 1.0) {
      return true;
    }
  }
  return false;
}

export class GrassField {
  readonly mesh: THREE.InstancedMesh;
  private readonly samples: GrassSample[] = [];
  private readonly timeUniform = { value: 0 };
  private readonly dummy = new THREE.Object3D();

  constructor(layout: WorldLayout, footprints: BuildingFootprint[]) {
    const geo = createGrassTuftGeometry();
    const mat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.9,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    // Inject gentle vertex-shader wind sway proportional to blade height
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = this.timeUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uWindTime;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float tipWeight = clamp(position.y, 0.0, 1.0);
          tipWeight = tipWeight * tipWeight;
          vec3 worldOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float gust = sin(uWindTime * 2.1 + worldOrigin.x * 0.14 + worldOrigin.z * 0.11)
                     + 0.45 * cos(uWindTime * 3.4 - worldOrigin.x * 0.09 + worldOrigin.z * 0.17);
          transformed.x += gust * 0.12 * tipWeight;
          transformed.z += gust * 0.07 * tipWeight;`,
        );
    };
    mat.customProgramCacheKey = () => 'idlewood_wind_grass_v1';

    this.generateCandidateSamples(layout);

    this.mesh = new THREE.InstancedMesh(geo, mat, this.samples.length);
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'idlewood_instanced_grass';

    for (let i = 0; i < this.samples.length; i++) {
      this.mesh.setColorAt(i, this.samples[i].color);
    }
    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }

    this.refresh(layout, footprints);
  }

  private generateCandidateSamples(layout: WorldLayout): void {
    const rng = createSeededRng('idlewood_grass_tufts_v2');
    const b = layout.meta.bounds;
    const spanX = b.maxX - b.minX - 18;
    const spanZ = b.maxZ - b.minZ - 18;

    const meadowZone = layout.zones.find((z) => z.id === 'meadow_grove');
    const huntingZone = layout.zones.find((z) => z.id === 'hunting_meadow');

    const colLush = new THREE.Color('#5d8e3f');
    const colWarm = new THREE.Color('#7ca346');
    const colTall = new THREE.Color('#97ad49');

    const pushSample = (x: number, z: number, tallBoost: boolean) => {
      const col = tallBoost
        ? colWarm.clone().lerp(colTall, 0.35 + rng() * 0.65)
        : colLush.clone().lerp(colWarm, rng());
      col.offsetHSL((rng() - 0.5) * 0.03, (rng() - 0.5) * 0.06, (rng() - 0.5) * 0.06);
      this.samples.push({
        x,
        z,
        yaw: rng() * Math.PI * 2,
        scaleX: 0.75 + rng() * 0.65,
        scaleY: (tallBoost ? 1.15 : 0.72) + rng() * (tallBoost ? 0.65 : 0.5),
        color: col,
      });
    };

    // Dense lush tufts in meadow_grove
    if (meadowZone) {
      for (let i = 0; i < 1600; i++) {
        const a = rng() * Math.PI * 2;
        const r = Math.sqrt(rng()) * (meadowZone.radius + 4);
        pushSample(meadowZone.center.x + Math.cos(a) * r, meadowZone.center.z + Math.sin(a) * r, false);
      }
    }

    // Tall sunlit grass tufts in hunting_meadow
    if (huntingZone) {
      for (let i = 0; i < 1900; i++) {
        const a = rng() * Math.PI * 2;
        const r = Math.sqrt(rng()) * (huntingZone.radius + 5);
        pushSample(huntingZone.center.x + Math.cos(a) * r, huntingZone.center.z + Math.sin(a) * r, true);
      }
    }

    // Open meadows valley grass scatter
    for (let i = 0; i < 4200; i++) {
      const x = b.minX + 9 + rng() * spanX;
      const z = b.minZ + 9 + rng() * spanZ;
      pushSample(x, z, false);
    }
  }

  /**
   * Re-evaluates grass exclusions whenever roads or buildings move in Dev Mode.
   */
  refresh(layout: WorldLayout, footprints: BuildingFootprint[]): void {
    const hub = layout.zones.find((z) => z.id === 'crossroads_hub');
    const farm = layout.zones.find((z) => z.id === 'farm_and_pasture');
    const quarry = layout.zones.find((z) => z.id === 'rocky_outcrop');

    for (let i = 0; i < this.samples.length; i++) {
      const s = this.samples[i];

      let excluded = false;

      // Exclude roads (smooth CatmullRom curves)
      if (signedDistanceToPaths(s.x, s.z, layout.terrain.paths) < 1.1) {
        excluded = true;
      }

      // Exclude Idlewood Lake & sandy shoreline + dock
      if (!excluded && getLakeNormalizedDist(s.x, s.z, layout) < 1.14) {
        excluded = true;
      }
      if (!excluded && getDockWalkHeight(s.x, s.z, layout.terrain.lake.dock) !== null) {
        excluded = true;
      }

      // Exclude building footprints
      if (!excluded && isInsideBuilding(s.x, s.z, footprints)) {
        excluded = true;
      }

      // Keep cobblestone center, tilled crop beds, and quarry gravel clear
      if (!excluded && hub && Math.hypot(s.x - hub.center.x, s.z - hub.center.z) < 18) {
        excluded = true;
      }
      if (!excluded && farm && Math.hypot(s.x - farm.center.x, s.z - farm.center.z) < 12.5) {
        excluded = true;
      }
      if (!excluded && quarry && Math.hypot(s.x - quarry.center.x, s.z - quarry.center.z) < quarry.radius * 0.85) {
        excluded = true;
      }

      if (excluded) {
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.set(0, 0, 0);
      } else {
        const y = getTerrainHeight(s.x, s.z, layout);
        this.dummy.position.set(s.x, y - 0.03, s.z);
        this.dummy.rotation.set(0, s.yaw, 0);
        this.dummy.scale.set(s.scaleX, s.scaleY, s.scaleX);
      }
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(elapsed: number): void {
    this.timeUniform.value = elapsed;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
