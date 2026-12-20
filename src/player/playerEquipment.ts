import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  EQUIP_SLOTS,
  type EquipSlotId,
  type ItemStack,
} from '../systems/inventorySystem.ts';
import type { CharacterAppearance, ShirtStyleId } from '../systems/saveSystem.ts';
import { enableShadows, flatMat, type PlayerRig } from '../world/assets.ts';
import { getPbrMaterials } from '../world/textures.ts';

export interface EquippedSlotVisibility {
  hasBack: boolean;
  hasShoulders: boolean;
  hasBelt: boolean;
  hasChest: boolean;
  hasHands?: boolean;
}

const shirtTextureCache = new Map<string, THREE.CanvasTexture>();
const MAX_SHIRT_TEX_CACHE = 32;

function toCssHex(color: THREE.Color): string {
  return `#${color.getHexString()}`;
}

/**
 * Generates crisp, matte OSRS-inspired medieval Shirt Style CanvasTextures baked with the
 * player's exact Tunic color and Skin color:
 * - Dynamic Collared Shirt colors derived from tunicHex (never hardcoded white).
 * - Smooth anti-aliased horizontal back-neck edge on Plain Tunic (no jagged diagonal curve).
 * - Clean back panels on Laced Vest & Trimmed Jerkin (no vertical center line or fake waist belt).
 */
function getShirtStyleTexture(
  style: ShirtStyleId,
  tunicHex: string,
  skinHex: string,
): THREE.CanvasTexture {
  const key = `${style}|${tunicHex.toLowerCase()}|${skinHex.toLowerCase()}`;
  const existing = shirtTextureCache.get(key);
  if (existing) return existing;

  if (shirtTextureCache.size >= MAX_SHIRT_TEX_CACHE) {
    const oldestKey = shirtTextureCache.keys().next().value;
    if (oldestKey) {
      shirtTextureCache.get(oldestKey)?.dispose();
      shirtTextureCache.delete(oldestKey);
    }
  }

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const baseCol = new THREE.Color(tunicHex);
  const lum = 0.299 * baseCol.r + 0.587 * baseCol.g + 0.114 * baseCol.b;
  const darkerTrim = toCssHex(baseCol.clone().multiplyScalar(lum < 0.12 ? 1.35 : 0.72));
  const collarFill = toCssHex(
    lum > 0.62
      ? baseCol.clone().multiplyScalar(0.84)
      : baseCol.clone().lerp(new THREE.Color('#efe4cc'), 0.36),
  );
  const collarEdge = toCssHex(baseCol.clone().multiplyScalar(0.58));

  // Base tunic fill
  ctx.fillStyle = tunicHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle matte medieval linen weave over the tunic panels (x >= 20)
  for (let y = 0; y < size; y += 4) {
    for (let x = 20; x < size; x += 4) {
      const alt = ((x >> 2) + (y >> 2)) % 2 === 0;
      ctx.fillStyle = alt ? 'rgba(255,255,255,0.05)' : 'rgba(24,18,12,0.06)';
      ctx.fillRect(x, y, 4, 4);
    }
  }

  const frontLeft = 24;
  const frontW = 96;
  const frontCx = frontLeft + frontW / 2; // 72
  const backLeft = 136;
  const backW = 96;

  const drawFrontClipped = (fn: () => void) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(frontLeft, 0, frontW, size);
    ctx.clip();
    fn();
    ctx.restore();
  };

  const drawBackClipped = (fn: () => void) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(backLeft, 0, backW, size);
    ctx.clip();
    fn();
    ctx.restore();
  };

  // Clean horizontal anti-aliased back collar line (avoids jagged/saw-toothed UV seam on back of neck!)
  const drawSmoothBackNeckline = (skinDepthPx: number) => {
    drawBackClipped(() => {
      if (skinDepthPx > 0) {
        const grad = ctx.createLinearGradient(0, 0, 0, skinDepthPx + 6);
        grad.addColorStop(0, skinHex);
        grad.addColorStop(0.75, skinHex);
        grad.addColorStop(1, tunicHex);
        ctx.fillStyle = grad;
        ctx.fillRect(backLeft, 0, backW, skinDepthPx + 6);
      }
      ctx.fillStyle = 'rgba(36, 24, 14, 0.28)';
      ctx.fillRect(backLeft, skinDepthPx + 4, backW, 3);
    });
  };

  // Clean front open collar cutout (rounded scoop or V-neck) exposing exact Skin color
  const drawFrontOpenCollar = (kind: 'scoop' | 'vneck', depth: number, halfWidth: number) => {
    drawFrontClipped(() => {
      ctx.fillStyle = skinHex;
      ctx.beginPath();
      if (kind === 'vneck') {
        ctx.moveTo(frontCx - halfWidth, 0);
        ctx.lineTo(frontCx + halfWidth, 0);
        ctx.lineTo(frontCx, depth);
        ctx.closePath();
      } else {
        ctx.moveTo(frontCx - halfWidth, 0);
        ctx.lineTo(frontCx + halfWidth, 0);
        ctx.quadraticCurveTo(frontCx + halfWidth * 0.72, depth, frontCx, depth);
        ctx.quadraticCurveTo(frontCx - halfWidth * 0.72, depth, frontCx - halfWidth, 0);
        ctx.closePath();
      }
      ctx.fill();

      ctx.strokeStyle = 'rgba(36, 24, 14, 0.45)';
      ctx.lineWidth = 3;
      ctx.stroke();
    });
  };

  if (style === 'plain_tunic') {
    // Open rounded scoop collar on front + smooth clean horizontal back collar (zero jaggedness)
    drawFrontOpenCollar('scoop', 42, 23);
    drawSmoothBackNeckline(0);
    drawFrontClipped(() => {
      ctx.fillStyle = 'rgba(32, 22, 14, 0.16)';
      ctx.fillRect(frontLeft, size - 18, frontW, 6);
    });
    drawBackClipped(() => {
      ctx.fillStyle = 'rgba(32, 22, 14, 0.16)';
      ctx.fillRect(backLeft, size - 18, backW, 6);
    });
  } else if (style === 'laced_vest') {
    // Classic OSRS Laced Vest: open Skin V-neck with crisscross laces; completely clean back (no center line!)
    drawFrontOpenCollar('vneck', 92, 21);
    drawSmoothBackNeckline(0);
    drawFrontClipped(() => {
      ctx.fillStyle = 'rgba(34, 22, 12, 0.44)';
      ctx.fillRect(frontCx - 38, 12, 6, size - 24);
      ctx.fillRect(frontCx + 32, 12, 6, size - 24);

      ctx.strokeStyle = '#e7d7b5';
      ctx.lineWidth = 3.5;
      for (let ly = 18; ly <= 70; ly += 16) {
        const taper = Math.max(5, 18 * (1 - ly / 102));
        ctx.beginPath();
        ctx.moveTo(frontCx - taper, ly);
        ctx.lineTo(frontCx + taper, ly + 11);
        ctx.moveTo(frontCx + taper, ly);
        ctx.lineTo(frontCx - taper, ly + 11);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(34, 22, 12, 0.30)';
      ctx.fillRect(frontLeft, size - 20, frontW, 8);
    });
    drawBackClipped(() => {
      // Clean solid woven back with matching hem trim only (no center vertical line)
      ctx.fillStyle = 'rgba(34, 22, 12, 0.30)';
      ctx.fillRect(backLeft, size - 20, backW, 8);
    });
  } else if (style === 'trimmed_jerkin') {
    // Clean vertical front placket & gold trim/stitching running straight down to the pants (no waist belt mimic!)
    drawFrontClipped(() => {
      ctx.fillStyle = 'rgba(38, 24, 12, 0.58)';
      ctx.fillRect(frontCx - 10, 14, 20, size - 14);

      ctx.fillStyle = '#e3cc98';
      ctx.fillRect(frontCx - 13, 16, 3, size - 16);
      ctx.fillRect(frontCx + 10, 16, 3, size - 16);

      for (let sy = 44; sy <= size - 14; sy += 30) {
        ctx.fillStyle = '#d8be80';
        ctx.beginPath();
        ctx.arc(frontCx, sy, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    drawFrontOpenCollar('scoop', 24, 19);
    drawSmoothBackNeckline(0);
  } else if (style === 'collared_shirt') {
    // Dynamic tinted collar derived from selected Shirt color + crisp exposed Skin throat V-neck
    drawFrontOpenCollar('vneck', 42, 17);
    drawFrontClipped(() => {
      // Folded lapel flaps tinted cleanly from selected shirt color (never hardcoded white!)
      ctx.fillStyle = collarFill;
      ctx.strokeStyle = collarEdge;
      ctx.lineWidth = 2.5;

      ctx.beginPath();
      ctx.moveTo(frontCx - 32, 2);
      ctx.lineTo(frontCx - 2, 48);
      ctx.lineTo(frontCx - 17, 58);
      ctx.lineTo(frontCx - 40, 22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(frontCx + 32, 2);
      ctx.lineTo(frontCx + 2, 48);
      ctx.lineTo(frontCx + 17, 58);
      ctx.lineTo(frontCx + 40, 22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Subtle shaded placket & buttons below collar
      ctx.fillStyle = darkerTrim;
      ctx.fillRect(frontCx - 5, 48, 10, 124);
      for (let by = 68; by <= 156; by += 26) {
        ctx.fillStyle = collarFill;
        ctx.beginPath();
        ctx.arc(frontCx, by, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    drawBackClipped(() => {
      // Clean folded back collar band matching the dynamic shirt collar shade
      ctx.fillStyle = collarFill;
      ctx.fillRect(backLeft + 10, 2, backW - 20, 18);
      ctx.strokeStyle = collarEdge;
      ctx.lineWidth = 2;
      ctx.strokeRect(backLeft + 10, 2, backW - 20, 18);
    });
  }

  // Neutral pure white left strip (u ∈ [0, 0.0625]) for all non-torso vertices
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 16, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  shirtTextureCache.set(key, tex);
  return tex;
}

type BodyTriKind =
  | 'neck'
  | 'arm'
  | 'pants'
  | 'boots'
  | 'shirt_tail'
  | 'torso_front'
  | 'torso_back'
  | 'torso_side'
  | 'other';

interface CachedBodyMeshData {
  origPositions: Float32Array;
  origCells: Uint8Array;
  origColors: Float32Array;
  triKinds: BodyTriKind[];
  triAvgX: Float32Array;
  triAvgAX: Float32Array;
  triAvgY: Float32Array;
  triIsBakedBelt: Uint8Array;
  triIsBakedSash: Uint8Array;
  triIsStrap: Uint8Array;
}

/**
 * Converts Body (Cube.001) to non-indexed per-triangle geometry once so every region boundary
 * (hands/wrists, sleeves/arms, neck/collar, underarm/torso, waist shirt-tail cutoff, pants/boots)
 * is razor-sharp with ZERO vertex-color gradient bleed and ZERO UV-seam stretching.
 */
function ensureBodyMeshCache(
  mesh: THREE.Mesh,
  mat: THREE.MeshStandardMaterial,
): CachedBodyMeshData | null {
  const existing = mesh.geometry.userData.__bodyMeshCache as CachedBodyMeshData | undefined;
  if (existing) return existing;

  if (mesh.geometry.index !== null) {
    const nonIndexed = mesh.geometry.toNonIndexed();
    mesh.geometry.dispose();
    mesh.geometry = nonIndexed;
  }

  const posAttr = mesh.geometry.getAttribute('position');
  const uvAttr = mesh.geometry.getAttribute('uv');
  if (!posAttr || !uvAttr) return null;

  const count = posAttr.count;
  const triCount = Math.floor(count / 3);
  const origPositions = new Float32Array(count * 3);
  const origCells = new Uint8Array(count * 2);
  const origColors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    origPositions[i * 3] = posAttr.getX(i);
    origPositions[i * 3 + 1] = posAttr.getY(i);
    origPositions[i * 3 + 2] = posAttr.getZ(i);

    const u = THREE.MathUtils.clamp(uvAttr.getX(i), 0, 0.999);
    const v = THREE.MathUtils.clamp(uvAttr.getY(i), 0, 0.999);
    origCells[i * 2] = Math.min(15, Math.floor(u * 16));
    origCells[i * 2 + 1] = Math.min(15, Math.floor(v * 16));
  }

  const img = mat.map?.image as CanvasImageSource | undefined;
  let sampled = false;
  if (img && typeof document !== 'undefined') {
    try {
      const size = 64;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        const c = new THREE.Color();
        for (let i = 0; i < count; i++) {
          const u = THREE.MathUtils.clamp(uvAttr.getX(i), 0, 0.999);
          const v = THREE.MathUtils.clamp(uvAttr.getY(i), 0, 0.999);
          const px = Math.min(size - 1, Math.floor(u * size));
          const py = Math.min(size - 1, Math.floor(v * size));
          const idx = (py * size + px) * 4;
          c.setRGB(data[idx] / 255, data[idx + 1] / 255, data[idx + 2] / 255, THREE.SRGBColorSpace);
          origColors[i * 3] = c.r;
          origColors[i * 3 + 1] = c.g;
          origColors[i * 3 + 2] = c.b;
        }
        sampled = true;
      }
    } catch {
      // Fallback below
    }
  }
  if (!sampled) {
    for (let i = 0; i < count * 3; i++) origColors[i] = 0.72;
  }

  const triKinds: BodyTriKind[] = new Array(triCount);
  const triAvgX = new Float32Array(triCount);
  const triAvgAX = new Float32Array(triCount);
  const triAvgY = new Float32Array(triCount);
  const triIsBakedBelt = new Uint8Array(triCount);
  const triIsBakedSash = new Uint8Array(triCount);
  const triIsStrap = new Uint8Array(triCount);
  const newUvs = new Float32Array(count * 2);

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    const i1 = i0 + 1;
    const i2 = i0 + 2;

    const x0 = origPositions[i0 * 3], y0 = origPositions[i0 * 3 + 1], z0 = origPositions[i0 * 3 + 2];
    const x1 = origPositions[i1 * 3], y1 = origPositions[i1 * 3 + 1], z1 = origPositions[i1 * 3 + 2];
    const x2 = origPositions[i2 * 3], y2 = origPositions[i2 * 3 + 1], z2 = origPositions[i2 * 3 + 2];

    const avgX = (x0 + x1 + x2) / 3;
    const avgY = (y0 + y1 + y2) / 3;
    const avgZ = (z0 + z1 + z2) / 3;
    const avgAX = (Math.abs(x0) + Math.abs(x1) + Math.abs(x2)) / 3;
    const maxAX = Math.max(Math.abs(x0), Math.abs(x1), Math.abs(x2));
    const maxY = Math.max(y0, y1, y2);
    triAvgX[t] = avgX;
    triAvgAX[t] = avgAX;
    triAvgY[t] = avgY;

    let pantsVotes = 0;
    let bootVotes = 0;
    let neckCellVotes = 0;
    let beltVotes = 0;
    let sashVotes = 0;
    let strapVotes = 0;
    let shirtVotes = 0;
    for (const vi of [i0, i1, i2]) {
      const col = origCells[vi * 2];
      const row = origCells[vi * 2 + 1];
      if (col === 9 && row === 15) pantsVotes++;
      if (col === 13 && (row === 10 || row === 12)) bootVotes++;
      if (col === 13 && row === 3) neckCellVotes++;
      if (col === 13 && row === 9) beltVotes++;
      if (col === 0 && row === 6) sashVotes++;
      if (col === 13 && row === 10) strapVotes++;
      if (col === 13 && row === 0) shirtVotes++;
    }

    const isBakedBelt = beltVotes >= 2 && avgY >= 0.68 && avgY <= 0.84 && avgAX < 0.27;
    const isBakedSash = sashVotes >= 2 && avgY >= 0.48 && avgY <= 0.85 && avgAX < 0.27;
    const isStrap = strapVotes >= 2 && avgY > 0.78 && avgAX < 0.27;
    triIsBakedBelt[t] = isBakedBelt ? 1 : 0;
    triIsBakedSash[t] = isBakedSash ? 1 : 0;
    triIsStrap[t] = isStrap ? 1 : 0;

    let kind: BodyTriKind = 'other';
    if (neckCellVotes >= 1 || (avgY > 1.282 && avgAX < 0.125)) {
      kind = 'neck';
    } else if (avgAX > 0.25 && avgY >= 0.98) {
      kind = 'arm';
    } else if (avgY <= 0.305 && bootVotes >= 1) {
      kind = 'boots';
    } else if (pantsVotes >= 2 && avgY < 0.75 && avgAX < 0.30) {
      kind = 'pants';
    } else if (maxY < 0.78 && avgAX < 0.29 && (shirtVotes >= 1 || sashVotes >= 1)) {
      // Collapse ALL 242 overhanging tunic skirt / sash-tail triangles cleanly (no partial jagged V-cut!)
      kind = 'shirt_tail';
    } else if (avgY >= 0.695 && avgY <= 1.282 && avgAX <= 0.26) {
      if (maxAX > 0.235 || Math.abs(avgZ) < 0.035) {
        kind = 'torso_side';
      } else if (avgZ >= 0.035) {
        kind = 'torso_front';
      } else {
        kind = 'torso_back';
      }
    }
    triKinds[t] = kind;

    // Assign UVs strictly across the full lowered shirt span (y: 0.652..1.282) so Shirt CanvasTextures
    // (Trimmed Jerkin placket/studs, Laced Vest stripes, Plain Tunic hem) align cleanly to the pants seam!
    for (const vi of [i0, i1, i2]) {
      if (kind === 'torso_front' || kind === 'torso_back') {
        const vx = origPositions[vi * 3];
        const rawY = origPositions[vi * 3 + 1];
        const effY = isBakedBelt && rawY < 0.755 ? 0.652 : rawY;
        const nx = THREE.MathUtils.clamp((vx + 0.22) / 0.44, 0, 1);
        const ny = THREE.MathUtils.clamp((effY - 0.652) / (1.282 - 0.652), 0, 1);
        const u = kind === 'torso_front' ? 0.10 + nx * 0.36 : 0.54 + (1 - nx) * 0.36;
        const v = 0.02 + ny * 0.96;
        newUvs[vi * 2] = u;
        newUvs[vi * 2 + 1] = v;
      } else {
        newUvs[vi * 2] = 0.025;
        newUvs[vi * 2 + 1] = 0.5;
      }
    }
  }

  mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(newUvs, 2));

  const cache: CachedBodyMeshData = {
    origPositions,
    origCells,
    origColors,
    triKinds,
    triAvgX,
    triAvgAX,
    triAvgY,
    triIsBakedBelt,
    triIsBakedSash,
    triIsStrap,
  };
  mesh.geometry.userData.__bodyMeshCache = cache;
  return cache;
}

/**
 * Builds a crisp, angular 4-sided diamond-faceted low-poly hair/beard spike along a sharp
 * polyline (no smooth curved splines), matching Default Hair (Cube.003)'s hard-faceted grammar.
 */
function createAngularBladeGeo(
  joints: ReadonlyArray<{ pos: [number, number, number]; w: number; d: number }>,
): THREE.BufferGeometry {
  const n = joints.length;
  const positions: number[] = [];
  const indices: number[] = [];

  const upFallback = new THREE.Vector3(0, 1, 0);
  const altFallback = new THREE.Vector3(1, 0, 0);
  const prev = new THREE.Vector3();
  const curr = new THREE.Vector3();
  const next = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const side = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const v = new THREE.Vector3();

  // Sharp 4-point diamond cross-section (rotated 45 deg so crisp center ridge catches flat light!)
  const ringOffsets: ReadonlyArray<[number, number]> = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ];

  for (let i = 0; i < n; i++) {
    curr.set(...joints[i].pos);
    if (i === 0) {
      next.set(...joints[1].pos);
      tan.subVectors(next, curr).normalize();
    } else if (i === n - 1) {
      prev.set(...joints[i - 1].pos);
      tan.subVectors(curr, prev).normalize();
    } else {
      prev.set(...joints[i - 1].pos);
      next.set(...joints[i + 1].pos);
      tan.subVectors(next, prev).normalize();
    }
    // Guaranteed right-handed frame: side = ref x tan, fwd = tan x side => side x fwd = +tan
    const ref = Math.abs(tan.dot(upFallback)) > 0.92 ? altFallback : upFallback;
    side.crossVectors(ref, tan).normalize();
    fwd.crossVectors(tan, side).normalize();

    const w = Math.max(0.001, joints[i].w);
    const d = Math.max(0.001, joints[i].d);
    for (const [ox, oz] of ringOffsets) {
      v.copy(curr).addScaledVector(side, ox * w).addScaledVector(fwd, oz * d);
      positions.push(v.x, v.y, v.z);
    }
  }

  for (let i = 0; i < n - 1; i++) {
    const r0 = i * 4;
    const r1 = (i + 1) * 4;
    for (let j = 0; j < 4; j++) {
      const jn = (j + 1) % 4;
      // Outward CCW winding when side x fwd = +tan: (r0+j -> r0+jn -> r1+j) points radially outward!
      indices.push(r0 + j, r0 + jn, r1 + j);
      indices.push(r1 + j, r0 + jn, r1 + jn);
    }
  }

  // Cap base (-tan outward) & tip (+tan outward) cleanly
  const baseCenter = positions.length / 3;
  positions.push(...joints[0].pos);
  for (let j = 0; j < 4; j++) {
    indices.push(baseCenter, (j + 1) % 4, j);
  }
  const tipCenter = positions.length / 3;
  positions.push(...joints[n - 1].pos);
  const lastRing = (n - 1) * 4;
  for (let j = 0; j < 4; j++) {
    indices.push(tipCenter, lastRing + j, lastRing + ((j + 1) % 4));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  const nonIdx = geo.toNonIndexed();
  nonIdx.computeVertexNormals();
  return nonIdx;
}

/**
 * Builds a sharp-faceted solid closed trapezoidal low-poly wedge (6 strictly outward-wound planar faces)
 * for chiseled bangs, jaw plates, sideburns, and solid beard shells matching Default Hair.
 */
function createAngularWedgeGeo(
  topW: number,
  botW: number,
  height: number,
  topD: number,
  botD: number,
  shearZ = 0,
): THREE.BufferGeometry {
  const hh = height * 0.5;
  const tw = topW * 0.5;
  const bw = botW * 0.5;
  const td = topD * 0.5;
  const bd = botD * 0.5;

  // 8 corners: 0..3 top, 4..7 bottom
  const verts = [
    [-tw, hh, -td],
    [tw, hh, -td],
    [tw, hh, td],
    [-tw, hh, td],
    [-bw, -hh, -bd + shearZ],
    [bw, -hh, -bd + shearZ],
    [bw, -hh, bd + shearZ],
    [-bw, -hh, bd + shearZ],
  ];
  // Strictly outward CCW winding on all 6 faces (no inside-out backface culling!)
  const faces = [
    [0, 3, 2, 1], // top (+Y)
    [4, 5, 6, 7], // bottom (-Y)
    [3, 7, 6, 2], // front (+Z)
    [1, 5, 4, 0], // back (-Z)
    [0, 4, 7, 3], // left (-X)
    [2, 6, 5, 1], // right (+X)
  ];
  const positions: number[] = [];
  for (const [a, b, c, d] of faces) {
    positions.push(...verts[a], ...verts[b], ...verts[c]);
    positions.push(...verts[a], ...verts[c], ...verts[d]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a dense, solid, closed 12-sided flat-faceted angular crown shell enclosing player_01.glb's Head
 * with generous temple/side/nape coverage so the skull never clips through flat facets.
 */
function createAngularCrownGeo(options?: {
  radiusX?: number;
  radiusZ?: number;
  crownH?: number;
  napeDrop?: number;
  sideDrop?: number;
  sweptBack?: number;
}): THREE.BufferGeometry {
  const rx = options?.radiusX ?? 0.216;
  const rz = options?.radiusZ ?? 0.214;
  const crownH = options?.crownH ?? 0.175;
  const napeDrop = options?.napeDrop ?? 0.155;
  const sideDrop = options?.sideDrop ?? 0.065;
  const sweptBack = options?.sweptBack ?? 0.0;

  // 12-sided angular polygonal shell (apothem = 0.966*r > 0.206 vs Head 0.186 => zero clipping!)
  const sides = 12;
  const rings: Array<Array<[number, number, number]>> = [[], [], []];
  for (let i = 0; i < sides; i++) {
    const ang = ((i + 0.5) / sides) * Math.PI * 2;
    const sx = Math.sin(ang);
    const cz = Math.cos(ang);
    const isBack = cz < -0.18;
    const isFront = cz > 0.42;

    // Ring 0: lower hairline rim (drops deeply at nape & covers upper ears/temples cleanly)
    const y0 = isBack ? -napeDrop : isFront ? 0.036 : -sideDrop;
    const r0X = rx * (isBack ? 1.0 : 1.01);
    const r0Z = rz * (isBack ? 1.04 : 0.99);
    rings[0].push([sx * r0X, y0, cz * r0Z - sweptBack * 0.35]);

    // Ring 1: crisp mid-upper faceted shoulder ridge
    rings[1].push([sx * rx * 0.98, crownH * 0.6, cz * rz * 0.98 - sweptBack * 0.75]);

    // Ring 2: crisp beveled top crown ring
    rings[2].push([sx * rx * 0.56, crownH, cz * rz * 0.58 - sweptBack]);
  }

  const positions: number[] = [];
  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };

  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < sides; i++) {
      const inx = (i + 1) % sides;
      pushTri(rings[r][i], rings[r][inx], rings[r + 1][inx]);
      pushTri(rings[r][i], rings[r + 1][inx], rings[r + 1][i]);
    }
  }
  const topCenter: [number, number, number] = [0, crownH + 0.022, -sweptBack];
  const botCenter: [number, number, number] = [0, -0.02, -sweptBack * 0.25];
  for (let i = 0; i < sides; i++) {
    const inx = (i + 1) % sides;
    pushTri(rings[2][i], rings[2][inx], topCenter);
    pushTri(rings[0][inx], rings[0][i], botCenter);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds/updates crisp, dense, angular flat-shaded low-poly Hair Styles (Ponytail, Short Crop, Slick Back, Long)
 * and solid Facial Hair (Mustache, Goatee, Full Beard, Long Beard) attached to the player's Head bone (spine.006),
 * matching the coverage and hard-faceted visual grammar of Default Hair (Cube.003) and synced to appearance.hairColor.
 */
function syncHeadHairAndBeardAttachments(
  modelRoot: THREE.Object3D,
  appearance: CharacterAppearance,
): void {
  let headBone: THREE.Object3D | null = null;
  modelRoot.traverse((obj) => {
    if (obj instanceof THREE.Bone && obj.name.toLowerCase() === 'spine.006') {
      headBone = obj;
    }
  });
  const parent: THREE.Object3D = headBone ?? modelRoot;
  const yBase = headBone ? 0 : 1.337;
  const zBase = headBone ? 0 : 0.018;

  let container = parent.getObjectByName('custom_head_grooming') as THREE.Group | undefined;
  if (!container) {
    container = new THREE.Group();
    container.name = 'custom_head_grooming';
    container.position.set(0, yBase, zBase);

    // Hard flat-shaded DoubleSide matte material matching Cube.003 (Default Hair) with zero see-through seams
    const hairMat = new THREE.MeshStandardMaterial({
      color: appearance.hairColor,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true,
      side: THREE.DoubleSide,
    });
    const bandMat = getPbrMaterials().timberDark;
    const ironMat = getPbrMaterials().coolForgedIron;

    const addHairMesh = (
      g: THREE.Group,
      geo: THREE.BufferGeometry,
      pos: [number, number, number] = [0, 0, 0],
      rot?: [number, number, number],
      scale?: [number, number, number],
    ) => {
      const m = new THREE.Mesh(geo, hairMat);
      m.name = 'groom_hair_part';
      m.position.set(pos[0], pos[1], pos[2]);
      if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
      if (scale) m.scale.set(scale[0], scale[1], scale[2]);
      g.add(m);
      return m;
    };

    // --- HAIR STYLES (dense overlapping angular flat-shaded clumps — zero bald spots or side clipping!) ---

    // 1. Ponytail (paired with Default Hair): hexagonal leather band + dense 8-clump layered angular ponytail
    const ponytail = new THREE.Group();
    ponytail.name = 'hair_style_ponytail';
    ponytail.position.set(0, 0.305, -0.172);
    const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.042, 6), bandMat);
    tie.rotation.x = Math.PI / 2 + 0.32;
    tie.position.set(0, 0, -0.018);
    ponytail.add(tie);

    // Core chunky diamond-faceted tail
    addHairMesh(
      ponytail,
      createAngularBladeGeo([
        { pos: [0, 0.01, 0.005], w: 0.056, d: 0.052 },
        { pos: [0, -0.025, -0.095], w: 0.105, d: 0.088 },
        { pos: [0, -0.185, -0.168], w: 0.092, d: 0.074 },
        { pos: [0, -0.34, -0.178], w: 0.052, d: 0.042 },
        { pos: [0, -0.46, -0.155], w: 0.005, d: 0.005 },
      ]),
    );
    // 7 dense overlapping outer blades fanning around top, flanks, and underside for full silhouette from every angle
    const ponyBlades: Array<{ dx: number; dy: number; dz: number; len: number; w: number }> = [
      { dx: 0, dy: 0.032, dz: -0.038, len: 0.94, w: 0.064 },
      { dx: -0.068, dy: 0.012, dz: -0.014, len: 0.88, w: 0.054 },
      { dx: 0.068, dy: 0.012, dz: -0.014, len: 0.88, w: 0.054 },
      { dx: -0.048, dy: -0.012, dz: -0.048, len: 1.05, w: 0.052 },
      { dx: 0.048, dy: -0.012, dz: -0.048, len: 1.05, w: 0.052 },
      { dx: -0.028, dy: -0.028, dz: -0.012, len: 0.82, w: 0.048 },
      { dx: 0.028, dy: -0.028, dz: -0.012, len: 0.82, w: 0.048 },
    ];
    for (const pb of ponyBlades) {
      addHairMesh(
        ponytail,
        createAngularBladeGeo([
          { pos: [pb.dx * 0.25, pb.dy * 0.4, -0.012], w: pb.w * 0.55, d: pb.w * 0.45 },
          { pos: [pb.dx * 1.02, -0.05 + pb.dy, -0.105 + pb.dz * 0.5], w: pb.w, d: pb.w * 0.78 },
          { pos: [pb.dx * 1.2, -0.22 * pb.len + pb.dy * 0.4, -0.174 + pb.dz], w: pb.w * 0.76, d: pb.w * 0.62 },
          { pos: [pb.dx * 0.62, -0.42 * pb.len, -0.162 + pb.dz * 0.55], w: 0.005, d: 0.005 },
        ]),
      );
    }
    container.add(ponytail);

    // 2. Short Crop (replaces Default Hair): full-coverage 12-sided faceted base + dense overlapping crown, bangs, sides & nape
    const shortCrop = new THREE.Group();
    shortCrop.name = 'hair_style_short_crop';
    addHairMesh(
      shortCrop,
      createAngularCrownGeo({
        radiusX: 0.216,
        radiusZ: 0.214,
        crownH: 0.172,
        napeDrop: 0.155,
        sideDrop: 0.068,
        sweptBack: 0.008,
      }),
      [0, 0.274, -0.006],
    );
    // Upper crown interlocking choppy tufts (adds Default-Hair-level faceted volume on top!)
    for (let i = -2; i <= 2; i++) {
      const cx = i * 0.066;
      addHairMesh(
        shortCrop,
        createAngularBladeGeo([
          { pos: [cx * 0.7, 0.452 - Math.abs(i) * 0.014, -0.11], w: 0.074, d: 0.044 },
          { pos: [cx * 0.9, 0.458 - Math.abs(i) * 0.016, 0.045], w: 0.078, d: 0.046 },
          { pos: [cx * 1.0, 0.398 - Math.abs(i) * 0.015, 0.175 - Math.abs(i) * 0.018], w: 0.005, d: 0.005 },
        ]),
      );
    }
    // 7 tightly overlapping choppy forehead fringe spikes matching Default Hair
    const cropSpikes: Array<[number, number, number, number]> = [
      [-0.165, 0.062, 0.305, 0.145],
      [-0.11, 0.068, 0.295, 0.184],
      [-0.052, 0.074, 0.282, 0.204],
      [0.008, 0.078, 0.278, 0.208],
      [0.066, 0.072, 0.288, 0.198],
      [0.12, 0.066, 0.298, 0.18],
      [0.168, 0.06, 0.308, 0.142],
    ];
    for (const [fx, w, tipY, tipZ] of cropSpikes) {
      addHairMesh(
        shortCrop,
        createAngularBladeGeo([
          { pos: [fx * 0.78, 0.432, 0.02], w: w * 0.85, d: 0.044 },
          { pos: [fx * 0.96, 0.382, 0.142 - Math.abs(fx) * 0.18], w: w, d: 0.038 },
          { pos: [fx * 1.02, tipY, tipZ], w: 0.005, d: 0.005 },
        ]),
      );
    }
    // Dense overlapping side/temple clumps hugging both sides with zero gaps or head clipping
    for (const s of [-1, 1]) {
      const sideClumps: Array<[number, number, number, number]> = [
        [0.08, 0.365, 0.162, 0.062],
        [-0.01, 0.372, 0.155, 0.074],
        [-0.10, 0.362, 0.148, 0.078],
      ];
      for (const [cz, topY, botY, d] of sideClumps) {
        addHairMesh(
          shortCrop,
          createAngularBladeGeo([
            { pos: [s * 0.198, topY, cz], w: 0.044, d },
            { pos: [s * 0.214, (topY + botY) * 0.5, cz + 0.006], w: 0.046, d: d * 0.95 },
            { pos: [s * 0.195, botY, cz + 0.012], w: 0.005, d: 0.005 },
          ]),
        );
      }
      // Solid chiseled sideburn wedge connecting temple clump smoothly down along cheek
      addHairMesh(
        shortCrop,
        createAngularWedgeGeo(0.056, 0.028, 0.165, 0.115, 0.052, 0.015),
        [s * 0.196, 0.228, 0.022],
        [0, 0, -s * 0.06],
      );
    }
    // 6 tightly overlapping nape wedges wrapping the entire back hairline
    for (let i = -2.5; i <= 2.5; i += 1) {
      const nx = i * 0.062;
      addHairMesh(
        shortCrop,
        createAngularWedgeGeo(0.095, 0.065, 0.145, 0.068, 0.036, 0.014),
        [nx, 0.168, -0.196 + Math.abs(nx) * 0.24],
        [0.12, nx * 1.5, 0],
      );
    }
    container.add(shortCrop);

    // 3. Slick Back (replaces Default Hair): dense swept 12-sided base + 9 tightly packed swept crest ridges + thick swept sides
    const slickBack = new THREE.Group();
    slickBack.name = 'hair_style_slick_back';
    addHairMesh(
      slickBack,
      createAngularCrownGeo({
        radiusX: 0.217,
        radiusZ: 0.222,
        crownH: 0.188,
        napeDrop: 0.172,
        sideDrop: 0.075,
        sweptBack: 0.038,
      }),
      [0, 0.276, -0.012],
    );
    // 9 wide, tightly overlapping swept-back angular crest ridges (no sparse gaps between strands!)
    for (let i = -4; i <= 4; i++) {
      const rx = i * 0.045;
      const absI = Math.abs(i);
      const lift = (1 - absI * 0.16) * 0.058;
      const zFront = 0.162 - absI * 0.024;
      const zBack = -0.225 + absI * 0.016;
      addHairMesh(
        slickBack,
        createAngularBladeGeo([
          { pos: [rx * 0.88, 0.352 - absI * 0.014, zFront], w: 0.052, d: 0.036 },
          { pos: [rx * 0.94, 0.452 + lift, 0.048 - absI * 0.01], w: 0.064, d: 0.052 },
          { pos: [rx * 1.0, 0.438 + lift * 0.55, -0.115], w: 0.062, d: 0.05 },
          { pos: [rx * 0.96, 0.285 - absI * 0.008, zBack], w: 0.054, d: 0.042 },
          { pos: [rx * 0.78, 0.112 + absI * 0.012, zBack + 0.018], w: 0.005, d: 0.005 },
        ]),
      );
    }
    // 3 thick overlapping swept temple/side blades per side completely covering sides & temples
    for (const s of [-1, 1]) {
      const sweptRows: Array<[number, number, number]> = [
        [0.342, 0.288, 0.052],
        [0.275, 0.212, 0.056],
        [0.205, 0.142, 0.048],
      ];
      for (const [yFront, yBack, d] of sweptRows) {
        addHairMesh(
          slickBack,
          createAngularBladeGeo([
            { pos: [s * 0.194, yFront, 0.088], w: 0.038, d },
            { pos: [s * 0.216, (yFront + yBack) * 0.54, -0.025], w: 0.046, d: d * 1.1 },
            { pos: [s * 0.206, yBack + 0.015, -0.148], w: 0.042, d: d * 0.92 },
            { pos: [s * 0.142, yBack - 0.045, -0.208], w: 0.005, d: 0.005 },
          ]),
        );
      }
      // Solid swept temple filler wedge guaranteeing zero head clipping behind brows
      addHairMesh(
        slickBack,
        createAngularWedgeGeo(0.052, 0.042, 0.175, 0.185, 0.155, -0.022),
        [s * 0.198, 0.262, -0.035],
        [0, 0, -s * 0.05],
      );
    }
    container.add(slickBack);

    // 4. Long Hair (paired with Default Hair): crisp angular faceted shoulder-length blades cascading down back & sides
    const longHair = new THREE.Group();
    longHair.name = 'hair_style_long_hair';
    // 7 staggered diamond-faceted back hair blades ending in crisp V-tips
    for (let i = -3; i <= 3; i++) {
      const bx = i * 0.058;
      const baseZ = -0.172 + Math.abs(i) * 0.018;
      const tipY = -0.22 + Math.abs(i) * 0.025 + (i % 2 === 0 ? -0.035 : 0.015);
      addHairMesh(
        longHair,
        createAngularBladeGeo([
          { pos: [bx * 0.85, 0.30, baseZ + 0.022], w: 0.048, d: 0.034 },
          { pos: [bx * 1.02, 0.12, baseZ - 0.024], w: 0.058, d: 0.042 },
          { pos: [bx * 1.15, -0.06, baseZ - 0.048], w: 0.05, d: 0.034 },
          { pos: [bx * 1.08, tipY, baseZ - 0.032], w: 0.004, d: 0.004 },
        ]),
      );
    }
    // 2 pairs of crisp angular jaw-framing side blades
    for (const s of [-1, 1]) {
      addHairMesh(
        longHair,
        createAngularBladeGeo([
          { pos: [s * 0.178, 0.295, 0.022], w: 0.036, d: 0.046 },
          { pos: [s * 0.212, 0.13, 0.012], w: 0.044, d: 0.054 },
          { pos: [s * 0.216, -0.05, -0.024], w: 0.036, d: 0.044 },
          { pos: [s * 0.188, -0.205, -0.012], w: 0.004, d: 0.004 },
        ]),
      );
      addHairMesh(
        longHair,
        createAngularBladeGeo([
          { pos: [s * 0.188, 0.275, -0.068], w: 0.038, d: 0.048 },
          { pos: [s * 0.215, 0.095, -0.105], w: 0.046, d: 0.052 },
          { pos: [s * 0.198, -0.175, -0.128], w: 0.004, d: 0.004 },
        ]),
      );
    }
    container.add(longHair);

    // --- FACIAL HAIR (solid outward-wound faceted shells + gap-free continuous mustache!) ---
    // Head front face sits at z ≈ +0.168, upper lip y ≈ +0.116, chin bottom y ≈ +0.016 relative to spine.006

    const addContinuousAngularMustache = (target: THREE.Group, scale = 1.0, droop = 0.0) => {
      // ONE continuous 5-joint faceted strip spanning cleanly left-to-right across center (zero vertical split!)
      addHairMesh(
        target,
        createAngularBladeGeo([
          { pos: [-0.116, 0.086 - droop, 0.146], w: 0.005, d: 0.005 },
          { pos: [-0.056, 0.118, 0.184], w: 0.028 * scale, d: 0.024 * scale },
          { pos: [0, 0.125, 0.188], w: 0.028 * scale, d: 0.025 * scale },
          { pos: [0.056, 0.118, 0.184], w: 0.028 * scale, d: 0.024 * scale },
          { pos: [0.116, 0.086 - droop, 0.146], w: 0.005, d: 0.005 },
        ]),
      );
      // Solid chiseled center bridge under the nose ensuring 100% seamless fill across x = 0
      addHairMesh(
        target,
        createAngularWedgeGeo(0.072 * scale, 0.092 * scale, 0.038 * scale, 0.046 * scale, 0.042 * scale, 0.004),
        [0, 0.122, 0.178],
        [0.08, 0, 0],
      );
    };

    // 1. Mustache: one continuous solid angular strip centered under the nose
    const mustache = new THREE.Group();
    mustache.name = 'facial_hair_mustache';
    addContinuousAngularMustache(mustache, 1.04, 0.008);
    container.add(mustache);

    // 2. Goatee: continuous angular mustache + solid chiseled chin wedge + sharp central diamond spike
    const goatee = new THREE.Group();
    goatee.name = 'facial_hair_goatee';
    addContinuousAngularMustache(goatee, 0.96, 0.014);
    addHairMesh(
      goatee,
      createAngularWedgeGeo(0.118, 0.072, 0.098, 0.058, 0.044, -0.01),
      [0, 0.042, 0.158],
      [0.12, 0, 0],
    );
    addHairMesh(
      goatee,
      createAngularBladeGeo([
        { pos: [0, 0.074, 0.182], w: 0.046, d: 0.028 },
        { pos: [0, 0.018, 0.184], w: 0.042, d: 0.03 },
        { pos: [0, -0.044, 0.16], w: 0.005, d: 0.005 },
      ]),
    );
    container.add(goatee);

    // 3. Full Beard: solid closed outward-wound faceted jaw/chin shell + dense overlapping chin spikes & cheeks
    const buildAngularBeardBase = (target: THREE.Group, extraDrop = false) => {
      addContinuousAngularMustache(target, 1.14, 0.016);

      // Solid wide central chin block hugging the chin & lower mouth with generous depth overlap into Head
      addHairMesh(
        target,
        createAngularWedgeGeo(0.215, 0.145, extraDrop ? 0.172 : 0.142, 0.118, 0.084, -0.014),
        [0, extraDrop ? 0.024 : 0.038, 0.128],
        [0.1, 0, 0],
      );
      // Solid bottom under-chin cap closing the underside completely so no angle shows a hollow void
      addHairMesh(
        target,
        createAngularWedgeGeo(0.26, 0.16, 0.078, 0.165, 0.105, 0.02),
        [0, 0.008, 0.085],
        [0.16, 0, 0],
      );
      // Solid overlapping left & right jaw flank blocks + thick cheek-to-sideburn connectors
      for (const s of [-1, 1]) {
        addHairMesh(
          target,
          createAngularWedgeGeo(0.155, 0.108, 0.142, 0.105, 0.074, -0.012),
          [s * 0.124, 0.056, 0.102],
          [0.08, s * 0.68, -s * 0.05],
        );
        addHairMesh(
          target,
          createAngularWedgeGeo(0.068, 0.082, 0.158, 0.118, 0.122, 0.016),
          [s * 0.168, 0.138, 0.062],
          [0, s * 0.14, -s * 0.04],
        );
      }
      // 5 overlapping sharp angular front/jaw beard spikes for crisp Default-Hair faceted texture
      const chinDrop = extraDrop ? -0.105 : -0.058;
      addHairMesh(
        target,
        createAngularBladeGeo([
          { pos: [0, 0.092, 0.184], w: 0.072, d: 0.042 },
          { pos: [0, 0.005, 0.188], w: 0.064, d: 0.044 },
          { pos: [0, chinDrop, 0.164], w: 0.005, d: 0.005 },
        ]),
      );
      for (const s of [-1, 1]) {
        addHairMesh(
          target,
          createAngularBladeGeo([
            { pos: [s * 0.068, 0.096, 0.172], w: 0.058, d: 0.038 },
            { pos: [s * 0.058, 0.014, 0.174], w: 0.052, d: 0.038 },
            { pos: [s * 0.038, chinDrop + 0.018, 0.154], w: 0.005, d: 0.005 },
          ]),
        );
        addHairMesh(
          target,
          createAngularBladeGeo([
            { pos: [s * 0.128, 0.102, 0.136], w: 0.052, d: 0.038 },
            { pos: [s * 0.112, 0.025, 0.138], w: 0.048, d: 0.036 },
            { pos: [s * 0.082, chinDrop + 0.042, 0.126], w: 0.005, d: 0.005 },
          ]),
        );
      }
    };

    const fullBeard = new THREE.Group();
    fullBeard.name = 'facial_hair_full_beard';
    buildAngularBeardBase(fullBeard, false);
    container.add(fullBeard);

    // 4. Long Beard: solid angular Full Beard + bold 4-sided faceted beard tail + 6-sided forged iron clasp
    const longBeard = new THREE.Group();
    longBeard.name = 'facial_hair_long_beard';
    buildAngularBeardBase(longBeard, true);

    addHairMesh(
      longBeard,
      createAngularBladeGeo([
        { pos: [0, 0.068, 0.168], w: 0.116, d: 0.076 },
        { pos: [0, -0.055, 0.182], w: 0.094, d: 0.064 },
        { pos: [0, -0.145, 0.172], w: 0.062, d: 0.048 },
        { pos: [0, -0.238, 0.178], w: 0.074, d: 0.052 },
        { pos: [0, -0.35, 0.162], w: 0.005, d: 0.005 },
      ]),
    );
    for (const s of [-1, 1]) {
      addHairMesh(
        longBeard,
        createAngularBladeGeo([
          { pos: [s * 0.098, 0.046, 0.152], w: 0.054, d: 0.044 },
          { pos: [s * 0.068, -0.075, 0.172], w: 0.048, d: 0.038 },
          { pos: [s * 0.036, -0.27, 0.168], w: 0.005, d: 0.005 },
        ]),
      );
    }
    const beardClasp = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.04, 6), ironMat);
    beardClasp.rotation.x = 0.08;
    beardClasp.position.set(0, -0.145, 0.172);
    longBeard.add(beardClasp);
    container.add(longBeard);

    enableShadows(container);
    parent.add(container);
  }

  // Toggle active hair style & facial hair groups
  const setChildVis = (name: string, vis: boolean) => {
    const child = container!.getObjectByName(name);
    if (child) child.visible = vis;
  };
  setChildVis('hair_style_ponytail', appearance.hairStyle === 'ponytail');
  setChildVis('hair_style_short_crop', appearance.hairStyle === 'short_crop');
  setChildVis('hair_style_slick_back', appearance.hairStyle === 'slick_back');
  setChildVis('hair_style_long_hair', appearance.hairStyle === 'long_hair');

  setChildVis('facial_hair_mustache', appearance.facialHair === 'mustache');
  setChildVis('facial_hair_goatee', appearance.facialHair === 'goatee');
  setChildVis('facial_hair_full_beard', appearance.facialHair === 'full_beard');
  setChildVis('facial_hair_long_beard', appearance.facialHair === 'long_beard');

  // Sync live Hair swatch color across all procedural hair & facial hair parts
  const targetColor = new THREE.Color(appearance.hairColor);
  container.traverse((child) => {
    if (
      child instanceof THREE.Mesh &&
      child.name === 'groom_hair_part' &&
      child.material instanceof THREE.MeshStandardMaterial
    ) {
      child.material.color.copy(targetColor);
      child.material.needsUpdate = true;
    }
  });
}

/**
 * Maps CharacterAppearance controls (Hair, Hair Style, Facial Hair, Tunic/Shirt + OSRS Shirt Style,
 * Short/Long Sleeves, Pants, Boots, Skin Tone) AND slot-driven mesh visibility
 * (Back/Scarf, Shoulders/Shoulder_Guard, Belt/Pocket + shirt tail removal & waist belt smoothing)
 * onto player_01.glb with per-triangle precision.
 */
export function applyPlayerModelAppearance(
  modelRoot: THREE.Object3D,
  appearance: CharacterAppearance,
  slots: EquippedSlotVisibility,
): void {
  const whiteCol = new THREE.Color('#ffffff');
  const hairCol = new THREE.Color(appearance.hairColor);
  const browCol = hairCol.clone().multiplyScalar(0.84);
  const tunicCol = new THREE.Color(appearance.tunicTint);
  const tunicLum = 0.299 * tunicCol.r + 0.587 * tunicCol.g + 0.114 * tunicCol.b;
  const sleeveCuffCol =
    tunicLum < 0.14
      ? tunicCol.clone().lerp(whiteCol, 0.18)
      : tunicCol.clone().multiplyScalar(0.82);
  const pantsCol = new THREE.Color(appearance.pantsTint);
  const bootsUpperCol = new THREE.Color(appearance.bootsTint);
  const bootsLowerCol = bootsUpperCol.clone().multiplyScalar(0.76);
  const leatherGloveCol = new THREE.Color('#5e3b21');
  const skinCol = new THREE.Color(appearance.skinTone);
  const eyeDarkCol = new THREE.Color('#181412');

  const shirtTex = getShirtStyleTexture(
    appearance.shirtStyle,
    appearance.tunicTint,
    appearance.skinTone,
  );

  // Base Hair mesh (Cube.003) is visible for Default, Ponytail, and Long; hidden for Bald, Short Crop, Slick Back
  const showBaseHairMesh =
    appearance.hairStyle === 'default' ||
    appearance.hairStyle === 'ponytail' ||
    appearance.hairStyle === 'long_hair';

  modelRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const rawName = obj.name || '';
    const name = rawName.toLowerCase();
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (!(mat instanceof THREE.MeshStandardMaterial)) return;

    // 1. Slot-driven visibility for separate accessory meshes:
    if (/shoulder|pauldron|pad|armor|plate/i.test(name)) {
      obj.visible = slots.hasShoulders;
      if (!obj.userData.__shoulderLogged) {
        obj.userData.__shoulderLogged = true;
        console.info('[PlayerModel] Shoulder plate mesh controlled by Shoulders slot:', {
          meshName: rawName,
          materialName: mat.name || '(unnamed)',
          visible: obj.visible,
        });
      }
      return;
    }
    if (/scarf|cloak|cape/i.test(name)) {
      obj.visible = slots.hasBack;
      return;
    }
    if (/pocket|pouch/i.test(name)) {
      obj.visible = slots.hasBelt;
      return;
    }

    // 2. Hair & Eyebrow
    if (name === 'hair') {
      obj.visible = showBaseHairMesh;
      mat.map = null;
      mat.vertexColors = false;
      mat.color.copy(hairCol);
      mat.roughness = 0.88;
      mat.metalness = 0.02;
      mat.needsUpdate = true;
      return;
    }
    if (name === 'eyebrow') {
      mat.map = null;
      mat.vertexColors = false;
      mat.color.copy(browCol);
      mat.roughness = 0.9;
      mat.metalness = 0.02;
      mat.needsUpdate = true;
      return;
    }

    // 3. Head: cell (13,2) = face skin, cell (15,15) = dark eyes
    if (name === 'head') {
      const uvAttr = obj.geometry.getAttribute('uv');
      if (!uvAttr) return;
      const count = uvAttr.count;
      let colorAttr = obj.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
      if (!colorAttr || colorAttr.count !== count) {
        colorAttr = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
        obj.geometry.setAttribute('color', colorAttr);
      }
      for (let i = 0; i < count; i++) {
        const col = Math.min(15, Math.floor(uvAttr.getX(i) * 16));
        const row = Math.min(15, Math.floor(uvAttr.getY(i) * 16));
        const c = col >= 14 && row >= 14 ? eyeDarkCol : skinCol;
        colorAttr.setXYZ(i, c.r, c.g, c.b);
      }
      colorAttr.needsUpdate = true;
      mat.map = null;
      mat.vertexColors = true;
      mat.color.set('#ffffff');
      mat.roughness = 0.86;
      mat.metalness = 0.02;
      mat.needsUpdate = true;
      return;
    }

    // 4. Body (Cube.001)
    if (name === 'body') {
      const cache = ensureBodyMeshCache(obj, mat);
      if (!cache) return;
      const posAttr = obj.geometry.getAttribute('position') as THREE.BufferAttribute;
      const count = posAttr.count;
      const triCount = cache.triKinds.length;

      let colorAttr = obj.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
      if (!colorAttr || colorAttr.count !== count) {
        colorAttr = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
        obj.geometry.setAttribute('color', colorAttr);
      }

      const showStrap = slots.hasBack || slots.hasShoulders || slots.hasChest;
      const isShortSleeves = appearance.sleeveLength === 'short';

      for (let t = 0; t < triCount; t++) {
        const kind = cache.triKinds[t];
        const avgAX = cache.triAvgAX[t];
        const avgY = cache.triAvgY[t];
        const isBelt = cache.triIsBakedBelt[t] === 1;
        const isSash = cache.triIsBakedSash[t] === 1;
        const isStrap = cache.triIsStrap[t] === 1;

        const i0 = t * 3;
        const i1 = i0 + 1;
        const i2 = i0 + 2;

        const SHIRT_HEM_Y = 0.652;
        const PANTS_TOP_Y = 0.658;

        // Geometry adjustments:
        // 1) Completely collapse ALL 242 overhanging shirt-tail / sash-tail triangles below y=0.78 (zero jagged V!)
        // 2) Extend bottom shirt edge straight down to y=0.652 to meet & overlap the pants top ring (tucked at y=0.658)
        //    while keeping the upper belt seam welded natively to the lower torso (zero pinch, gap, or step!)
        // 3) Uniformly trim torso side depth (sz: 0.825..0.855) & hip width so front, side, and back silhouettes flow cleanly
        // 4) Remove extruded glove cuff (|x|=0.56..0.64) & wrist strap ring (|x|=0.72..0.76) when Hands slot is empty
        // 5) Smoothly widen pinched upper neck stalk
        if (kind === 'shirt_tail') {
          for (const vi of [i0, i1, i2]) {
            posAttr.setXYZ(vi, 0, 0.66, 0);
          }
        } else {
          for (const vi of [i0, i1, i2]) {
            let px = cache.origPositions[vi * 3];
            let py = cache.origPositions[vi * 3 + 1];
            let pz = cache.origPositions[vi * 3 + 2];
            const ax = Math.abs(px);

            if (!slots.hasBelt && kind === 'pants' && ax < 0.28) {
              if (py >= 0.695) {
                // Tuck top ring of pants 6mm inside the lowered shirt bottom edge (y=0.652) for a zero-gap seam
                py = PANTS_TOP_Y;
                px *= 0.95;
                pz *= 0.84;
              } else if (py >= 0.63) {
                // Gently align widest hip bulge (0.232 -> 0.222) with straight lower-shirt sides
                px *= 0.96;
              }
            } else if (!slots.hasBelt && (isBelt || (py >= 0.695 && py <= 0.835 && ax < 0.28 && kind !== 'pants'))) {
              // Pull excess belt ridge bulge flush onto the straight lower-torso ellipse (0.232 x 0.136)
              // while preserving the native top seam against 0,6 (zero upper step!)
              const ellR = Math.hypot(px / 0.232, pz / 0.136);
              if (ellR > 1.0) {
                px /= ellR;
                pz /= ellR;
              }
              if (isBelt && py < 0.755) {
                py = SHIRT_HEM_Y;
              }
            } else if (!slots.hasHands && ax >= 0.564 && ax <= 0.768 && py > 1.0) {
              // Smoothly remove both the extruded glove cuff bulge (0.564..0.642) & wrist ring (0.724..0.762)
              const cy = 1.1387;
              const cz = -0.0006;
              const dy = py - cy;
              const dz = pz - cz;
              const armScale = ax <= 0.642 ? 0.79 : ax <= 0.724 ? 0.92 : 0.895;
              py = cy + dy * armScale;
              pz = cz + dz * armScale;
            } else if (py >= 1.292 && ax <= 0.108) {
              const neckBlend = THREE.MathUtils.clamp((py - 1.29) / 0.05, 0, 1);
              const scaleXZ = 1 + 0.34 * neckBlend;
              px *= scaleXZ;
              pz *= scaleXZ;
            }

            // Straight, cohesive torso profile from the lowered shirt hem (0.652) up to upper chest (1.24)
            if (kind !== 'pants' && py >= SHIRT_HEM_Y - 0.005 && py < 1.29 && ax < 0.33) {
              const uArm = THREE.MathUtils.clamp((ax - 0.235) / 0.09, 0, 1);
              const uTorso = 1 - uArm;
              const tChest = THREE.MathUtils.clamp((py - SHIRT_HEM_Y) / (1.24 - SHIRT_HEM_Y), 0, 1);
              const sx = THREE.MathUtils.lerp(1.0, THREE.MathUtils.lerp(0.955, 0.965, tChest), uTorso);
              const sz = THREE.MathUtils.lerp(1.0, THREE.MathUtils.lerp(0.825, 0.855, tChest), uTorso);
              px *= sx;
              pz *= sz;
            }

            posAttr.setXYZ(vi, px, py, pz);
          }
        }

        let triColor: THREE.Color | null = null;

        if (kind === 'shirt_tail') {
          triColor = pantsCol;
        } else if (kind === 'neck') {
          triColor = skinCol;
        } else if (kind === 'arm') {
          if (isShortSleeves) {
            if (avgAX <= 0.465) {
              triColor = tunicCol;
            } else if (avgAX <= 0.498) {
              // Clean thin cuff trim derived from selected Shirt color
              triColor = sleeveCuffCol;
            } else {
              triColor = slots.hasHands && avgAX >= 0.715 ? leatherGloveCol : skinCol;
            }
          } else {
            if (avgAX <= 0.725) {
              triColor = tunicCol;
            } else if (avgAX <= 0.758) {
              // Clean thin shirt-tinted wrist cuff (seamless down to the hand!)
              triColor = sleeveCuffCol;
            } else {
              triColor = slots.hasHands ? leatherGloveCol : skinCol;
            }
          }
        } else if (kind === 'pants') {
          triColor = pantsCol;
        } else if (kind === 'boots') {
          triColor = avgY <= 0.16 ? bootsLowerCol : bootsUpperCol;
        } else if (kind === 'torso_front' || kind === 'torso_back') {
          if (slots.hasBelt && (isBelt || isSash)) {
            triColor = null;
          } else if (showStrap && isStrap) {
            triColor = null;
          } else {
            triColor = whiteCol;
          }
        } else if (kind === 'torso_side') {
          if (slots.hasBelt && (isBelt || isSash)) {
            triColor = null;
          } else {
            triColor = tunicCol;
          }
        } else {
          triColor = tunicCol;
        }

        for (const vi of [i0, i1, i2]) {
          if (triColor) {
            colorAttr.setXYZ(vi, triColor.r, triColor.g, triColor.b);
          } else {
            colorAttr.setXYZ(
              vi,
              cache.origColors[vi * 3],
              cache.origColors[vi * 3 + 1],
              cache.origColors[vi * 3 + 2],
            );
          }
        }
      }

      posAttr.needsUpdate = true;
      obj.geometry.computeVertexNormals();

      // Smooth away shading ledges on both the flattened waist belt zone AND the smoothed arm cuff/wrist rings!
      const normAttr = obj.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
      if (normAttr && (!slots.hasBelt || !slots.hasHands)) {
        for (let t = 0; t < triCount; t++) {
          const kind = cache.triKinds[t];
          if (kind === 'shirt_tail') continue;
          const i0 = t * 3;

          if (
            !slots.hasBelt &&
            kind !== 'pants' &&
            (cache.triIsBakedBelt[t] === 1 ||
              cache.triIsBakedSash[t] === 1 ||
              (cache.triAvgY[t] >= 0.695 && cache.triAvgY[t] <= 0.842 && cache.triAvgAX[t] < 0.28))
          ) {
            for (const vi of [i0, i0 + 1, i0 + 2]) {
              const ox = cache.origPositions[vi * 3];
              const oz = cache.origPositions[vi * 3 + 2];
              const nx = ox / 0.232;
              const nz = oz / 0.136;
              const len = Math.hypot(nx, nz) || 1;
              normAttr.setXYZ(vi, nx / len, 0, nz / len);
            }
          }

          if (!slots.hasHands && kind === 'arm' && cache.triAvgAX[t] >= 0.555 && cache.triAvgAX[t] <= 0.774) {
            for (const vi of [i0, i0 + 1, i0 + 2]) {
              const oy = cache.origPositions[vi * 3 + 1];
              const oz = cache.origPositions[vi * 3 + 2];
              const dy = oy - 1.1387;
              const dz = oz + 0.0006;
              const len = Math.hypot(dy, dz) || 1;
              normAttr.setXYZ(vi, 0, dy / len, dz / len);
            }
          }
        }
        normAttr.needsUpdate = true;
      }

      colorAttr.needsUpdate = true;

      mat.map = shirtTex;
      mat.vertexColors = true;
      mat.color.set('#ffffff');
      mat.roughness = 0.88;
      mat.metalness = 0.03;
      mat.needsUpdate = true;
    }
  });

  // 5. Sync procedural low-poly Hair Styles & Facial Hair on Head bone
  syncHeadHairAndBeardAttachments(modelRoot, appearance);
}

/**
 * Anchor groups for all 11 Idlewood equipment slots.
 * Bilateral armor slots (hands, legs, feet) also expose left/right limb anchors
 * mounted directly onto the corresponding bones so armor moves with every stride.
 */
export interface EquipmentAnchorRig {
  /** Primary anchor for each of the 11 equipment slots. */
  slots: Record<EquipSlotId, THREE.Group>;
  /** Secondary paired limb anchors for bilateral armor slots. */
  bilateral: {
    handsLeft: THREE.Group;
    handsRight: THREE.Group;
    legsLeft: THREE.Group;
    legsRight: THREE.Group;
    feetLeft: THREE.Group;
    feetRight: THREE.Group;
  };
  /** Measured or estimated model bounds (in local unscaled anchor coordinates). */
  metrics: {
    torsoWidth: number;
    torsoDepth: number;
    torsoHeight: number;
    headRadius: number;
    waistWidth: number;
    waistDepth: number;
  };
  /** Whether anchors are bound to a rigged skeleton (true) or Box3 fallback (false). */
  isRigged: boolean;
}

export interface BoneLookup {
  hips?: THREE.Object3D;
  waist?: THREE.Object3D;
  spineMid?: THREE.Object3D;
  chest?: THREE.Object3D;
  neck?: THREE.Object3D;
  head?: THREE.Object3D;
  leftShoulder?: THREE.Object3D;
  rightShoulder?: THREE.Object3D;
  leftUpperArm?: THREE.Object3D;
  rightUpperArm?: THREE.Object3D;
  leftForearm?: THREE.Object3D;
  rightForearm?: THREE.Object3D;
  leftHand?: THREE.Object3D;
  rightHand?: THREE.Object3D;
  leftThigh?: THREE.Object3D;
  rightThigh?: THREE.Object3D;
  leftShin?: THREE.Object3D;
  rightShin?: THREE.Object3D;
  leftFoot?: THREE.Object3D;
  rightFoot?: THREE.Object3D;
}

const swordLoader = new GLTFLoader();
let cachedSwordPromise: Promise<THREE.Group | null> | null = null;

/**
 * Loads and normalizes public/models/sword_01.glb so its grip sits at (0,0,0),
 * blade extends along +Y (~0.92 m total length), and materials stay matte forged iron/wood.
 */
function loadNormalizedSwordGlb(): Promise<THREE.Group | null> {
  if (!cachedSwordPromise) {
    cachedSwordPromise = new Promise<THREE.Group | null>((resolve) => {
      swordLoader.load(
        '/models/sword_01.glb',
        (gltf: GLTF) => {
          const wrapper = new THREE.Group();
          wrapper.name = 'equip_sword_01_glb';
          const model = gltf.scene.clone(true);

          model.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              child.castShadow = true;
              child.receiveShadow = true;
              const mats = Array.isArray(child.material) ? child.material : [child.material];
              const patched = mats.map((m) => {
                if (m instanceof THREE.MeshStandardMaterial) {
                  const mat = m.clone();
                  // Fix glTF default metallicFactor=1.0 when no metalnessMap is present
                  if (!mat.metalnessMap && mat.metalness >= 0.95) {
                    mat.metalness = 0.58;
                  } else {
                    mat.metalness = THREE.MathUtils.clamp(mat.metalness, 0.25, 0.72);
                  }
                  mat.roughness = THREE.MathUtils.clamp(mat.roughness, 0.55, 0.78);
                  mat.needsUpdate = true;
                  return mat;
                }
                return m;
              });
              child.material = Array.isArray(child.material) ? patched : patched[0];
            }
          });

          model.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          box.getSize(size);
          const rawLen = Math.max(size.y, 0.01);
          const targetLen = 0.96;
          const scale = targetLen / rawLen;
          model.scale.setScalar(scale);

          // In sword_01.glb, handle is centered near y = 0 (-0.188 pommel to +0.958 tip)
          wrapper.add(model);
          resolve(wrapper);
        },
        undefined,
        () => resolve(null),
      );
    });
  }
  return cachedSwordPromise;
}

function makeAnchor(name: string, parent: THREE.Object3D, pos?: [number, number, number], rot?: [number, number, number]): THREE.Group {
  const g = new THREE.Group();
  g.name = `anchor_${name}`;
  if (pos) g.position.set(pos[0], pos[1], pos[2]);
  if (rot) g.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(g);
  return g;
}

/**
 * Attaches all 11 equipment slot anchors directly to the inspected GLB skeleton bones
 * (or falls back to Box3-derived proportions on the model root if unrigged).
 */
export function createGlbEquipmentAnchors(
  modelRoot: THREE.Object3D,
  bones: BoneLookup,
  measuredSize: THREE.Vector3,
): EquipmentAnchorRig {
  const hasSkeleton = Boolean(bones.hips || bones.chest || bones.leftHand || bones.rightHand);
  const h = Math.max(measuredSize.y, 1.5);

  const metrics = {
    torsoWidth: 0.44,
    torsoDepth: 0.30,
    torsoHeight: 0.44,
    headRadius: 0.205,
    waistWidth: 0.41,
    waistDepth: 0.28,
  };

  if (!hasSkeleton) {
    // Unrigged GLB fallback: derive all 13 anchor points from Box3 proportions
    const slots: Record<EquipSlotId, THREE.Group> = {
      head: makeAnchor('head', modelRoot, [0, h * 0.87, 0]),
      neck: makeAnchor('neck', modelRoot, [0, h * 0.72, 0.02]),
      shoulders: makeAnchor('shoulders', modelRoot, [0, h * 0.68, 0]),
      back: makeAnchor('back', modelRoot, [0, h * 0.62, -0.15]),
      chest: makeAnchor('chest', modelRoot, [0, h * 0.56, 0.01]),
      belt: makeAnchor('belt', modelRoot, [0, h * 0.42, 0.01]),
      hands: makeAnchor('hands', modelRoot, [0, h * 0.44, 0.04]),
      legs: makeAnchor('legs', modelRoot, [0, h * 0.28, 0]),
      feet: makeAnchor('feet', modelRoot, [0, 0.05, 0.02]),
      left_hand: makeAnchor('left_hand', modelRoot, [0.36, h * 0.43, 0.08], [Math.PI * 0.42, 0, 0]),
      right_hand: makeAnchor('right_hand', modelRoot, [-0.36, h * 0.43, 0.08], [Math.PI * 0.42, 0, 0]),
      ring_1: makeAnchor('ring_1', modelRoot, [0.36, h * 0.42, 0.1]),
      ring_2: makeAnchor('ring_2', modelRoot, [-0.36, h * 0.42, 0.1]),
    };

    return {
      slots,
      bilateral: {
        handsLeft: makeAnchor('hands_L', modelRoot, [0.34, h * 0.44, 0.04]),
        handsRight: makeAnchor('hands_R', modelRoot, [-0.34, h * 0.44, 0.04]),
        legsLeft: makeAnchor('legs_L', modelRoot, [0.12, h * 0.26, 0]),
        legsRight: makeAnchor('legs_R', modelRoot, [-0.12, h * 0.26, 0]),
        feetLeft: makeAnchor('feet_L', modelRoot, [0.12, 0.06, 0.02]),
        feetRight: makeAnchor('feet_R', modelRoot, [-0.12, 0.06, 0.02]),
      },
      metrics,
      isRigged: false,
    };
  }

  // Rigged skeleton anchors mapped directly onto Player_01_metarig bones
  const headParent = bones.head ?? bones.neck ?? bones.chest ?? modelRoot;
  const neckParent = bones.neck ?? bones.chest ?? modelRoot;
  const chestParent = bones.spineMid ?? bones.chest ?? bones.hips ?? modelRoot;
  const beltParent = bones.waist ?? bones.hips ?? modelRoot;
  const hipsParent = bones.hips ?? modelRoot;
  const leftHandParent = bones.leftHand ?? bones.leftForearm ?? modelRoot;
  const rightHandParent = bones.rightHand ?? bones.rightForearm ?? modelRoot;
  const leftThighParent = bones.leftThigh ?? hipsParent;
  const rightThighParent = bones.rightThigh ?? hipsParent;
  const leftFootParent = bones.leftFoot ?? bones.leftShin ?? modelRoot;
  const rightFootParent = bones.rightFoot ?? bones.rightShin ?? modelRoot;

  // Head bone (spine.006) sits at neck-head junction (y ≈ 1.337); head center is +0.21 above it
  const head = makeAnchor('head', headParent, bones.head ? [0, 0.21, 0.0] : [0, h * 0.87, 0]);

  // Neck bone (spine.004/005) sits right above collar
  const neck = makeAnchor('neck', neckParent, bones.neck ? [0, 0.02, 0.02] : [0, h * 0.72, 0.02]);

  // Shoulders & Back anchors mounted on upper chest (spine.003) so cloaks & pauldrons follow torso motion
  const upperChestParent = bones.chest ?? chestParent;
  const shoulders = makeAnchor('shoulders', upperChestParent, bones.chest ? [0, 0.16, 0.0] : [0, h * 0.68, 0]);
  const back = makeAnchor('back', upperChestParent, bones.chest ? [0, 0.14, -0.15] : [0, h * 0.62, -0.15]);

  // Spine mid (spine.002 at y ≈ 0.838) is upright and spans lower-to-upper chest (+0.16 centers on chest)
  const chest = makeAnchor('chest', chestParent, bones.spineMid ? [0, 0.16, 0.02] : [0, h * 0.56, 0.01]);

  // Waist (spine.001 at y ≈ 0.690) sits directly at belt height
  const belt = makeAnchor('belt', beltParent, bones.waist ? [0, 0.03, 0.015] : [0, h * 0.42, 0.01]);

  // Primary containers for bilateral slots (used for waist-piece/reference)
  const hands = makeAnchor('hands', chestParent, [0, 0, 0]);
  const legs = makeAnchor('legs', hipsParent, [0, 0.02, 0.01]);
  const feet = makeAnchor('feet', modelRoot, [0, 0, 0]);

  // Weapon/Tool/Shield hand anchors:
  // In Rigify hand.L / hand.R bone space (when arm is lowered), +Y points down toward fingertips
  // and +Z points forward. Rotating +0.58 * PI around local X aligns anchor +Y forward & slightly up!
  const left_hand = makeAnchor(
    'left_hand',
    leftHandParent,
    bones.leftHand ? [0.0, 0.085, 0.015] : [0.36, h * 0.43, 0.08],
    bones.leftHand ? [Math.PI * 0.58, 0, 0] : [Math.PI * 0.42, 0, 0],
  );
  const right_hand = makeAnchor(
    'right_hand',
    rightHandParent,
    bones.rightHand ? [0.0, 0.085, 0.015] : [-0.36, h * 0.43, 0.08],
    bones.rightHand ? [Math.PI * 0.58, 0, 0] : [Math.PI * 0.42, 0, 0],
  );

  // Rings sit slightly past the palm along local +Y of hand.L (Ring 1) and hand.R (Ring 2)
  const ring_1 = makeAnchor(
    'ring_1',
    leftHandParent,
    bones.leftHand ? [0.0, 0.118, 0.012] : [0.36, h * 0.42, 0.1],
  );
  const ring_2 = makeAnchor(
    'ring_2',
    rightHandParent,
    bones.rightHand ? [0.0, 0.118, 0.012] : [-0.36, h * 0.42, 0.1],
  );

  // Bilateral glove anchors directly on hand.L and hand.R (bone +Y points down hand)
  const handsLeft = makeAnchor('hands_L', leftHandParent, bones.leftHand ? [0, 0.03, 0] : [0.34, h * 0.44, 0.04]);
  const handsRight = makeAnchor('hands_R', rightHandParent, bones.rightHand ? [0, 0.03, 0] : [-0.34, h * 0.44, 0.04]);

  // Bilateral leg anchors on thigh.L and thigh.R (bone +Y points down thigh; -Z points forward!)
  // Rotate by PI around X so anchor +Y is UP and +Z is FORWARD in thigh space
  const legsLeft = makeAnchor(
    'legs_L',
    leftThighParent,
    bones.leftThigh ? [0, 0.125, 0] : [0.12, h * 0.26, 0],
    bones.leftThigh ? [Math.PI, 0, 0] : [0, 0, 0],
  );
  const legsRight = makeAnchor(
    'legs_R',
    rightThighParent,
    bones.rightThigh ? [0, 0.125, 0] : [-0.12, h * 0.26, 0],
    bones.rightThigh ? [Math.PI, 0, 0] : [0, 0, 0],
  );

  // Bilateral boot anchors on foot.L and foot.R:
  // In Rigify foot bone space, rotation.x = -2.13 aligns anchor +Y world-UP and +Z world-FORWARD!
  const feetLeft = makeAnchor(
    'feet_L',
    leftFootParent,
    bones.leftFoot ? [0, 0.0, 0] : [0.12, 0.06, 0.02],
    bones.leftFoot ? [-2.13, 0, 0] : [0, 0, 0],
  );
  const feetRight = makeAnchor(
    'feet_R',
    rightFootParent,
    bones.rightFoot ? [0, 0.0, 0] : [-0.12, 0.06, 0.02],
    bones.rightFoot ? [-2.13, 0, 0] : [0, 0, 0],
  );

  return {
    slots: {
      head,
      neck,
      shoulders,
      back,
      chest,
      belt,
      hands,
      legs,
      feet,
      left_hand,
      right_hand,
      ring_1,
      ring_2,
    },
    bilateral: {
      handsLeft,
      handsRight,
      legsLeft,
      legsRight,
      feetLeft,
      feetRight,
    },
    metrics,
    isRigged: true,
  };
}

/**
 * Builds the same 11-slot equipment anchors on the procedural fallback PlayerRig
 * so equipment works seamlessly even while player_01.glb is loading or unavailable.
 */
export function createFallbackEquipmentAnchors(rig: PlayerRig): EquipmentAnchorRig {
  const head = makeAnchor('head', rig.body, [0, 1.66, 0]);
  const neck = makeAnchor('neck', rig.body, [0, 1.43, 0.02]);
  const shoulders = makeAnchor('shoulders', rig.body, [0, 1.38, 0]);
  const back = makeAnchor('back', rig.body, [0, 1.34, -0.2]);
  const chest = makeAnchor('chest', rig.body, [0, 1.08, 0]);
  const belt = makeAnchor('belt', rig.body, [0, 0.76, 0]);
  const hands = makeAnchor('hands', rig.body, [0, 0.85, 0]);
  const legs = makeAnchor('legs', rig.body, [0, 0.65, 0]);
  const feet = makeAnchor('feet', rig.body, [0, 0.05, 0]);

  const left_hand = makeAnchor('left_hand', rig.leftArm, [0, -0.58, 0.04], [Math.PI * 0.42, 0, 0]);
  const right_hand = makeAnchor('right_hand', rig.rightArm, [0, -0.58, 0.04], [Math.PI * 0.42, 0, 0]);
  const ring_1 = makeAnchor('ring_1', rig.leftArm, [0, -0.60, 0.04]);
  const ring_2 = makeAnchor('ring_2', rig.rightArm, [0, -0.60, 0.04]);

  const handsLeft = makeAnchor('hands_L', rig.leftArm, [0, -0.52, 0], [Math.PI, 0, 0]);
  const handsRight = makeAnchor('hands_R', rig.rightArm, [0, -0.52, 0], [Math.PI, 0, 0]);
  const legsLeft = makeAnchor('legs_L', rig.leftLeg, [0, -0.22, 0]);
  const legsRight = makeAnchor('legs_R', rig.rightLeg, [0, -0.22, 0]);
  const feetLeft = makeAnchor('feet_L', rig.leftLeg, [0, -0.62, 0.02]);
  const feetRight = makeAnchor('feet_R', rig.rightLeg, [0, -0.62, 0.02]);

  return {
    slots: {
      head,
      neck,
      shoulders,
      back,
      chest,
      belt,
      hands,
      legs,
      feet,
      left_hand,
      right_hand,
      ring_1,
      ring_2,
    },
    bilateral: {
      handsLeft,
      handsRight,
      legsLeft,
      legsRight,
      feetLeft,
      feetRight,
    },
    metrics: {
      torsoWidth: 0.6,
      torsoDepth: 0.38,
      torsoHeight: 0.72,
      headRadius: 0.23,
      waistWidth: 0.62,
      waistDepth: 0.40,
    },
    isRigged: false,
  };
}

// ---------------------------------------------------------------------------
// Low-Poly Medieval Equipment Mesh Builders (strictly matched to docs/art-style.md)
// ---------------------------------------------------------------------------

function buildProceduralShortsword(): THREE.Group {
  const pbr = getPbrMaterials();
  const g = new THREE.Group();
  g.name = 'equip_worn_shortsword_proc';

  // Warm Oak grip & pommel
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.17, 8), pbr.timberDark);
  grip.position.y = -0.02;
  g.add(grip);

  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), pbr.coolForgedIron);
  pommel.position.y = -0.12;
  g.add(pommel);

  // Thick forged iron crossguard with rivets
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.036, 0.046), pbr.coolForgedIron);
  guard.position.y = 0.075;
  g.add(guard);

  const guardRivet = new THREE.Mesh(new THREE.OctahedronGeometry(0.02, 0), pbr.rivetIron);
  guardRivet.position.set(0, 0.075, 0.028);
  g.add(guardRivet);

  // Tapered forged iron blade
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.62, 0.018), pbr.coolForgedIron);
  blade.position.y = 0.40;
  g.add(blade);

  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.14, 4), pbr.coolForgedIron);
  tip.rotation.y = Math.PI / 4;
  tip.scale.set(1, 1, 0.32);
  tip.position.y = 0.78;
  g.add(tip);

  enableShadows(g);
  return g;
}

function buildRustyHatchet(): THREE.Group {
  const pbr = getPbrMaterials();
  const g = new THREE.Group();
  g.name = 'equip_rusty_hatchet';

  // Chunky Warm Oak haft
  const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.56, 8), pbr.timberWeathered);
  haft.position.y = 0.20;
  g.add(haft);

  // Dark Rusted Iron socket + bearded axe blade pointing forward (+Z in anchor space = up/edge)
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.11, 0.075), pbr.darkRustedIron);
  collar.position.set(0, 0.42, 0);
  g.add(collar);

  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.16, 0.16), pbr.darkRustedIron);
  blade.position.set(0, 0.41, -0.09);
  g.add(blade);

  const edge = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.175, 0.04), pbr.coolForgedIron);
  edge.position.set(0, 0.41, -0.17);
  g.add(edge);

  const rivet = new THREE.Mesh(new THREE.OctahedronGeometry(0.018, 0), pbr.rivetIron);
  rivet.position.set(0.032, 0.42, 0);
  g.add(rivet);

  enableShadows(g);
  return g;
}

function buildWoodenPickaxe(): THREE.Group {
  const pbr = getPbrMaterials();
  const g = new THREE.Group();
  g.name = 'equip_wooden_pickaxe';

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.72, 8), pbr.timberWeathered);
  handle.position.y = 0.28;
  g.add(handle);

  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.09, 0.095), pbr.darkRustedIron);
  collar.position.set(0, 0.58, 0);
  g.add(collar);

  // Curved double-headed pick arms along Z
  const frontPick = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.26, 6), pbr.coolForgedIron);
  frontPick.rotation.x = -Math.PI * 0.58;
  frontPick.position.set(0, 0.55, -0.15);
  g.add(frontPick);

  const backPick = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.22, 6), pbr.darkRustedIron);
  backPick.rotation.x = Math.PI * 0.58;
  backPick.position.set(0, 0.55, 0.14);
  g.add(backPick);

  enableShadows(g);
  return g;
}

function buildOakBuckler(side: 'left' | 'right', isRigged: boolean): THREE.Group {
  const pbr = getPbrMaterials();
  const g = new THREE.Group();
  g.name = `equip_oak_buckler_${side}`;

  // Offset outward from the arm/hand so the shield rides on the outside of the forearm
  // In rigged hand.L, outward is -X; in hand.R, outward is +X.
  const outwardSign = isRigged ? (side === 'left' ? -1 : 1) : side === 'left' ? -1 : 1;

  const shieldPivot = new THREE.Group();
  shieldPivot.position.set(outwardSign * 0.09, 0.02, -0.02);
  // Orient cylinder flat face outward along X, slightly angled forward
  shieldPivot.rotation.set(0, outwardSign * 0.25, Math.PI / 2);
  g.add(shieldPivot);

  // 10-sided faceted Warm Oak round plank body
  const plankBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.27, 0.27, 0.045, 10),
    pbr.oakDoorPlanks,
  );
  shieldPivot.add(plankBody);

  // Thick Cool Forged Iron rim band
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.27, 0.026, 6, 10),
    pbr.coolForgedIron,
  );
  rim.rotation.x = Math.PI / 2;
  shieldPivot.add(rim);

  // Raised central forged iron boss
  const bossDir = outwardSign; // faces outward along shieldPivot local Y (since rotated Z=PI/2, local -Y is +X)
  const faceSign = -bossDir;
  const boss = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.095, 0.05, 8),
    pbr.coolForgedIron,
  );
  boss.position.y = faceSign * 0.04;
  if (faceSign < 0) boss.rotation.z = Math.PI;
  shieldPivot.add(boss);

  // 6 chunky 3D faceted rivets around the iron rim
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const rivet = new THREE.Mesh(new THREE.OctahedronGeometry(0.017, 0), pbr.rivetIron);
    rivet.position.set(Math.cos(angle) * 0.23, faceSign * 0.028, Math.sin(angle) * 0.23);
    shieldPivot.add(rivet);
  }

  enableShadows(g);
  return g;
}

function buildHeadArmor(itemId: string, headRadius: number): THREE.Group {
  const pbr = getPbrMaterials();
  const g = new THREE.Group();
  g.name = `equip_head_${itemId}`;

  const r = headRadius * 1.16;
  if (itemId === 'travelers_hood') {
    const hoodMat = pbr.makeFabricMat('#4b6e49');
    const trimMat = pbr.timberDark;

    // Faceted wool hood dome covering crown & back of head (open at +Z face)
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.92, r * 1.06, r * 1.25, 10, 1, false, Math.PI * 0.28, Math.PI * 1.44),
      hoodMat,
    );
    crown.position.set(0, 0.08, -0.01);
    g.add(crown);

    // Top cap covering hair crown
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 1.02, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56), hoodMat);
    cap.position.set(0, 0.12, -0.01);
    g.add(cap);

    // Peaked medieval hood tail at back (-Z)
    const tail = new THREE.Mesh(new THREE.ConeGeometry(r * 0.62, 0.26, 8), hoodMat);
    tail.rotation.x = -Math.PI * 0.55;
    tail.position.set(0, 0.14, -r * 1.05);
    g.add(tail);

    // Subtle dark leather brow trim
    const brow = new THREE.Mesh(
      new THREE.TorusGeometry(r * 0.98, 0.02, 6, 10, Math.PI * 1.2),
      trimMat,
    );
    brow.rotation.set(Math.PI * 0.5, 0, -Math.PI * 0.1);
    brow.position.set(0, 0.15, 0.02);
    g.add(brow);
  } else {
    // Generic low-poly forged iron kettle helm fallback
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.04, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
      pbr.coolForgedIron,
    );
    dome.position.set(0, 0.12, 0);
    g.add(dome);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.15, r * 1.26, 0.04, 10), pbr.darkRustedIron);
    brim.position.set(0, 0.13, 0);
    g.add(brim);
  }

  enableShadows(g);
  return g;
}

function buildChestArmor(
  itemId: string,
  metrics: EquipmentAnchorRig['metrics'],
): THREE.Group {
  const pbr = getPbrMaterials();
  const g = new THREE.Group();
  g.name = `equip_chest_${itemId}`;

  const w = metrics.torsoWidth;
  const h = metrics.torsoHeight;
  const d = metrics.torsoDepth;

  const leatherMat = pbr.makeTintedWoodMat('#6b4122');
  const trimMat = pbr.timberDark;

  // Sculpted low-poly leather jerkin torso shell fitted cleanly around chest
  const cuirass = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), leatherMat);
  g.add(cuirass);

  // Thick leather shoulder pauldrons / straps with forged iron buckles
  for (const sx of [-1, 1]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, d + 0.04), trimMat);
    strap.position.set(sx * (w * 0.36), h * 0.45, 0);
    g.add(strap);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.055, 0.03), pbr.coolForgedIron);
    buckle.position.set(sx * (w * 0.36), h * 0.33, d * 0.51);
    g.add(buckle);

    const rivet = new THREE.Mesh(new THREE.OctahedronGeometry(0.015, 0), pbr.rivetIron);
    rivet.position.set(sx * (w * 0.36), h * 0.33, d * 0.53);
    g.add(rivet);
  }

  // Front burlap/leather chest lacing strip & lower hem trim
  const frontPlacket = new THREE.Mesh(new THREE.BoxGeometry(0.09, h * 0.78, 0.025), pbr.burlapLinen);
  frontPlacket.position.set(0, -0.02, d * 0.5 + 0.006);
  g.add(frontPlacket);

  const hem = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.055, d + 0.02), trimMat);
  hem.position.set(0, -h * 0.47, 0);
  g.add(hem);

  enableShadows(g);
  return g;
}

function buildBeltVisual(metrics: EquipmentAnchorRig['metrics']): THREE.Group {
  const pbr = getPbrMaterials();
  const g = new THREE.Group();
  g.name = 'equip_utility_belt';

  const w = metrics.waistWidth + 0.03;
  const d = metrics.waistDepth + 0.03;

  // Wide stitched leather belt band
  const band = new THREE.Mesh(new THREE.BoxGeometry(w, 0.095, d), pbr.timberDark);
  g.add(band);

  // Cool Forged Iron buckle & 3D rivet pin on front (+Z)
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.11, 0.035), pbr.coolForgedIron);
  buckle.position.set(0, 0, d * 0.5 + 0.012);
  g.add(buckle);

  const pin = new THREE.Mesh(new THREE.OctahedronGeometry(0.022, 0), pbr.rivetIron);
  pin.position.set(0, 0, d * 0.5 + 0.034);
  g.add(pin);

  // Side utility pouches (Warm Oak leather + burlap flap clasp)
  for (const sx of [-1, 1]) {
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.125, 0.105), pbr.makeTintedWoodMat('#684020'));
    pouch.position.set(sx * (w * 0.5 + 0.025), -0.03, 0.02);
    g.add(pouch);

    const clasp = new THREE.Mesh(new THREE.OctahedronGeometry(0.016, 0), pbr.rivetIron);
    clasp.position.set(sx * (w * 0.5 + 0.065), -0.01, 0.02);
    g.add(clasp);
  }

  enableShadows(g);
  return g;
}

function buildNeckVisual(): THREE.Group {
  const pbr = getPbrMaterials();
  const g = new THREE.Group();
  g.name = 'equip_amber_pendant';

  // Waxed linen cord sitting around neck
  const cord = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.014, 6, 12), pbr.burlapLinen);
  cord.rotation.x = Math.PI * 0.44;
  cord.position.set(0, 0.0, 0.02);
  g.add(cord);

  // Forged iron bezel + warm faceted amber gemstone hanging on upper chest
  const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.02, 8), pbr.coolForgedIron);
  bezel.rotation.x = Math.PI / 2;
  bezel.position.set(0, -0.08, 0.195);
  g.add(bezel);

  const amberMat = flatMat('#d98c24', {
    roughness: 0.48,
    metalness: 0.05,
    emissive: '#6e3b05',
    emissiveIntensity: 0.35,
  });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.034, 0), amberMat);
  gem.scale.set(0.9, 1.25, 0.65);
  gem.position.set(0, -0.085, 0.21);
  g.add(gem);

  enableShadows(g);
  return g;
}

function buildGlovePair(): { left: THREE.Group; right: THREE.Group } {
  const pbr = getPbrMaterials();
  const gloveMat = pbr.makeTintedWoodMat('#5e3b21');
  const makeOne = (name: string) => {
    const g = new THREE.Group();
    g.name = name;

    // Tapered leather gauntlet wrapping wrist & hand back (aligned with bone +Y)
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.056, 0.14, 8), gloveMat);
    cuff.position.set(0, 0.015, 0);
    g.add(cuff);

    const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.069, 0.069, 0.032, 8), pbr.timberDark);
    trim.position.set(0, -0.045, 0);
    g.add(trim);

    const stud = new THREE.Mesh(new THREE.OctahedronGeometry(0.014, 0), pbr.rivetIron);
    stud.position.set(0, 0.04, 0.058);
    g.add(stud);

    enableShadows(g);
    return g;
  };
  return { left: makeOne('equip_glove_L'), right: makeOne('equip_glove_R') };
}

function buildLegArmorPair(metrics: EquipmentAnchorRig['metrics']): {
  hips: THREE.Group;
  left: THREE.Group;
  right: THREE.Group;
} {
  const pbr = getPbrMaterials();
  const trouserMat = pbr.makeFabricMat('#6e614d');
  const kneePadMat = pbr.timberDark;

  const hips = new THREE.Group();
  hips.name = 'equip_trousers_hips';
  const hipBand = new THREE.Mesh(
    new THREE.BoxGeometry(metrics.waistWidth * 0.96, 0.11, metrics.waistDepth * 0.96),
    trouserMat,
  );
  hips.add(hipBand);
  enableShadows(hips);

  const makeThigh = (name: string) => {
    const g = new THREE.Group();
    g.name = name;

    // Reinforced woven trouser thigh shell (anchor +Y up, +Z forward)
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.098, 0.24, 8), trouserMat);
    g.add(sleeve);

    // Stitched leather knee reinforcement on front (+Z)
    const knee = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.095, 0.05), kneePadMat);
    knee.position.set(0, -0.10, 0.085);
    g.add(knee);

    const rivet = new THREE.Mesh(new THREE.OctahedronGeometry(0.013, 0), pbr.rivetIron);
    rivet.position.set(0, -0.10, 0.114);
    g.add(rivet);

    enableShadows(g);
    return g;
  };

  return { hips, left: makeThigh('equip_thigh_L'), right: makeThigh('equip_thigh_R') };
}

function buildBootPair(): { left: THREE.Group; right: THREE.Group } {
  const pbr = getPbrMaterials();
  const bootMat = pbr.makeTintedWoodMat('#4f311b');
  const cuffMat = pbr.timberDark;

  const makeBoot = (name: string) => {
    const g = new THREE.Group();
    g.name = name;

    // Ankle cuff rising above foot joint (anchor +Y is world UP, +Z is toe FORWARD)
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.078, 0.16, 8), bootMat);
    shaft.position.set(0, 0.06, -0.005);
    g.add(shaft);

    const foldCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.088, 0.048, 8), cuffMat);
    foldCuff.position.set(0, 0.135, -0.005);
    g.add(foldCuff);

    // Sturdy cobbled boot foot & toe box grounded cleanly at sole y ≈ -0.06
    const footBox = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.085, 0.23), bootMat);
    footBox.position.set(0, -0.018, 0.045);
    g.add(footBox);

    // Forged iron toe cap rivet & thick sole
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.025, 0.24), pbr.darkRustedIron);
    sole.position.set(0, -0.052, 0.045);
    g.add(sole);

    enableShadows(g);
    return g;
  };

  return { left: makeBoot('equip_boot_L'), right: makeBoot('equip_boot_R') };
}

function buildCopperRing(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'equip_copper_ring';
  const copperMat = flatMat('#b86835', {
    roughness: 0.56,
    metalness: 0.72,
  });
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.011, 6, 10), copperMat);
  band.rotation.x = Math.PI / 2;
  g.add(band);

  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.016, 0), flatMat('#d99345', { roughness: 0.52, metalness: 0.65 }));
  gem.position.set(0, 0, 0.04);
  g.add(gem);

  enableShadows(g);
  return g;
}

function buildBackCloakVisual(): THREE.Group {
  const pbr = getPbrMaterials();
  const g = new THREE.Group();
  g.name = 'equip_back_cloak';

  // Draped matte wool cape hanging cleanly behind the upper back (-Z)
  const cloakMat = pbr.makeFabricMat('#7d302a');
  const cape = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.72, 0.045), cloakMat);
  cape.position.set(0, -0.34, -0.05);
  cape.rotation.x = 0.08;
  g.add(cape);

  const hem = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.08, 0.05), pbr.burlapLinen);
  hem.position.set(0, -0.70, -0.08);
  hem.rotation.x = 0.08;
  g.add(hem);

  enableShadows(g);
  return g;
}

function buildShouldersVisual(isRigged: boolean): THREE.Group {
  const pbr = getPbrMaterials();
  const g = new THREE.Group();
  g.name = 'equip_shoulders_pauldrons';
  const leatherMat = pbr.makeTintedWoodMat('#6b4122');

  // On player_01.glb, the built-in left Shoulder Guard mesh becomes visible when equipped;
  // add a matching riveted right pauldron (or both sides on fallback rig) for balanced armor silhouette.
  const sides = isRigged ? [-1] : [-1, 1];
  for (const sx of sides) {
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.135, 0.12, 8, 1, false, 0, Math.PI),
      leatherMat,
    );
    pad.rotation.set(0, sx > 0 ? Math.PI / 2 : -Math.PI / 2, sx * 0.25);
    pad.position.set(sx * 0.26, 0.04, 0);
    g.add(pad);

    const rim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.2), pbr.coolForgedIron);
    rim.position.set(sx * 0.28, -0.01, 0);
    g.add(rim);

    const rivet = new THREE.Mesh(new THREE.OctahedronGeometry(0.016, 0), pbr.rivetIron);
    rivet.position.set(sx * 0.31, 0.04, 0.06);
    g.add(rivet);
  }

  enableShadows(g);
  return g;
}

function clearGroup(group: THREE.Group): void {
  while (group.children.length > 0) {
    group.remove(group.children[0]);
  }
}

/**
 * Manages mounting & swapping 3D equipment visuals across all 11 equipment slots,
 * seamlessly re-attaching everything whenever the player anchor rig swaps from
 * the fallback rig to the loaded player_01.glb skeleton.
 */
export class PlayerEquipmentController {
  private anchors: EquipmentAnchorRig;
  private currentEquipment: Array<ItemStack | null> = Array.from(
    { length: EQUIP_SLOTS.length },
    () => null,
  );
  private syncToken = 0;

  constructor(initialAnchors: EquipmentAnchorRig) {
    this.anchors = initialAnchors;
  }

  setAnchors(nextAnchors: EquipmentAnchorRig): void {
    this.clearAllAnchors();
    this.anchors = nextAnchors;
    this.rebuildAll();
  }

  syncEquipment(equipment: ReadonlyArray<ItemStack | null>): void {
    this.currentEquipment = EQUIP_SLOTS.map((_, idx) => {
      const s = equipment[idx];
      return s ? { itemId: s.itemId, count: s.count } : null;
    });
    this.rebuildAll();
  }

  getEquippedVisibility(): EquippedSlotVisibility {
    const isFilled = (slotId: EquipSlotId): boolean => {
      const idx = EQUIP_SLOTS.findIndex((s) => s.id === slotId);
      return idx !== -1 && this.currentEquipment[idx] !== null;
    };
    return {
      hasBack: isFilled('back'),
      hasShoulders: isFilled('shoulders'),
      hasBelt: isFilled('belt'),
      hasChest: isFilled('chest'),
      hasHands: isFilled('hands'),
    };
  }

  private clearAllAnchors(): void {
    for (const slot of EQUIP_SLOTS) {
      clearGroup(this.anchors.slots[slot.id]);
    }
    clearGroup(this.anchors.bilateral.handsLeft);
    clearGroup(this.anchors.bilateral.handsRight);
    clearGroup(this.anchors.bilateral.legsLeft);
    clearGroup(this.anchors.bilateral.legsRight);
    clearGroup(this.anchors.bilateral.feetLeft);
    clearGroup(this.anchors.bilateral.feetRight);
  }

  private rebuildAll(): void {
    const token = ++this.syncToken;
    this.clearAllAnchors();

    EQUIP_SLOTS.forEach((slotMeta, idx) => {
      const stack = this.currentEquipment[idx];
      if (!stack) return;
      this.mountSlotItem(slotMeta.id, stack.itemId, token);
    });
  }

  private mountSlotItem(slotId: EquipSlotId, itemId: string, token: number): void {
    const anchor = this.anchors.slots[slotId];

    if (slotId === 'left_hand' || slotId === 'right_hand') {
      const side = slotId === 'left_hand' ? 'left' : 'right';
      if (itemId === 'worn_shortsword') {
        // Show procedural sword immediately, then swap cleanly to normalized sword_01.glb once loaded
        const procSword = buildProceduralShortsword();
        anchor.add(procSword);
        void loadNormalizedSwordGlb().then((glbSword) => {
          if (!glbSword || this.syncToken !== token) return;
          clearGroup(anchor);
          anchor.add(glbSword.clone(true));
        });
      } else if (itemId === 'rusty_hatchet') {
        anchor.add(buildRustyHatchet());
      } else if (itemId === 'wooden_pickaxe') {
        anchor.add(buildWoodenPickaxe());
      } else if (itemId === 'oak_buckler') {
        anchor.add(buildOakBuckler(side, this.anchors.isRigged));
      } else {
        anchor.add(buildProceduralShortsword());
      }
      return;
    }

    if (slotId === 'head') {
      anchor.add(buildHeadArmor(itemId, this.anchors.metrics.headRadius));
      return;
    }

    if (slotId === 'shoulders') {
      anchor.add(buildShouldersVisual(this.anchors.isRigged));
      return;
    }

    if (slotId === 'back') {
      // Built-in Scarf cloak also activates on player_01.glb; add draped back cape for full silhouette
      anchor.add(buildBackCloakVisual());
      return;
    }

    if (slotId === 'chest') {
      anchor.add(buildChestArmor(itemId, this.anchors.metrics));
      return;
    }

    if (slotId === 'belt') {
      anchor.add(buildBeltVisual(this.anchors.metrics));
      return;
    }

    if (slotId === 'neck') {
      anchor.add(buildNeckVisual());
      return;
    }

    if (slotId === 'hands') {
      const pair = buildGlovePair();
      this.anchors.bilateral.handsLeft.add(pair.left);
      this.anchors.bilateral.handsRight.add(pair.right);
      return;
    }

    if (slotId === 'legs') {
      const pair = buildLegArmorPair(this.anchors.metrics);
      anchor.add(pair.hips);
      this.anchors.bilateral.legsLeft.add(pair.left);
      this.anchors.bilateral.legsRight.add(pair.right);
      return;
    }

    if (slotId === 'feet') {
      const pair = buildBootPair();
      this.anchors.bilateral.feetLeft.add(pair.left);
      this.anchors.bilateral.feetRight.add(pair.right);
      return;
    }

    if (slotId === 'ring_1' || slotId === 'ring_2') {
      anchor.add(buildCopperRing());
    }
  }
}
