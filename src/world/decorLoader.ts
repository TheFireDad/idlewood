import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { DecorPrefabId } from './types.ts';
import { getPlayerMetrics } from './assets.ts';

export interface DecorCatalogEntry {
  id: Exclude<DecorPrefabId, 'decor_glb'>;
  label: string;
  icon: string;
  glbUrl: string;
  /** Optional named sub-node inside a multi-prop pack like stuff.glb */
  nodeName?: string;
  /** Target height as a fraction of measured player height (H ≈ 1.86 m) */
  heightRatio: number;
  /** Whether to attach a warm candle point light */
  emitsLight?: boolean;
  /** Approximate collider radius (0 for tiny/wall/ceiling decor) */
  colliderRadius: number;
}

const DEFAULT_PACK_URL = '/models/decor/stuff.glb';

export const DECOR_CATALOG: readonly DecorCatalogEntry[] = [
  {
    id: 'decor_shield',
    label: 'Wall Shield',
    icon: '🛡',
    glbUrl: DEFAULT_PACK_URL,
    nodeName: '01 挂盾',
    heightRatio: 0.48,
    colliderRadius: 0,
  },
  {
    id: 'decor_chandelier',
    label: 'Chandelier',
    icon: '🕯',
    glbUrl: DEFAULT_PACK_URL,
    nodeName: '02 六烛吊灯',
    heightRatio: 0.78,
    emitsLight: true,
    colliderRadius: 0,
  },
  {
    id: 'decor_wall_sconce',
    label: 'Wall Sconce',
    icon: '🔥',
    glbUrl: DEFAULT_PACK_URL,
    nodeName: '03 卷曲壁烛台',
    heightRatio: 0.30,
    emitsLight: true,
    colliderRadius: 0,
  },
  {
    id: 'decor_grain_sack',
    label: 'Grain Sack',
    icon: '🌾',
    glbUrl: DEFAULT_PACK_URL,
    nodeName: '04 敞口布袋',
    heightRatio: 0.44,
    colliderRadius: 0.38,
  },
  {
    id: 'decor_tankard',
    label: 'Wooden Tankard',
    icon: '🍺',
    glbUrl: DEFAULT_PACK_URL,
    nodeName: '05 木杯',
    heightRatio: 0.13,
    colliderRadius: 0,
  },
  {
    id: 'decor_tapped_barrel',
    label: 'Tapped Barrel',
    icon: '🛢',
    glbUrl: DEFAULT_PACK_URL,
    nodeName: '06 架上酒桶',
    heightRatio: 0.68,
    colliderRadius: 0.56,
  },
];

export function isDecorPrefab(id: string): id is DecorPrefabId {
  return id.startsWith('decor_');
}

const gltfLoader = new GLTFLoader();
const gltfCache = new Map<string, Promise<GLTF>>();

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
 * Normalizes any loaded Object3D to player-proportioned height, centers X/Z,
 * grounds bottom strictly at y = 0 via THREE.Box3 (zero floating), enables shadows,
 * and enforces matte PBR roughness consistent with docs/art-style.md.
 */
function normalizeAndGroundModel(raw: THREE.Object3D, targetHeight: number): THREE.Group {
  const wrapper = new THREE.Group();
  const clone = raw.clone(true);

  // Reset root offset before measuring so sub-nodes from a multi-prop scene aren't offset in space
  clone.position.set(0, 0, 0);
  clone.rotation.set(0, 0, 0);
  clone.scale.set(1, 1, 1);

  clone.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      // Clone & clamp material roughness so imported decor matches Idlewood's matte PBR finish
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      const patched = mats.map((m) => {
        if (m instanceof THREE.MeshStandardMaterial) {
          const mat = m.clone();
          if (mat.metalness < 0.35) {
            mat.roughness = Math.max(mat.roughness, 0.8);
          } else {
            mat.roughness = Math.max(mat.roughness, 0.56);
          }
          mat.needsUpdate = true;
          return mat;
        }
        return m;
      });
      child.material = Array.isArray(child.material) ? patched : patched[0];
    }
  });

  wrapper.add(clone);
  wrapper.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(clone);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const rawHeight = Math.max(size.y, 0.001);
  const scaleFactor = targetHeight / rawHeight;
  clone.scale.setScalar(scaleFactor);

  // Re-measure after scaling to place bottom strictly at y = 0 and center horizontally at (0, 0)
  wrapper.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(clone);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);

  clone.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);
  wrapper.updateMatrixWorld(true);

  return wrapper;
}

const DECOR_GHOST_MAT = new THREE.MeshStandardMaterial({
  color: '#6df5ff',
  emissive: '#1ab8cc',
  emissiveIntensity: 0.45,
  transparent: true,
  opacity: 0.52,
  roughness: 0.45,
  depthWrite: false,
});

export interface LoadedDecorResult {
  group: THREE.Group;
  colliderRadius: number;
  light?: THREE.PointLight;
}

/**
 * Loads a built-in decor entry (from public/models/decor/stuff.glb) OR any custom
 * .glb path dropped into public/models/decor/ via GLTFLoader.
 */
export async function loadDecorInstance(
  prefab: DecorPrefabId,
  customGlbPath?: string,
  asGhost = false,
): Promise<LoadedDecorResult> {
  const playerH = getPlayerMetrics().height;
  const catalogEntry =
    prefab !== 'decor_glb' ? DECOR_CATALOG.find((c) => c.id === prefab) : undefined;

  const url =
    prefab === 'decor_glb'
      ? customGlbPath && customGlbPath.trim().length > 0
        ? customGlbPath.startsWith('/')
          ? customGlbPath
          : `/models/decor/${customGlbPath}`
        : DEFAULT_PACK_URL
      : catalogEntry?.glbUrl ?? DEFAULT_PACK_URL;

  const gltf = await loadGltfCached(url);
  let sourceNode: THREE.Object3D = gltf.scene;

  if (catalogEntry?.nodeName) {
    const found = gltf.scene.getObjectByName(catalogEntry.nodeName);
    if (found) {
      sourceNode = found;
    }
  }

  const targetH = (catalogEntry?.heightRatio ?? 0.5) * playerH;
  const normalized = normalizeAndGroundModel(sourceNode, targetH);

  let light: THREE.PointLight | undefined;
  if (asGhost) {
    normalized.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.material = DECOR_GHOST_MAT;
        child.castShadow = false;
        child.receiveShadow = false;
      }
    });
  } else if (catalogEntry?.emitsLight) {
    const box = new THREE.Box3().setFromObject(normalized);
    light = new THREE.PointLight('#ffbe66', prefab === 'decor_chandelier' ? 6.5 : 3.8, 11, 1.7);
    light.position.set(0, box.max.y * 0.65, 0);
    normalized.add(light);
  }

  return {
    group: normalized,
    colliderRadius: catalogEntry?.colliderRadius ?? 0.4,
    light,
  };
}
