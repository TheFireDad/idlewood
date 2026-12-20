import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  MODULAR_CATALOG,
  MODULAR_GRID_SIZE,
  MODULAR_STORY_HEIGHT,
  findModularAssetByPath,
  type ModularAssetEntry,
} from './modularCatalog.ts';

export interface ModularColliderLocal {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  minY: number;
  maxY: number;
}

export interface LoadedModularPiece {
  group: THREE.Group;
  entry: ModularAssetEntry | undefined;
  localBox: THREE.Box3;
  colliderLocal: ModularColliderLocal | null;
  isWalkableFloor: boolean;
}

const gltfLoader = new GLTFLoader();
const gltfCache = new Map<string, Promise<GLTF>>();
const loggedPaths = new Set<string>();
let catalogSummaryLogged = false;

const MODULAR_GHOST_MAT = new THREE.MeshStandardMaterial({
  color: '#6df5ff',
  emissive: '#1ab8cc',
  emissiveIntensity: 0.45,
  transparent: true,
  opacity: 0.52,
  roughness: 0.48,
  metalness: 0.05,
  depthWrite: false,
});

const SNAP_GRID_LINE_MAT = new THREE.LineBasicMaterial({
  color: '#88fff5',
  transparent: true,
  opacity: 0.72,
});

function loadGltfCached(url: string): Promise<GLTF> {
  let promise = gltfCache.get(url);
  if (!promise) {
    promise = new Promise<GLTF>((resolve, reject) => {
      gltfLoader.load(
        url,
        (gltf) => resolve(gltf),
        undefined,
        (err) => {
          gltfCache.delete(url);
          reject(err);
        },
      );
    });
    gltfCache.set(url, promise);
  }
  return promise;
}

/**
 * Gently normalizes modular glTF/glb materials to match docs/art-style.md
 * (matte weathered oak, plaster, brick, clay tiles, forged iron — zero shiny plastic)
 * and enables shadow casting/receiving on every mesh.
 */
function normalizeModularMaterials(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.castShadow = true;
    child.receiveShadow = true;

    const mats = Array.isArray(child.material) ? child.material : [child.material];
    const patched = mats.map((m) => {
      if (m instanceof THREE.MeshStandardMaterial) {
        const mat = m.clone();
        const matName = (mat.name || '').toLowerCase();
        const isGlass = /glass|window/i.test(matName);
        const isMetal = /metal|iron|steel|brass|gold|hinge|fence/i.test(matName);

        // Fix glTF 2.0 default metallicFactor = 1.0 when omitted without a metalnessMap
        if (!mat.metalnessMap && mat.metalness >= 0.95 && !isMetal) {
          mat.metalness = 0.04;
        }

        if (isGlass) {
          mat.metalness = 0.12;
          mat.roughness = THREE.MathUtils.clamp(mat.roughness, 0.36, 0.54);
        } else if (isMetal || mat.metalness >= 0.38) {
          mat.metalness = THREE.MathUtils.clamp(mat.metalness, 0.45, 0.72);
          mat.roughness = THREE.MathUtils.clamp(mat.roughness, 0.56, 0.76);
        } else {
          mat.metalness = THREE.MathUtils.clamp(mat.metalness, 0.0, 0.08);
          mat.roughness = THREE.MathUtils.clamp(mat.roughness, 0.8, 0.94);
        }
        mat.needsUpdate = true;
        return mat;
      }
      return m;
    });
    child.material = Array.isArray(child.material) ? patched : patched[0];
  });
}

function shouldHaveSolidCollider(assetPath: string, box: THREE.Box3): boolean {
  const lower = assetPath.toLowerCase();
  // Walkable flat floors, stair ramps, open doorways, vines, borders, shutters, and roofs stay passable
  if (
    /\/floor_/i.test(lower) ||
    /\/holecover_/i.test(lower) ||
    /\/roof_/i.test(lower) ||
    /\/overhang_roof/i.test(lower) ||
    /\/stair/i.test(lower) ||
    /\/door/i.test(lower) ||
    /_door_/i.test(lower) ||
    /\/window/i.test(lower) ||
    /prop_vine/i.test(lower) ||
    /prop_brick/i.test(lower) ||
    /prop_exteriorborder/i.test(lower) ||
    /prop_support/i.test(lower)
  ) {
    return false;
  }
  const size = new THREE.Vector3();
  box.getSize(size);
  // Skip purely elevated overhangs/lintels above player head height (y > 2.15m)
  if (box.min.y > 2.15) return false;
  return size.x >= 0.15 && size.z >= 0.15 && size.y >= 0.35;
}

/**
 * Logs a one-time summary of the discovered public/models/modular/ glTF/glb pack
 * including detected grid snap size, story height, categories, and representative Box3 pivots.
 */
export function logModularCatalogSummary(): void {
  if (catalogSummaryLogged) return;
  catalogSummaryLogged = true;

  const byCategory: Record<string, number> = {};
  for (const item of MODULAR_CATALOG) {
    byCategory[item.category] = (byCategory[item.category] ?? 0) + 1;
  }

  console.info('[ModularPack] Discovered glTF/glb building pieces in /models/modular/:', {
    totalPieces: MODULAR_CATALOG.length,
    detectedGridSnapMeters: MODULAR_GRID_SIZE,
    detectedStoryHeightMeters: MODULAR_STORY_HEIGHT,
    categories: byCategory,
    sampleBoundsAndPivots: MODULAR_CATALOG.slice(0, 12).map((e) => ({
      id: e.id,
      size: e.size,
      min: e.min,
      pivot: e.pivot,
    })),
  });
}

function buildGridFootprintHelper(gridSize: number): THREE.LineSegments {
  const h = gridSize * 0.5;
  const pts = [
    new THREE.Vector3(-h, 0.03, -h),
    new THREE.Vector3(h, 0.03, -h),
    new THREE.Vector3(h, 0.03, -h),
    new THREE.Vector3(h, 0.03, h),
    new THREE.Vector3(h, 0.03, h),
    new THREE.Vector3(-h, 0.03, h),
    new THREE.Vector3(-h, 0.03, h),
    new THREE.Vector3(-h, 0.03, -h),
    // Center crosshair ticks
    new THREE.Vector3(-0.22, 0.03, 0),
    new THREE.Vector3(0.22, 0.03, 0),
    new THREE.Vector3(0, 0.03, -0.22),
    new THREE.Vector3(0, 0.03, 0.22),
  ];
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const lines = new THREE.LineSegments(geo, SNAP_GRID_LINE_MAT);
  lines.name = 'modular_snap_grid_helper';
  lines.renderOrder = 4;
  return lines;
}

/**
 * Loads a modular building piece from public/models/modular/, preserves its native glTF grid pivot
 * so pieces snap cleanly on the 2.0m x 3.0m grid, normalizes PBR materials to docs/art-style.md,
 * and computes its Box3 dimensions & optional local OBB collider.
 */
export async function loadModularPieceInstance(
  assetPath: string,
  asGhost = false,
): Promise<LoadedModularPiece> {
  logModularCatalogSummary();

  const gltf = await loadGltfCached(assetPath);
  const clone = gltf.scene.clone(true);
  clone.position.set(0, 0, 0);
  clone.rotation.set(0, 0, 0);
  clone.scale.set(1, 1, 1);

  if (asGhost) {
    clone.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.material = MODULAR_GHOST_MAT;
        child.castShadow = false;
        child.receiveShadow = false;
      }
    });
  } else {
    normalizeModularMaterials(clone);
  }

  const wrapper = new THREE.Group();
  wrapper.name = `modular_${assetPath.split('/').pop() ?? 'piece'}`;
  wrapper.add(clone);
  wrapper.updateMatrixWorld(true);

  const localBox = new THREE.Box3().setFromObject(clone);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  localBox.getSize(size);
  localBox.getCenter(center);

  if (!loggedPaths.has(assetPath)) {
    loggedPaths.add(assetPath);
    const pivotX = Math.abs(center.x) < 0.08 ? 'center' : Math.abs(localBox.min.x) < 0.08 ? 'min' : 'offset';
    const pivotY = Math.abs(localBox.min.y) < 0.08 ? 'bottom' : Math.abs(center.y) < 0.08 ? 'center' : 'offset';
    const pivotZ = Math.abs(center.z) < 0.08 ? 'center' : Math.abs(localBox.min.z) < 0.08 ? 'min' : 'offset';
    console.info(`[ModularPack] Loaded ${assetPath}`, {
      box3Size: size.toArray().map((n) => Number(n.toFixed(3))),
      box3Min: localBox.min.toArray().map((n) => Number(n.toFixed(3))),
      pivot: `${pivotX}/${pivotY}/${pivotZ}`,
    });
  }

  if (asGhost) {
    wrapper.add(buildGridFootprintHelper(MODULAR_GRID_SIZE));
  }

  const hasCol = shouldHaveSolidCollider(assetPath, localBox);
  const colliderLocal: ModularColliderLocal | null = hasCol
    ? {
        cx: center.x,
        cz: center.z,
        hx: Math.max(0.18, size.x * 0.5),
        hz: Math.max(0.18, size.z * 0.5),
        minY: localBox.min.y,
        maxY: localBox.max.y,
      }
    : null;

  const isWalkableFloor = /\/floor_/i.test(assetPath) || /\/holecover_/i.test(assetPath);

  return {
    group: wrapper,
    entry: findModularAssetByPath(assetPath),
    localBox,
    colliderLocal,
    isWalkableFloor,
  };
}
