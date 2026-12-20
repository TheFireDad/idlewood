import * as THREE from 'three';
import type { DockDef, PathDef, Vec2XZ, WorldLayout, ZoneDef } from './types.ts';
import { getPbrMaterials } from './textures.ts';

export const WATER_LEVEL = -0.35;
export const DOCK_DECK_Y = 0.28;

function smoothNoise(x: number, z: number): number {
  const n1 = Math.sin(x * 0.032 + 0.5) * Math.cos(z * 0.029 - 0.3);
  const n2 = Math.sin((x + z) * 0.055) * 0.45;
  const n3 = Math.cos(x * 0.085 - z * 0.072) * 0.22;
  return (n1 + n2 + n3) / 1.67;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Shortest distance from point (px, pz) to a line segment (ax, az)-(bx, bz).
 */
export function distanceToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) {
    return Math.hypot(px - ax, pz - az);
  }
  const t = clamp01(((px - ax) * dx + (pz - az) * dz) / lenSq);
  const projX = ax + t * dx;
  const projZ = az + t * dz;
  return Math.hypot(px - projX, pz - projZ);
}

// Cached smooth CatmullRom polylines per PathDef for fast terrain & grass queries
interface CachedPathCurve {
  signature: string;
  samples: Vec2XZ[];
  curve: THREE.CatmullRomCurve3 | null;
}

const pathCurveCache = new WeakMap<PathDef, CachedPathCurve>();

function computePathSignature(path: PathDef): string {
  let sig = `${path.width}:`;
  for (const p of path.points) {
    sig += `${p.x.toFixed(2)},${p.z.toFixed(2)};`;
  }
  return sig;
}

export function getSampledPath(path: PathDef): CachedPathCurve {
  const sig = computePathSignature(path);
  const cached = pathCurveCache.get(path);
  if (cached && cached.signature === sig) {
    return cached;
  }

  if (path.points.length < 2) {
    const res: CachedPathCurve = { signature: sig, samples: [...path.points], curve: null };
    pathCurveCache.set(path, res);
    return res;
  }

  const pts3 = path.points.map((p) => new THREE.Vector3(p.x, 0, p.z));
  const curve = new THREE.CatmullRomCurve3(pts3, false, 'centripetal', 0.5);

  let totalLen = 0;
  for (let i = 0; i < path.points.length - 1; i++) {
    totalLen += Math.hypot(
      path.points[i + 1].x - path.points[i].x,
      path.points[i + 1].z - path.points[i].z,
    );
  }
  const divisions = Math.max(8, Math.min(180, Math.ceil(totalLen / 2.2)));
  const rawSamples = curve.getPoints(divisions);
  const samples: Vec2XZ[] = rawSamples.map((v) => ({ x: v.x, z: v.z }));

  const res: CachedPathCurve = { signature: sig, samples, curve };
  pathCurveCache.set(path, res);
  return res;
}

/**
 * Returns the smooth CatmullRom midpoint between control point `segIdx` and `segIdx + 1`.
 */
export function getPathSegmentMidpoint(path: PathDef, segIdx: number): Vec2XZ {
  const n = path.points.length;
  if (n < 2) return path.points[0] ?? { x: 0, z: 0 };
  const clamped = Math.max(0, Math.min(n - 2, segIdx));
  const { curve } = getSampledPath(path);
  if (curve && n >= 3) {
    // Approximate parametric t at midpoint between control points
    const t = (clamped + 0.5) / (n - 1);
    const v = curve.getPoint(clamp01(t));
    return { x: v.x, z: v.z };
  }
  const a = path.points[clamped];
  const b = path.points[clamped + 1];
  return { x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5 };
}

/**
 * Finds the closest control-point segment index on `path` to world point (x, z).
 */
export function findClosestPathSegmentIndex(path: PathDef, x: number, z: number): number {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < path.points.length - 1; i++) {
    const a = path.points[i];
    const b = path.points[i + 1];
    const d = distanceToSegment(x, z, a.x, a.z, b.x, b.z);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Minimum signed distance from (x, z) to any smooth CatmullRom road in terrain.paths.
 * Returns <= 0 when inside the road width.
 */
export function signedDistanceToPaths(x: number, z: number, paths: PathDef[]): number {
  let minSigned = Infinity;
  for (const path of paths) {
    const halfW = path.width * 0.5;
    const { samples } = getSampledPath(path);
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const d = distanceToSegment(x, z, a.x, a.z, b.x, b.z) - halfW;
      if (d < minSigned) minSigned = d;
    }
  }
  return minSigned;
}

/**
 * Normalized elliptical distance from Idlewood Lake center (< 1 means inside water outline).
 */
export function getLakeNormalizedDist(x: number, z: number, layout: WorldLayout): number {
  const lake = layout.terrain.lake;
  const dx = (x - lake.center.x) / lake.radiusX;
  const dz = (z - lake.center.z) / lake.radiusZ;
  const angle = Math.atan2(dz, dx);
  const wobble = 0.045 * Math.sin(angle * 3 + 0.8) + 0.025 * Math.cos(angle * 5 - 0.4);
  return Math.hypot(dx, dz) + wobble;
}

/**
 * Check if (x, z) lies on the wooden dock deck. If so, returns the walkable Y height; otherwise null.
 */
export function getDockWalkHeight(x: number, z: number, dock: DockDef): number | null {
  const dx = x - dock.x;
  const dz = z - dock.z;
  const cos = Math.cos(dock.rotationY);
  const sin = Math.sin(dock.rotationY);
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;

  const halfW = dock.width * 0.5 + 0.15;
  if (Math.abs(localX) <= halfW && localZ >= -1.2 && localZ <= dock.length + 0.15) {
    if (localZ < 0.8) {
      const t = smoothstep(-1.2, 0.8, localZ);
      return THREE.MathUtils.lerp(0.02, DOCK_DECK_Y, t);
    }
    return DOCK_DECK_Y;
  }
  return null;
}

/**
 * Returns the terrain elevation at world (x, z) derived strictly from worldLayout.json.
 */
export function getTerrainHeight(x: number, z: number, layout: WorldLayout): number {
  const { bounds } = layout.meta;
  const halfSpan = Math.min(
    Math.abs(bounds.minX),
    Math.abs(bounds.maxX),
    Math.abs(bounds.minZ),
    Math.abs(bounds.maxZ),
  );

  let h = smoothNoise(x, z) * 1.15;
  let flattenWeight = 0;

  const pathDist = signedDistanceToPaths(x, z, layout.terrain.paths);
  if (pathDist < 7) {
    flattenWeight = Math.max(flattenWeight, 1 - smoothstep(0.5, 7, pathDist));
  }

  for (const zone of layout.zones) {
    const d = Math.hypot(x - zone.center.x, z - zone.center.z);
    if (zone.id === 'crossroads_hub') {
      flattenWeight = Math.max(flattenWeight, 1 - smoothstep(zone.radius * 0.72, zone.radius + 10, d));
    } else if (zone.id === 'farm_and_pasture' || zone.id === 'fishermans_dock') {
      flattenWeight = Math.max(
        flattenWeight,
        (1 - smoothstep(zone.radius * 0.6, zone.radius + 8, d)) * 0.92,
      );
    } else if (zone.id === 'rocky_outcrop') {
      const quarryLift = (1 - smoothstep(4, zone.radius + 6, d)) * 1.35;
      h += quarryLift;
    }

    if (zone.landmarks) {
      for (const lm of zone.landmarks) {
        const ld = Math.hypot(x - lm.x, z - lm.z);
        if (ld < 14) {
          flattenWeight = Math.max(flattenWeight, 1 - smoothstep(7.0, 14, ld));
        }
      }
    }
  }

  h *= 1 - flattenWeight * 0.96;

  // Gentle valley rim rising near map edges
  const edgeDist = Math.max(Math.abs(x), Math.abs(z));
  const rimStart = halfSpan - 28;
  if (edgeDist > rimStart) {
    const rimT = smoothstep(rimStart, halfSpan + 4, edgeDist);
    h += rimT * rimT * (7.5 + smoothNoise(x * 1.4, z * 1.4) * 2.2);
  }

  // Carve Idlewood Lake basin
  const lakeNorm = getLakeNormalizedDist(x, z, layout);
  if (lakeNorm < 1.24) {
    const shoreFade = 1 - smoothstep(0.86, 1.24, lakeNorm);
    const basinDepth = (1 - smoothstep(0.15, 1.02, lakeNorm)) * 2.65;
    h = THREE.MathUtils.lerp(h, 0.05, shoreFade) - basinDepth;
  }

  return h;
}

export function getWalkableHeight(
  x: number,
  z: number,
  layout: WorldLayout,
  currentY?: number,
): number {
  const terrainY = getTerrainHeight(x, z, layout);
  const dockY = getDockWalkHeight(x, z, layout.terrain.lake.dock);
  let h = dockY !== null ? Math.max(terrainY, dockY) : terrainY;

  // Keep player grounded flush on the Idlewood Inn timber plank floor, West-wall staircase,
  // and upstairs hallway gallery (no sinking, floating, or unwanted floor-snapping under the gallery)
  for (const zone of layout.zones) {
    if (!zone.landmarks) continue;
    for (const lm of zone.landmarks) {
      if (lm.id === 'idlewood_inn') {
        const rot = lm.rotationY ?? 0;
        const dx = x - lm.x;
        const dz = z - lm.z;
        const cos = Math.cos(rot);
        const sin = Math.sin(rot);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        if (Math.abs(lx) <= 7.0 && Math.abs(lz) <= 5.5) {
          const innFloorY = getTerrainHeight(lm.x, lm.z, layout) + 0.055;
          h = Math.max(h, innFloorY);

          const upstairsY = innFloorY + 2.65;
          // West-wall interior staircase: rises smoothly South (+3.35) -> North (-1.20) along lx in [-6.88, -5.26]
          if (lx >= -6.88 && lx <= -5.26 && lz >= -1.25 && lz <= 3.45) {
            const t = THREE.MathUtils.clamp((3.35 - lz) / (3.35 - -1.2), 0, 1);
            const stairY = innFloorY + t * 2.65;
            if (currentY === undefined || stairY <= currentY + 0.95) {
              h = Math.max(h, stairY);
            }
          }

          // Upstairs Hallway Gallery (NW upper landing leading to Player Room doors)
          if (lx >= -6.88 && lx <= -3.38 && lz >= -5.35 && lz <= -1.18) {
            if (currentY !== undefined && currentY >= innFloorY + 1.55) {
              h = Math.max(h, upstairsY);
            }
          }
        }
      }
    }
  }

  // Support walking cleanly on placed modular Floor_* / HoleCover_* tiles (including stacked stories)
  if (layout.modularPieces) {
    for (const mp of layout.modularPieces) {
      if (!/\/(floor_|holecover_)/i.test(mp.assetPath)) continue;
      const sx = Math.abs(mp.scale.x || 1);
      const sz = Math.abs(mp.scale.z || 1);
      const dx = x - mp.position.x;
      const dz = z - mp.position.z;
      const cos = Math.cos(mp.rotation.y || 0);
      const sin = Math.sin(mp.rotation.y || 0);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (Math.abs(lx) <= 1.05 * sx && Math.abs(lz) <= 1.05 * sz) {
        const floorTopY = mp.position.y + 0.02;
        if (currentY === undefined || floorTopY <= currentY + 0.85) {
          h = Math.max(h, floorTopY);
        }
      }
    }
  }

  return h;
}

export function isDeepWater(x: number, z: number, layout: WorldLayout): boolean {
  if (getDockWalkHeight(x, z, layout.terrain.lake.dock) !== null) {
    return false;
  }
  return getTerrainHeight(x, z, layout) < WATER_LEVEL - 0.18;
}

export function getZoneAt(x: number, z: number, layout: WorldLayout): ZoneDef | null {
  let best: ZoneDef | null = null;
  let bestRatio = Infinity;
  for (const zone of layout.zones) {
    const d = Math.hypot(x - zone.center.x, z - zone.center.z);
    if (d <= zone.radius) {
      const ratio = d / zone.radius;
      if (ratio < bestRatio) {
        bestRatio = ratio;
        best = zone;
      }
    }
  }
  return best;
}

const COLOR_MEADOW_BASE = new THREE.Color('#6f9b4c');
const COLOR_MEADOW_WARM = new THREE.Color('#86ad54');
const COLOR_VALLEY_RIM = new THREE.Color('#5a8042');
const COLOR_COBBLESTONE = new THREE.Color('#a49a89');
const COLOR_TILLED = new THREE.Color('#826844');
const COLOR_SAND = new THREE.Color('#d8c28d');
const COLOR_GROVE = new THREE.Color('#558344');
const COLOR_ROCKY = new THREE.Color('#847f75');
const COLOR_TALL_GRASS = new THREE.Color('#90a84b');
const COLOR_DIRT_PATH = new THREE.Color('#ab8758');
const COLOR_LAKEBED = new THREE.Color('#687864');

function zoneGroundColor(ground: string): THREE.Color {
  switch (ground) {
    case 'cobblestone_blend':
      return COLOR_COBBLESTONE;
    case 'tilled_meadow':
      return COLOR_TILLED;
    case 'sandy_shore':
      return COLOR_SAND;
    case 'meadow_grass':
      return COLOR_GROVE;
    case 'rocky_dirt':
      return COLOR_ROCKY;
    case 'tall_grass':
      return COLOR_TALL_GRASS;
    default:
      return COLOR_MEADOW_BASE;
  }
}

function sampleTerrainColor(
  x: number,
  z: number,
  y: number,
  layout: WorldLayout,
  out: THREE.Color,
): void {
  const n = smoothNoise(x * 1.9, z * 1.9) * 0.5 + 0.5;
  out.copy(COLOR_MEADOW_BASE).lerp(COLOR_MEADOW_WARM, n * 0.65);

  if (y > 2.2) {
    out.lerp(COLOR_VALLEY_RIM, smoothstep(2.2, 7.0, y) * 0.55);
  }

  for (const zone of layout.zones) {
    const d = Math.hypot(x - zone.center.x, z - zone.center.z);
    if (d < zone.radius + 5) {
      const w = 1 - smoothstep(zone.radius * 0.62, zone.radius + 4, d);
      const target = zoneGroundColor(zone.ground);
      if (zone.ground === 'cobblestone_blend') {
        const mottle = 0.88 + 0.16 * Math.sin(x * 1.7) * Math.cos(z * 1.7);
        out.lerp(target, w * 0.64 * mottle);
      } else {
        out.lerp(target, w * 0.74);
      }
    }
  }

  const lakeNorm = getLakeNormalizedDist(x, z, layout);
  if (lakeNorm < 1.24) {
    const sandWeight = 1 - smoothstep(0.95, 1.22, lakeNorm);
    out.lerp(COLOR_SAND, sandWeight * 0.88);
    if (y < WATER_LEVEL) {
      const bedWeight = smoothstep(WATER_LEVEL, WATER_LEVEL - 1.2, y);
      out.lerp(COLOR_LAKEBED, bedWeight * 0.85);
    }
  }

  const pathDist = signedDistanceToPaths(x, z, layout.terrain.paths);
  if (pathDist < 1.8) {
    const pw = 1 - smoothstep(-0.3, 1.8, pathDist);
    out.lerp(COLOR_DIRT_PATH, pw * 0.94);
  }
}

/**
 * Builds the PBR-textured 250m x 250m meadows valley terrain mesh.
 */
export function buildTerrainMesh(layout: WorldLayout): THREE.Mesh {
  const size = layout.meta.sizeMeters;
  const segments = 136;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z, layout);
    pos.setY(i, y);

    sampleTerrainColor(x, z, y, layout, tmpColor);
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, getPbrMaterials().terrainMeadow);
  mesh.receiveShadow = true;
  mesh.name = 'idlewood_terrain';
  return mesh;
}

/**
 * Dynamically updates terrain heights and vertex-color ground blending
 * whenever roads or landmarks are edited in Dev Mode.
 */
export function refreshTerrainMesh(mesh: THREE.Mesh, layout: WorldLayout): void {
  const geo = mesh.geometry;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col = geo.attributes.color as THREE.BufferAttribute;
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z, layout);
    pos.setY(i, y);
    sampleTerrainColor(x, z, y, layout, tmpColor);
    col.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
  }

  pos.needsUpdate = true;
  col.needsUpdate = true;
  geo.computeVertexNormals();
}

/**
 * Builds smooth CatmullRomCurve3 packed-dirt road ribbon meshes from layout.terrain.paths.
 * Each ribbon carries userData { pathIndex, pathId } for Shift-click splitting in Dev Mode.
 */
export function buildRoadRibbons(layout: WorldLayout): THREE.Group {
  const group = new THREE.Group();
  group.name = 'road_ribbons';
  const roadMat = getPbrMaterials().packedDirtRoad;

  layout.terrain.paths.forEach((path, pathIndex) => {
    const { samples } = getSampledPath(path);
    if (samples.length < 2) return;

    const halfW = path.width * 0.46;
    const vertices: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    let accumLen = 0;
    for (let i = 0; i < samples.length; i++) {
      const cur = samples[i];
      const prev = samples[Math.max(0, i - 1)];
      const next = samples[Math.min(samples.length - 1, i + 1)];

      if (i > 0) {
        accumLen += Math.hypot(cur.x - prev.x, cur.z - prev.z);
      }

      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const tLen = Math.hypot(tx, tz) || 1;
      const nx = -tz / tLen;
      const nz = tx / tLen;

      const lx = cur.x - nx * halfW;
      const lz = cur.z - nz * halfW;
      const rx = cur.x + nx * halfW;
      const rz = cur.z + nz * halfW;

      const ly = getTerrainHeight(lx, lz, layout) + 0.045;
      const ry = getTerrainHeight(rx, rz, layout) + 0.045;

      vertices.push(lx, ly, lz, rx, ry, rz);
      const vCoord = accumLen / 5.0;
      uvs.push(0, vCoord, 1, vCoord);

      if (i < samples.length - 1) {
        const base = i * 2;
        indices.push(base, base + 2, base + 1);
        indices.push(base + 1, base + 2, base + 3);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, roadMat);
    mesh.receiveShadow = true;
    mesh.userData = { pathIndex, pathId: path.id };
    group.add(mesh);

    // Smooth rounded end caps
    for (const endPt of [samples[0], samples[samples.length - 1]]) {
      const capGeo = new THREE.CylinderGeometry(halfW, halfW, 0.04, 10);
      const cap = new THREE.Mesh(capGeo, roadMat);
      cap.position.set(endPt.x, getTerrainHeight(endPt.x, endPt.z, layout) + 0.032, endPt.z);
      cap.receiveShadow = true;
      group.add(cap);
    }
  });

  return group;
}

export interface LakeWaterHandle {
  mesh: THREE.Mesh;
  update: (elapsed: number) => void;
}

/**
 * Builds reflective, PBR bump-rippled animated water for Idlewood Lake.
 */
export function buildLakeWater(layout: WorldLayout): LakeWaterHandle {
  const { lake } = layout.terrain;
  const w = lake.radiusX * 2.15;
  const d = lake.radiusZ * 2.15;
  const waterGeo = new THREE.PlaneGeometry(w, d, 28, 24);
  waterGeo.rotateX(-Math.PI / 2);

  const pos = waterGeo.attributes.position as THREE.BufferAttribute;
  const baseCoords = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    baseCoords[i * 2] = pos.getX(i);
    baseCoords[i * 2 + 1] = pos.getZ(i);
  }

  const waterBump = getPbrMaterials().waterBump;
  const waterMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3f8ea8'),
    bumpMap: waterBump,
    bumpScale: 0.14,
    roughness: 0.14,
    metalness: 0.24,
    transparent: true,
    opacity: 0.84,
  });

  const mesh = new THREE.Mesh(waterGeo, waterMat);
  mesh.position.set(lake.center.x, WATER_LEVEL, lake.center.z);
  mesh.receiveShadow = true;
  mesh.name = lake.id;

  const update = (elapsed: number) => {
    waterBump.offset.set(elapsed * 0.025, elapsed * 0.018);
    for (let i = 0; i < pos.count; i++) {
      const lx = baseCoords[i * 2];
      const lz = baseCoords[i * 2 + 1];
      const wave =
        Math.sin(lx * 0.22 + elapsed * 1.45) * 0.04 +
        Math.cos(lz * 0.27 - elapsed * 1.15) * 0.035;
      pos.setY(i, wave);
    }
    pos.needsUpdate = true;
    waterGeo.computeVertexNormals();
  };

  return { mesh, update };
}

/**
 * Textured cobblestone pavers scattered softly around the crossroads hub.
 */
export function buildPathAccents(layout: WorldLayout): THREE.Group {
  const group = new THREE.Group();
  const cobbleMat = getPbrMaterials().roughStone;

  const hub = layout.zones.find((z) => z.id === 'crossroads_hub');
  if (hub) {
    const stoneGeo = new THREE.CylinderGeometry(0.45, 0.52, 0.07, 6);
    const count = 44;
    const inst = new THREE.InstancedMesh(stoneGeo, cobbleMat, count);
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const angle = i * 2.39996;
      const rad = 1.4 + Math.sqrt(i / count) * 14.5;
      const sx = hub.center.x + Math.cos(angle) * rad;
      const sz = hub.center.z + Math.sin(angle) * rad;
      const sy = getTerrainHeight(sx, sz, layout);
      dummy.position.set(sx, sy + 0.02, sz);
      dummy.rotation.set(0, angle, 0);
      const scale = 0.65 + ((i * 37) % 10) * 0.06;
      dummy.scale.set(scale * 1.15, 1, scale * 0.85);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  }

  return group;
}
