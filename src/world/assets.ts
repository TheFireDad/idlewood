import * as THREE from 'three';
import type { DockDef, LandmarkType } from './types.ts';
import { DOCK_DECK_Y } from './terrain.ts';
import { getPbrMaterials } from './textures.ts';

export const PLAYER_CAPSULE_RADIUS = 0.42;
/** Normalized realistic human height (m) for the player_01.glb character rig (1.75–1.85 m). */
export const PLAYER_TARGET_HEIGHT = 1.82;

export interface PlayerMetrics {
  height: number;
  radius: number;
  width: number;
  doorHeight: number;
  doorWidth: number;
  ceilingHeight: number;
}

export interface BuildingClearanceReport {
  fitsDoorHeight: boolean;
  fitsDoorWidth: boolean;
  fitsCeiling: boolean;
  headroomAtDoor: number;
  sideClearanceAtDoor: number;
  headroomAtCeiling: number;
}

export function flatMat(
  color: THREE.ColorRepresentation,
  opts: Partial<THREE.MeshStandardMaterialParameters> = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    flatShading: true,
    roughness: 0.86,
    metalness: 0.04,
    ...opts,
  });
}

export function enableShadows(obj: THREE.Object3D, cast = true, receive = true): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

export interface PlayerRig {
  root: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  cloak: THREE.Mesh;
}

/**
 * Playable medieval adventurer character rig with PBR-textured tunic/leather & animated limbs.
 */
export function createPlayerRig(): PlayerRig {
  const pbr = getPbrMaterials();
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Harmonized matte cloth/burlap, warm oak leather/wood, and cool forged iron
  const tunicMat = pbr.makeFabricMat('#4b664f');
  const cloakMat = pbr.makeFabricMat('#3a4a3f');
  const leatherMat = pbr.timberDark;
  const bootMat = pbr.makeTintedWoodMat('#4a2d18');
  const skinMat = flatMat('#e8be96', { roughness: 0.85, metalness: 0.0 });
  const hairMat = flatMat('#4a2e1a', { roughness: 0.9, metalness: 0.0 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.74, 0.36), tunicMat);
  torso.position.y = 1.06;
  body.add(torso);

  // Burlap shoulder mantle / scarf accent
  const mantle = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.16, 0.4), pbr.burlapLinen);
  mantle.position.y = 1.38;
  body.add(mantle);

  // Thick leather belt with Cool Forged Iron buckle & rivet (hidden by default for clean starting loadout)
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.4), leatherMat);
  belt.position.y = 0.76;
  belt.visible = false;
  body.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.06), pbr.coolForgedIron);
  buckle.position.set(0, 0.76, 0.21);
  buckle.visible = false;
  body.add(buckle);
  const bucklePin = new THREE.Mesh(new THREE.OctahedronGeometry(0.035, 0), pbr.rivetIron);
  bucklePin.position.set(0, 0.76, 0.24);
  bucklePin.visible = false;
  body.add(bucklePin);

  // Leather pack + rolled burlap bedroll on back (hidden by default)
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.24), pbr.timberWeathered);
  pack.position.set(0, 1.08, -0.26);
  pack.visible = false;
  body.add(pack);
  const packStrap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.07, 0.26), pbr.darkRustedIron);
  packStrap.position.set(0, 1.18, -0.26);
  packStrap.visible = false;
  body.add(packStrap);
  const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.46, 8), pbr.burlapLinen);
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 1.38, -0.26);
  bedroll.visible = false;
  body.add(bedroll);

  // Strapped Warm Oak & Cool Forged Iron hatchet on hip (hidden by default)
  const hipAxe = new THREE.Group();
  hipAxe.position.set(-0.34, 0.74, -0.02);
  hipAxe.rotation.x = 0.35;
  hipAxe.visible = false;
  const axeHaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.48, 8), pbr.timberWeathered);
  hipAxe.add(axeHaft);
  const axeHead = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.18), pbr.coolForgedIron);
  axeHead.position.set(0, -0.18, 0.06);
  hipAxe.add(axeHead);
  body.add(hipAxe);

  const cloak = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.78, 0.08), cloakMat);
  cloak.position.set(0, 0.96, -0.21);
  cloak.visible = false;
  body.add(cloak);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), skinMat);
  head.position.y = 1.63;
  body.add(head);

  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.17, 0.44), hairMat);
  hair.position.set(0, 1.8, -0.02);
  body.add(hair);

  const makeArm = (x: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 1.36, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 0.2), tunicMat);
    arm.position.y = -0.26;
    pivot.add(arm);
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.22), leatherMat);
    cuff.position.y = -0.44;
    pivot.add(cuff);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.15), skinMat);
    hand.position.y = -0.57;
    pivot.add(hand);
    body.add(pivot);
    return pivot;
  };
  const leftArm = makeArm(-0.38);
  const rightArm = makeArm(0.38);

  const makeLeg = (x: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.72, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.42, 0.24), pbr.makeFabricMat('#5b5346'));
    thigh.position.y = -0.21;
    pivot.add(thigh);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.34, 0.28), bootMat);
    boot.position.set(0, -0.55, 0.02);
    pivot.add(boot);
    body.add(pivot);
    return pivot;
  };
  const leftLeg = makeLeg(-0.16);
  const rightLeg = makeLeg(0.16);

  enableShadows(root);
  return { root, body, leftArm, rightArm, leftLeg, rightLeg, cloak };
}

let cachedPlayerMetrics: PlayerMetrics | null = null;

/**
 * Derives realistic walk-in building doorway & ceiling dimensions from the normalized
 * player height (PLAYER_TARGET_HEIGHT ≈ 1.82 m) and capsule radius (R = 0.42 m),
 * guaranteeing generous clearance for player_01.glb across all doors and interiors.
 */
export function getPlayerMetrics(): PlayerMetrics {
  if (cachedPlayerMetrics) return cachedPlayerMetrics;
  const height = PLAYER_TARGET_HEIGHT; // 1.82 m (within 1.75–1.85 m target range)
  const radius = PLAYER_CAPSULE_RADIUS;
  const width = radius * 2; // 0.84 m

  cachedPlayerMetrics = {
    height,
    radius,
    width,
    doorHeight: Math.max(2.75, Number((height * 1.52).toFixed(2))), // ~2.77 m (~1.52x H)
    doorWidth: Math.max(2.31, Number((width * 2.75).toFixed(2))), // ~2.31 m (2.75x capsule width)
    ceilingHeight: Math.max(4.2, Number((height * 2.32).toFixed(2))), // ~4.22 m (comfortable 3rd-person camera)
  };
  return cachedPlayerMetrics;
}

/**
 * Verifies that a loaded player model's measured Box3 dimensions clear all modular
 * doorways and ceilings comfortably.
 */
export function checkBuildingClearance(
  measuredHeight: number,
  measuredStandingWidth: number,
): BuildingClearanceReport {
  const m = getPlayerMetrics();
  const headroomAtDoor = Number((m.doorHeight - measuredHeight).toFixed(2));
  const sideClearanceAtDoor = Number((m.doorWidth - measuredStandingWidth).toFixed(2));
  const headroomAtCeiling = Number((m.ceilingHeight - measuredHeight).toFixed(2));
  return {
    fitsDoorHeight: headroomAtDoor >= 0.45,
    fitsDoorWidth: sideClearanceAtDoor >= 0.5,
    fitsCeiling: headroomAtCeiling >= 1.5,
    headroomAtDoor,
    sideClearanceAtDoor,
    headroomAtCeiling,
  };
}

export interface LocalBoxSpec {
  lx: number;
  lz: number;
  hx: number;
  hz: number;
}

export interface HingedDoorSpec {
  idSuffix: string;
  labelOpen: string;
  labelClose: string;
  pivot: THREE.Group;
  openAngle: number;
  isOpen: boolean;
  currentAngle: number;
  interactLocal: THREE.Vector3;
  colliderLocal: LocalBoxSpec;
}

export interface BuildingBuildResult {
  group: THREE.Group;
  footprintHalfSize: { hx: number; hz: number };
  localColliders: LocalBoxSpec[];
  doors: HingedDoorSpec[];
  chimneyTopLocal?: THREE.Vector3;
  flameMeshes: THREE.Mesh[];
  frontDoorLocal: THREE.Vector3;
  featureLocals: Record<string, THREE.Vector3>;
  innBedLocal?: THREE.Vector3;
  innChestLocal?: THREE.Vector3;
  setChestLidOpen?: (open: boolean) => void;
  updateInterior?: (dt: number) => void;
  cameraOccluders: THREE.Object3D[];
  placeableSurfaces: THREE.Object3D[];
}

/**
 * Builds a pitched triangular gable roof with PBR shingles/thatch and exposed dark rafters.
 */
function createGableRoof(
  width: number,
  depth: number,
  height: number,
  roofMat: THREE.Material,
  gableMat: THREE.Material,
): THREE.Group {
  const pbr = getPbrMaterials();
  const group = new THREE.Group();
  const overhangX = 0.65;
  const overhangZ = 0.72;
  const halfD = depth * 0.5 + overhangZ;
  const slopeLen = Math.hypot(halfD, height);
  const slopeAngle = Math.atan2(height, halfD);

  const panelGeo = new THREE.BoxGeometry(width + overhangX * 2, 0.28, slopeLen);

  const frontSlope = new THREE.Mesh(panelGeo, roofMat);
  frontSlope.position.set(0, height * 0.5, halfD * 0.5);
  frontSlope.rotation.x = slopeAngle;
  group.add(frontSlope);

  const backSlope = new THREE.Mesh(panelGeo, roofMat);
  backSlope.position.set(0, height * 0.5, -halfD * 0.5);
  backSlope.rotation.x = -slopeAngle;
  group.add(backSlope);

  // Ridge beam
  const ridge = new THREE.Mesh(
    new THREE.BoxGeometry(width + overhangX * 2 + 0.2, 0.26, 0.26),
    pbr.timberDark,
  );
  ridge.position.set(0, height + 0.05, 0);
  group.add(ridge);

  // Triangular end gables (thin end plates so interior rafters stay open & airy)
  const triShape = new THREE.Shape();
  triShape.moveTo(-depth * 0.5, 0);
  triShape.lineTo(depth * 0.5, 0);
  triShape.lineTo(0, height);
  triShape.closePath();
  const gablePlateGeo = new THREE.ExtrudeGeometry(triShape, { depth: 0.26, bevelEnabled: false });
  gablePlateGeo.rotateY(Math.PI / 2);

  const leftGable = new THREE.Mesh(gablePlateGeo, gableMat);
  leftGable.position.x = -width * 0.5;
  group.add(leftGable);

  const rightGable = new THREE.Mesh(gablePlateGeo, gableMat);
  rightGable.position.x = width * 0.5 - 0.26;
  group.add(rightGable);

  return group;
}

/**
 * Adds a hanging wooden medieval shop signpost in front of a building.
 */
function createShopSignpost(accentColor: string, iconKind: LandmarkType): THREE.Group {
  const pbr = getPbrMaterials();
  const group = new THREE.Group();

  const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.8, 0.18), pbr.timberDark);
  post.position.set(0, 1.4, 0);
  group.add(post);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 0.14), pbr.timberDark);
  arm.position.set(0.48, 2.6, 0);
  group.add(arm);

  const board = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.58, 0.08), pbr.timberWeathered);
  board.position.set(0.6, 2.16, 0);
  group.add(board);

  const emblemMat = flatMat(accentColor, { roughness: 0.55 });
  let emblemGeo: THREE.BufferGeometry;
  if (iconKind === 'inn') {
    emblemGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.28, 6);
  } else if (iconKind === 'blacksmith') {
    emblemGeo = new THREE.BoxGeometry(0.36, 0.18, 0.14);
  } else if (iconKind === 'apothecary') {
    emblemGeo = new THREE.OctahedronGeometry(0.18, 0);
  } else {
    emblemGeo = new THREE.BoxGeometry(0.26, 0.26, 0.12);
  }
  const emblem = new THREE.Mesh(emblemGeo, emblemMat);
  emblem.position.set(0.6, 2.16, 0);
  group.add(emblem);

  return group;
}

interface WallOpening {
  center: number; // Position along wall axis (-len/2..len/2)
  width: number;
  bottom: number; // Relative to floorY
  top: number; // Relative to floorY
  isWindow: boolean;
}

/**
 * Builds one wall along either the X axis (front/back) or Z axis (left/right)
 * with real geometric doorway & recessed see-through glass window cutouts,
 * returning exact per-segment collision boxes!
 */
function addSegmentedWall(
  group: THREE.Group,
  occluders: THREE.Object3D[],
  colliders: LocalBoxSpec[],
  axis: 'x' | 'z',
  fixedCoord: number,
  wallLen: number,
  wallHeight: number,
  floorY: number,
  thickness: number,
  wallMat: THREE.Material,
  openings: WallOpening[],
): void {
  const pbr = getPbrMaterials();
  const sorted = [...openings].sort((a, b) => a.center - b.center);
  const halfLen = wallLen * 0.5;
  let cursor = -halfLen;

  const addBox = (
    uStart: number,
    uEnd: number,
    yBottom: number,
    yTop: number,
    mat: THREE.Material,
    registerCollider: boolean,
  ) => {
    const segLen = uEnd - uStart;
    const segH = yTop - yBottom;
    if (segLen < 0.04 || segH < 0.04) return;
    const uMid = (uStart + uEnd) * 0.5;
    const yMid = floorY + (yBottom + yTop) * 0.5;

    const geo =
      axis === 'x'
        ? new THREE.BoxGeometry(segLen, segH, thickness)
        : new THREE.BoxGeometry(thickness, segH, segLen);
    const mesh = new THREE.Mesh(geo, mat);
    if (axis === 'x') {
      mesh.position.set(uMid, yMid, fixedCoord);
    } else {
      mesh.position.set(fixedCoord, yMid, uMid);
    }
    group.add(mesh);
    occluders.push(mesh);

    if (registerCollider) {
      if (axis === 'x') {
        colliders.push({ lx: uMid, lz: fixedCoord, hx: segLen * 0.5, hz: thickness * 0.5 + 0.05 });
      } else {
        colliders.push({ lx: fixedCoord, lz: uMid, hx: thickness * 0.5 + 0.05, hz: segLen * 0.5 });
      }
    }
  };

  for (const op of sorted) {
    const opStart = Math.max(-halfLen, op.center - op.width * 0.5);
    const opEnd = Math.min(halfLen, op.center + op.width * 0.5);

    // Solid full-height section before this opening
    if (opStart > cursor + 0.04) {
      addBox(cursor, opStart, 0, wallHeight, wallMat, true);
    }

    // Sill below opening (for windows, also blocks walking through window wall!)
    if (op.bottom > 0.04) {
      addBox(opStart, opEnd, 0, op.bottom, wallMat, true);
    }

    // Header transom above opening (no ground collider so player walks under doorways!)
    if (wallHeight - op.top > 0.04) {
      addBox(opStart, opEnd, op.top, wallHeight, wallMat, false);
    }

    // Recessed timber frame & translucent see-through glass pane for windows
    if (op.isWindow) {
      const winH = op.top - op.bottom;
      const yMid = floorY + (op.bottom + op.top) * 0.5;

      // Translucent see-through glass pane
      const glassGeo =
        axis === 'x'
          ? new THREE.PlaneGeometry(op.width - 0.12, winH - 0.12)
          : new THREE.PlaneGeometry(op.width - 0.12, winH - 0.12);
      const glass = new THREE.Mesh(glassGeo, pbr.glassPane);
      if (axis === 'x') {
        glass.position.set(op.center, yMid, fixedCoord);
      } else {
        glass.position.set(fixedCoord, yMid, op.center);
        glass.rotation.y = Math.PI / 2;
      }
      group.add(glass);

      // Recessed timber sill, header, jambs, and central cross-muntins
      const frameThick = thickness + 0.08;
      const frameBar = (w: number, h: number, d: number, px: number, py: number, pz: number) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), pbr.timberDark);
        m.position.set(px, py, pz);
        group.add(m);
      };

      if (axis === 'x') {
        frameBar(op.width + 0.14, 0.12, frameThick, op.center, floorY + op.bottom + 0.04, fixedCoord);
        frameBar(op.width + 0.14, 0.1, frameThick, op.center, floorY + op.top - 0.04, fixedCoord);
        frameBar(0.1, winH, frameThick, opStart + 0.04, yMid, fixedCoord);
        frameBar(0.1, winH, frameThick, opEnd - 0.04, yMid, fixedCoord);
        // Cross muntins
        frameBar(0.06, winH - 0.1, 0.08, op.center, yMid, fixedCoord);
        frameBar(op.width - 0.1, 0.06, 0.08, op.center, yMid, fixedCoord);
      } else {
        frameBar(frameThick, 0.12, op.width + 0.14, fixedCoord, floorY + op.bottom + 0.04, op.center);
        frameBar(frameThick, 0.1, op.width + 0.14, fixedCoord, floorY + op.top - 0.04, op.center);
        frameBar(frameThick, winH, 0.1, fixedCoord, yMid, opStart + 0.04);
        frameBar(frameThick, winH, 0.1, fixedCoord, yMid, opEnd - 0.04);
        frameBar(0.08, winH - 0.1, 0.06, fixedCoord, yMid, op.center);
        frameBar(0.08, 0.06, op.width - 0.1, fixedCoord, yMid, op.center);
      }
    } else {
      // Doorway timber surround jambs + lintel
      const frameThick = thickness + 0.1;
      const jambH = op.top;
      if (axis === 'x') {
        const jL = new THREE.Mesh(new THREE.BoxGeometry(0.14, jambH, frameThick), pbr.timberDark);
        jL.position.set(opStart + 0.05, floorY + jambH * 0.5, fixedCoord);
        const jR = jL.clone();
        jR.position.x = opEnd - 0.05;
        const lintel = new THREE.Mesh(
          new THREE.BoxGeometry(op.width + 0.24, 0.16, frameThick + 0.04),
          pbr.timberDark,
        );
        lintel.position.set(op.center, floorY + op.top + 0.04, fixedCoord);
        group.add(jL, jR, lintel);
      } else {
        const jL = new THREE.Mesh(new THREE.BoxGeometry(frameThick, jambH, 0.14), pbr.timberDark);
        jL.position.set(fixedCoord, floorY + jambH * 0.5, opStart + 0.05);
        const jR = jL.clone();
        jR.position.z = opEnd - 0.05;
        const lintel = new THREE.Mesh(
          new THREE.BoxGeometry(frameThick + 0.04, 0.16, op.width + 0.24),
          pbr.timberDark,
        );
        lintel.position.set(fixedCoord, floorY + op.top + 0.04, op.center);
        group.add(jL, jR, lintel);
      }
    }

    cursor = opEnd;
  }

  // Remaining solid wall section after last opening
  if (halfLen > cursor + 0.04) {
    addBox(cursor, halfLen, 0, wallHeight, wallMat, true);
  }
}

/**
 * Builds a swinging chunky warm-oak vertical-plank door with dark iron strap hinges & oversized 3D rivets.
 */
function createHingedDoor(
  doorWidth: number,
  doorHeight: number,
  floorY: number,
  wallZ: number,
  idSuffix: string,
  doorName: string,
): HingedDoorSpec {
  const pbr = getPbrMaterials();
  const leafW = doorWidth - 0.16;
  const leafH = doorHeight - 0.08;

  const pivot = new THREE.Group();
  pivot.position.set(-leafW * 0.5, floorY, wallZ);

  // Bold vertical-grooved warm oak plank door leaf
  const panel = new THREE.Mesh(new THREE.BoxGeometry(leafW, leafH, 0.14), pbr.oakDoorPlanks);
  panel.position.set(leafW * 0.5, leafH * 0.5, 0);
  pivot.add(panel);

  // Thick beveled dark oak perimeter frame bars
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(leafW + 0.02, 0.14, 0.17), pbr.timberDark);
  topRail.position.set(leafW * 0.5, leafH - 0.07, 0);
  const botRail = topRail.clone();
  botRail.position.y = 0.07;
  pivot.add(topRail, botRail);

  // Heavy Cool Forged Iron strap hinges with oversized 3D rivets (#8A8D93)
  const rivetGeo = new THREE.CylinderGeometry(0.036, 0.042, 0.21, 8);
  rivetGeo.rotateX(Math.PI / 2);
  for (const hy of [0.54, leafH - 0.58]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(leafW * 0.68, 0.15, 0.18), pbr.coolForgedIron);
    strap.position.set(leafW * 0.35, hy, 0);
    pivot.add(strap);

    for (const rx of [0.16, leafW * 0.36, leafW * 0.58]) {
      const rivet = new THREE.Mesh(rivetGeo, pbr.rivetIron);
      rivet.position.set(rx, hy, 0);
      pivot.add(rivet);
    }
  }

  // Dark Rusted Iron ring handle mounted on a riveted backplate
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.18), pbr.darkRustedIron);
  plate.position.set(leafW - 0.26, 1.15, 0);
  pivot.add(plate);
  const plateRivet = new THREE.Mesh(rivetGeo, pbr.rivetIron);
  plateRivet.position.set(leafW - 0.26, 1.26, 0);
  pivot.add(plateRivet);

  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.028, 6, 8), pbr.coolForgedIron);
  handle.position.set(leafW - 0.26, 1.12, 0.1);
  pivot.add(handle);
  const handleBack = handle.clone();
  handleBack.position.z = -0.1;
  pivot.add(handleBack);

  return {
    idSuffix,
    labelOpen: `Open ${doorName}`,
    labelClose: `Close ${doorName}`,
    pivot,
    openAngle: 1.62,
    isOpen: false,
    currentAngle: 0,
    interactLocal: new THREE.Vector3(0, floorY + 1.35, wallZ),
    colliderLocal: { lx: 0, lz: wallZ, hx: leafW * 0.5, hz: 0.16 },
  };
}

/**
 * Adds exposed overhead dark-oak ceiling rafters & corner timber posts to a hollow walk-in building.
 */
function addTimberFrameAndRafters(
  group: THREE.Group,
  w: number,
  d: number,
  wallH: number,
  floorY: number,
): void {
  const pbr = getPbrMaterials();
  const hw = w * 0.5;
  const hd = d * 0.5;

  // Corner timber posts
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, wallH + 0.1, 0.32), pbr.timberDark);
      post.position.set(sx * hw, floorY + wallH * 0.5, sz * hd);
      group.add(post);
    }
  }

  // Perimeter top wall plates
  const plateX = new THREE.BoxGeometry(w + 0.3, 0.24, 0.32);
  for (const sz of [-hd, hd]) {
    const p = new THREE.Mesh(plateX, pbr.timberDark);
    p.position.set(0, floorY + wallH, sz);
    group.add(p);
  }
  const plateZ = new THREE.BoxGeometry(0.32, 0.24, d + 0.3);
  for (const sx of [-hw, hw]) {
    const p = new THREE.Mesh(plateZ, pbr.timberDark);
    p.position.set(sx, floorY + wallH, 0);
    group.add(p);
  }

  // Exposed interior ceiling rafters spanning depth
  const rafterCount = Math.max(3, Math.floor(w / 2.6));
  for (let i = 1; i < rafterCount; i++) {
    const rx = -hw + (i / rafterCount) * w;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, d - 0.1), pbr.timberDark);
    beam.position.set(rx, floorY + wallH - 0.14, 0);
    group.add(beam);
  }
}

/**
 * Helper to create a wooden counter/table with optional collider.
 */
function createCounter(w: number, h: number, d: number): THREE.Group {
  const pbr = getPbrMaterials();
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(w - 0.14, h - 0.1, d - 0.14), pbr.timberDark);
  base.position.y = (h - 0.1) * 0.5;
  g.add(base);
  const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), pbr.timberWeathered);
  top.position.y = h - 0.06;
  g.add(top);
  return g;
}

/**
 * Helper to create wall shelving stocked with bottles/bolts/goods.
 */
function createWallShelf(w: number, itemColors: string[]): THREE.Group {
  const pbr = getPbrMaterials();
  const g = new THREE.Group();
  for (const sx of [-w * 0.45, w * 0.45]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.2, 0.36), pbr.timberDark);
    post.position.set(sx, 1.1, 0);
    g.add(post);
  }
  for (let row = 0; row < 3; row++) {
    const sy = 0.65 + row * 0.68;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.4), pbr.timberWeathered);
    plank.position.set(0, sy, 0);
    g.add(plank);

    for (let i = 0; i < 4; i++) {
      const col = itemColors[(row * 4 + i) % itemColors.length];
      const item = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.13, 0.28, 6),
        flatMat(col, { roughness: 0.45 }),
      );
      item.position.set(-w * 0.34 + i * (w * 0.225), sy + 0.18, 0);
      g.add(item);
    }
  }
  return g;
}

/**
 * Creates one of the 7 player-proportioned, hollow walk-in landmark buildings with
 * PBR textures, recessed see-through glass windows, hinged doors, per-wall colliders, and interiors.
 */
export function createLandmarkBuilding(type: LandmarkType): BuildingBuildResult {
  const pbr = getPbrMaterials();
  const metrics = getPlayerMetrics();
  const group = new THREE.Group();
  const localColliders: LocalBoxSpec[] = [];
  const doors: HingedDoorSpec[] = [];
  const flameMeshes: THREE.Mesh[] = [];
  const featureLocals: Record<string, THREE.Vector3> = {};
  const cameraOccluders: THREE.Object3D[] = [];
  const placeableSurfaces: THREE.Object3D[] = [];

  const floorY = 0.05;
  const wallThick = 0.36;
  const doorW = metrics.doorWidth; // ~2.31 m
  const doorH = metrics.doorHeight; // ~2.75 m
  const ceilH = metrics.ceilingHeight; // ~4.19 m

  const addFloorAndPlinth = (w: number, d: number, floorMat: THREE.Material) => {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.38, d + 0.5), pbr.roughStone);
    plinth.position.y = floorY - 0.21;
    group.add(plinth);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.06, d - 0.1), floorMat);
    floor.position.y = floorY - 0.025;
    group.add(floor);
    placeableSurfaces.push(floor);
  };

  // Chunky Dark Rusted Iron lantern cage holding a Beeswax candle (#D8C798)
  const addInteriorLantern = (x: number, y: number, z: number, intensity = 5.5) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 8), pbr.darkRustedIron);
    chain.position.y = 0.32;
    g.add(chain);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 8), pbr.darkRustedIron);
    cap.position.y = 0.12;
    g.add(cap);
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.06, 8), pbr.darkRustedIron);
    pan.position.y = -0.18;
    g.add(pan);
    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.2, 8), pbr.beeswax);
    candle.position.y = -0.06;
    g.add(candle);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.12, 6),
      flatMat('#ffd478', { emissive: '#ffaa32', emissiveIntensity: 1.0 }),
    );
    flame.position.y = 0.08;
    g.add(flame);
    const light = new THREE.PointLight('#ffbe66', intensity, 13, 1.7);
    light.position.y = -0.15;
    g.add(light);
    group.add(g);
  };

  if (type === 'inn') {
    // Spacious Idlewood Inn Great Room (14m x 11m) with dedicated open East Tavern Bar,
    // hearth & large rug spawn hall (no bedroom clutter on ground floor), and West-wall
    // interior staircase climbing to an upstairs hallway with Player Room doors.
    const w = 14.0;
    const d = 11.0;
    const wallH = ceilH + 1.18; // Generous ~5.40m hall ceiling for upstairs hallway clearance
    const hw = w * 0.5;
    const hd = d * 0.5;
    const upstairsY = floorY + 2.65;

    addFloorAndPlinth(w, d, pbr.timberFloor);

    // Front wall (+Z): wide proportional doorway + 2 large recessed see-through windows
    addSegmentedWall(group, cameraOccluders, localColliders, 'x', hd, w, wallH, floorY, wallThick, pbr.limePlaster, [
      { center: -4.2, width: 1.85, bottom: 1.15, top: 2.65, isWindow: true },
      { center: 0, width: doorW, bottom: 0, top: doorH, isWindow: false },
      { center: 4.2, width: 1.85, bottom: 1.15, top: 2.65, isWindow: true },
    ]);
    // Back wall (-Z): tavern bar window on East side; solid plaster behind fireplace & upstairs room door
    addSegmentedWall(group, cameraOccluders, localColliders, 'x', -hd, w, wallH, floorY, wallThick, pbr.limePlaster, [
      { center: 4.55, width: 1.8, bottom: 1.95, top: 3.35, isWindow: true },
    ]);
    // Left (-X) wall: elevated stairwell window illuminating the West-wall interior staircase
    addSegmentedWall(group, cameraOccluders, localColliders, 'z', -hw, d, wallH, floorY, wallThick, pbr.limePlaster, [
      { center: 1.1, width: 1.8, bottom: 2.35, top: 3.75, isWindow: true },
    ]);
    // Right (+X) wall: broad tavern window illuminating the open bar & seating area
    addSegmentedWall(group, cameraOccluders, localColliders, 'z', hw, d, wallH, floorY, wallThick, pbr.limePlaster, [
      { center: 0.8, width: 2.1, bottom: 1.2, top: 2.65, isWindow: true },
    ]);

    addTimberFrameAndRafters(group, w, d, wallH, floorY);

    // Grand steep thatched gable roof
    const roof = createGableRoof(w + 0.4, d + 0.4, 3.8, pbr.thatchRoof, pbr.limePlaster);
    roof.position.y = floorY + wallH;
    group.add(roof);
    cameraOccluders.push(roof);

    // Front porch overhang
    const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(doorW + 1.6, 0.18, 1.8), pbr.warmTileRoof);
    porchRoof.position.set(0, floorY + doorH + 0.65, hd + 0.85);
    porchRoof.rotation.x = 0.22;
    group.add(porchRoof);
    for (const sx of [-(doorW * 0.5 + 0.55), doorW * 0.5 + 0.55]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, doorH + 0.5, 0.2), pbr.timberDark);
      p.position.set(sx, floorY + (doorH + 0.5) * 0.5, hd + 1.55);
      group.add(p);
    }

    // Swinging front door
    const frontDoor = createHingedDoor(doorW, doorH, floorY, hd, 'front_door', 'Inn Door');
    group.add(frontDoor.pivot);
    doors.push(frontDoor);

    // 1. Grand Stone Hearth Fireplace (North wall, aligned with Great Room rug)
    const hearthX = -1.2;
    const hearthZ = -hd + 0.68;
    const hearthBase = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.55, 1.2), pbr.roughStoneDark);
    hearthBase.position.set(hearthX, floorY + 1.275, hearthZ);
    group.add(hearthBase);
    localColliders.push({ lx: hearthX, lz: hearthZ, hx: 1.65, hz: 0.68 });

    // Raised stone hearth apron & thick Warm Oak mantle beam
    const hearthApron = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.16, 1.75), pbr.roughStone);
    hearthApron.position.set(hearthX, floorY + 0.08, hearthZ + 0.25);
    group.add(hearthApron);
    const mantleBeam = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.24, 0.42), pbr.timberDark);
    mantleBeam.position.set(hearthX, floorY + 2.15, hearthZ + 0.58);
    group.add(mantleBeam);
    for (const rx of [-1.45, 0, 1.45]) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 0.16), pbr.darkRustedIron);
      bracket.position.set(hearthX + rx, floorY + 1.94, hearthZ + 0.64);
      group.add(bracket);
    }

    // Firebox logs, Forged Iron grate bars, cauldron & dual animated flames + warm firelight
    for (const logAng of [-0.3, 0.35]) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 1.1, 8), pbr.treeBark);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = logAng;
      log.position.set(hearthX, floorY + 0.28, hearthZ + 0.52);
      group.add(log);
    }
    const grate = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.45), pbr.darkRustedIron);
    grate.position.set(hearthX, floorY + 0.2, hearthZ + 0.55);
    group.add(grate);

    const hearthFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.46, 0.98, 6),
      flatMat('#ff7a22', { emissive: '#ff5200', emissiveIntensity: 1.0 }),
    );
    hearthFlame.position.set(hearthX - 0.12, floorY + 0.72, hearthZ + 0.58);
    group.add(hearthFlame);
    flameMeshes.push(hearthFlame);

    const hearthFlame2 = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.74, 5),
      flatMat('#ffbe44', { emissive: '#ff8a18', emissiveIntensity: 1.0 }),
    );
    hearthFlame2.position.set(hearthX + 0.28, floorY + 0.62, hearthZ + 0.6);
    group.add(hearthFlame2);
    flameMeshes.push(hearthFlame2);

    const hearthLight = new THREE.PointLight('#ff9a3c', 7.4, 16, 1.6);
    hearthLight.position.set(hearthX, floorY + 1.25, hearthZ + 1.15);
    group.add(hearthLight);

    const pot = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 6), pbr.hammeredIron);
    pot.position.set(hearthX, floorY + 1.15, hearthZ + 0.65);
    group.add(pot);

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.65, 6.8, 1.25), pbr.roughStoneDark);
    chimney.position.set(hearthX, floorY + wallH + 1.1, hearthZ);
    group.add(chimney);

    // 2. Large Woven Great Room Rug (5.6m x 4.2m) — spacious, uncluttered multi-player spawn hall!
    const rugBorder = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.03, 4.2),
      pbr.burlapLinen,
    );
    rugBorder.position.set(-1.2, floorY + 0.015, 0.2);
    group.add(rugBorder);
    const rugInner = new THREE.Mesh(
      new THREE.BoxGeometry(5.08, 0.036, 3.68),
      pbr.makeFabricMat('#8a3834'),
    );
    rugInner.position.set(-1.2, floorY + 0.02, 0.2);
    group.add(rugInner);

    // 3. Inn Storage Chest neatly tucked along the South-West front wall (zero walkway obstruction!)
    const chestX = -3.4;
    const chestZ = 4.65;
    const chest = new THREE.Group();
    chest.position.set(chestX, floorY, chestZ);
    chest.rotation.y = Math.PI;
    const chestBase = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.64, 0.84), pbr.timberWeathered);
    chestBase.position.y = 0.32;
    chest.add(chestBase);
    const chestRivetGeo = new THREE.OctahedronGeometry(0.036, 0);
    for (const bx of [-0.46, 0.46]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.66, 0.89), pbr.coolForgedIron);
      band.position.set(bx, 0.32, 0);
      chest.add(band);
      for (const rz of [-0.45, 0.45]) {
        const riv = new THREE.Mesh(chestRivetGeo, pbr.rivetIron);
        riv.position.set(bx, 0.42, rz);
        chest.add(riv);
      }
    }
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.64, -0.42);
    const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.24, 0.86), pbr.timberDark);
    lidMesh.position.set(0, 0.12, 0.42);
    lidPivot.add(lidMesh);
    for (const bx of [-0.46, 0.46]) {
      const lidBand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 0.89), pbr.coolForgedIron);
      lidBand.position.set(bx, 0.12, 0.42);
      lidPivot.add(lidBand);
    }
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.08), pbr.rivetIron);
    clasp.position.set(0, 0.04, 0.86);
    lidPivot.add(clasp);
    chest.add(lidPivot);
    group.add(chest);
    localColliders.push({ lx: chestX, lz: chestZ, hx: 0.72, hz: 0.48 });

    let chestLidOpen = false;
    let chestLidAngle = 0;

    // 4. Dedicated Open Tavern Bar & Innkeeper Area (East side — 100% clear, no stairs blocking view/path!)
    const barCounter = createCounter(3.8, 1.08, 0.88);
    barCounter.position.set(4.55, floorY, -1.95);
    group.add(barCounter);
    placeableSurfaces.push(barCounter);
    localColliders.push({ lx: 4.55, lz: -1.95, hx: 1.95, hz: 0.48 });

    // Wooden tankards on the bar top
    for (const mx of [3.5, 4.15, 5.45]) {
      const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.22, 8), pbr.timberWeathered);
      mug.position.set(mx, floorY + 1.19, -1.92);
      group.add(mug);
    }

    const tavernShelf = createWallShelf(3.0, ['#7e4c28', '#528a58', '#99403c', '#d8c798']);
    tavernShelf.position.set(4.55, floorY, -hd + 0.45);
    group.add(tavernShelf);

    // Ale keg tucked cleanly in the North-East corner behind the bar
    const barKeg = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.34, 0.88, 10), pbr.timberWeathered);
    barKeg.position.set(6.28, floorY + 0.44, -4.65);
    group.add(barKeg);
    for (const by of [0.22, 0.66]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.022, 6, 10), pbr.coolForgedIron);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.set(6.28, floorY + by, -4.65);
      group.add(hoop);
    }
    localColliders.push({ lx: 6.28, lz: -4.65, hx: 0.42, hz: 0.42 });

    // 5. Relocated Interior Staircase flush against the West Wall (lx: -6.82..-5.32, South -> North)
    // leading cleanly up to an Upstairs Hallway Gallery with framed Player Room doors!
    const stairGroup = new THREE.Group();
    const stepCount = 10;
    const stairZStart = 3.25;
    const stairZEnd = -1.2;
    const stairX = -6.07;
    const stairW = 1.5;
    const stepRise = 2.65 / stepCount;
    const stepRun = (stairZStart - stairZEnd) / stepCount;

    for (let s = 0; s < stepCount; s++) {
      const topY = floorY + (s + 1) * stepRise;
      const cz = stairZStart - (s + 0.5) * stepRun;
      // Solid riser-to-floor or thick oak carriage tread so steps look architectural & never float
      const riserH = Math.min(topY - floorY, stepRise + 0.16);
      const tread = new THREE.Mesh(new THREE.BoxGeometry(stairW, riserH, stepRun + 0.04), pbr.timberWeathered);
      tread.position.set(stairX, topY - riserH * 0.5, cz);
      stairGroup.add(tread);
    }
    // Under-stair dark oak side stringer & solid wainscot panel along inner edge (lx = -5.32)
    const stairSlopeLen = Math.hypot(stairZStart - stairZEnd, 2.65);
    const stairSlopeAngle = Math.atan2(2.65, stairZStart - stairZEnd);
    const innerRail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, stairSlopeLen + 0.25), pbr.timberDark);
    innerRail.position.set(-5.32, floorY + 1.325 + 0.88, (stairZStart + stairZEnd) * 0.5);
    innerRail.rotation.x = stairSlopeAngle;
    stairGroup.add(innerRail);

    const innerStringer = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, stairSlopeLen + 0.15), pbr.timberDark);
    innerStringer.position.set(-5.32, floorY + 1.325 - 0.1, (stairZStart + stairZEnd) * 0.5);
    innerStringer.rotation.x = stairSlopeAngle;
    stairGroup.add(innerStringer);

    for (let b = 0; b <= 5; b++) {
      const f = b / 5;
      const bz = stairZStart - f * (stairZStart - stairZEnd);
      const by = floorY + f * 2.65;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.92, 0.1), pbr.timberDark);
      post.position.set(-5.32, by + 0.46, bz);
      stairGroup.add(post);
    }
    group.add(stairGroup);
    // Slim inner rail collider keeps players entering cleanly from the open South bottom (lz > 3.35)
    localColliders.push({ lx: -5.28, lz: 0.95, hx: 0.08, hz: 2.15 });

    // 6. Upstairs Hallway Gallery (NW upper landing, y = upstairsY, overlooking the Great Room)
    const hallMinX = -6.82;
    const hallMaxX = -3.45;
    const hallMinZ = -5.28;
    const hallMaxZ = -1.2;
    const hallW = hallMaxX - hallMinX;
    const hallD = hallMaxZ - hallMinZ;
    const hallCx = (hallMinX + hallMaxX) * 0.5;
    const hallCz = (hallMinZ + hallMaxZ) * 0.5;

    const hallDeck = new THREE.Mesh(new THREE.BoxGeometry(hallW, 0.18, hallD), pbr.timberFloor);
    hallDeck.position.set(hallCx, upstairsY - 0.09, hallCz);
    group.add(hallDeck);
    placeableSurfaces.push(hallDeck);

    // Sturdy Warm Oak support posts & beam beneath the gallery corner
    for (const [px, pz] of [
      [-3.56, -1.32],
      [-3.56, -5.15],
    ] as const) {
      const supportPost = new THREE.Mesh(new THREE.BoxGeometry(0.24, upstairsY - floorY, 0.24), pbr.timberDark);
      supportPost.position.set(px, floorY + (upstairsY - floorY) * 0.5, pz);
      group.add(supportPost);
    }
    localColliders.push({ lx: -3.56, lz: -1.32, hx: 0.18, hz: 0.18 });

    const galleryBeam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, hallD), pbr.timberDark);
    galleryBeam.position.set(-3.56, upstairsY - 0.2, hallCz);
    group.add(galleryBeam);

    // Balcony railing along the East edge (lx = -3.52) and South-East edge (lz = -1.26, lx: -5.32..-3.52)
    const eastTopRail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, hallD), pbr.timberDark);
    eastTopRail.position.set(-3.52, upstairsY + 0.92, hallCz);
    group.add(eastTopRail);
    for (let i = 0; i <= 4; i++) {
      const rz = hallMinZ + 0.15 + (i / 4) * (hallD - 0.3);
      const bal = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.92, 0.08), pbr.timberWeathered);
      bal.position.set(-3.52, upstairsY + 0.46, rz);
      group.add(bal);
    }
    const southBalW = hallMaxX - -5.32;
    const southTopRail = new THREE.Mesh(new THREE.BoxGeometry(southBalW, 0.1, 0.11), pbr.timberDark);
    southTopRail.position.set((-5.32 + hallMaxX) * 0.5, upstairsY + 0.92, -1.26);
    group.add(southTopRail);
    for (let i = 0; i <= 2; i++) {
      const rx = -5.22 + (i / 2) * (southBalW - 0.2);
      const bal = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.92, 0.08), pbr.timberWeathered);
      bal.position.set(rx, upstairsY + 0.46, -1.26);
      group.add(bal);
    }

    // Helper to build framed Warm Oak Player Room Doors along the upstairs hallway
    const addUpstairsRoomDoor = (px: number, pz: number, rotY: number) => {
      const doorGrp = new THREE.Group();
      doorGrp.position.set(px, upstairsY, pz);
      doorGrp.rotation.y = rotY;
      const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.22, 0.18), pbr.timberDark);
      frameL.position.set(-0.62, 1.11, 0);
      const frameR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.22, 0.18), pbr.timberDark);
      frameR.position.set(0.62, 1.11, 0);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.18, 0.2), pbr.timberDark);
      lintel.position.set(0, 2.24, 0);
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.12, 2.12, 0.1), pbr.oakDoorPlanks);
      leaf.position.set(0, 1.06, -0.02);
      const handle = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), pbr.coolForgedIron);
      handle.position.set(0.38, 0.98, 0.06);
      const plaque = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.14, 0.04),
        flatMat('#b89042', { roughness: 0.62, metalness: 0.55 }),
      );
      plaque.position.set(0, 1.62, 0.05);
      doorGrp.add(frameL, frameR, lintel, leaf, handle, plaque);
      for (const hy of [0.45, 1.65]) {
        const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.04), pbr.darkRustedIron);
        hinge.position.set(-0.42, hy, 0.05);
        doorGrp.add(hinge);
      }
      group.add(doorGrp);
    };

    // Room 101 (North upper wall — Player Room rest interactable) & Room 102 (West upper wall)
    const room1DoorX = -5.1;
    const room1DoorZ = -hd + 0.24;
    addUpstairsRoomDoor(room1DoorX, room1DoorZ, 0);
    addUpstairsRoomDoor(-hw + 0.24, -3.2, Math.PI / 2);

    // Warm upstairs hallway lantern lighting the room doors
    const upstairsLight = new THREE.PointLight('#ffca74', 3.4, 9, 1.8);
    upstairsLight.position.set(-5.1, upstairsY + 2.1, -3.2);
    group.add(upstairsLight);

    addInteriorLantern(-1.4, floorY + wallH - 0.85, 0.4, 6.2);
    addInteriorLantern(3.8, floorY + wallH - 0.85, 0.2, 6.0);

    const sign = createShopSignpost('#f0b63a', 'inn');
    sign.position.set(-4.6, 0, hd + 1.6);
    group.add(sign);

    enableShadows(group);
    featureLocals.cooking_hearth = new THREE.Vector3(hearthX, floorY + 1.1, hearthZ + 1.25);

    return {
      group,
      footprintHalfSize: { hx: hw + 0.35, hz: hd + 0.35 },
      localColliders,
      doors,
      chimneyTopLocal: new THREE.Vector3(hearthX, floorY + wallH + 4.4, hearthZ),
      flameMeshes,
      frontDoorLocal: new THREE.Vector3(0, floorY + 1.1, hd + 1.5),
      featureLocals,
      innBedLocal: new THREE.Vector3(room1DoorX, upstairsY + 1.1, room1DoorZ + 0.42),
      innChestLocal: new THREE.Vector3(chestX, floorY + 1.1, chestZ),
      setChestLidOpen: (open: boolean) => {
        chestLidOpen = open;
      },
      updateInterior: (dt: number) => {
        const target = chestLidOpen ? -1.08 : 0;
        chestLidAngle += (target - chestLidAngle) * Math.min(1, dt * 8);
        lidPivot.rotation.x = chestLidAngle;
      },
      cameraOccluders,
      placeableSurfaces,
    };
  }

  if (type === 'blacksmith') {
    const w = 10.6;
    const d = 8.2;
    const wallH = ceilH + 0.1;
    const hw = w * 0.5;
    const hd = d * 0.5;

    addFloorAndPlinth(w, d, pbr.roughStone);

    // Front wall (+Z) with wide doorway + wide open smithing bay window
    addSegmentedWall(group, cameraOccluders, localColliders, 'x', hd, w, wallH, floorY, wallThick, pbr.roughStone, [
      { center: -2.8, width: 2.0, bottom: 1.05, top: 2.65, isWindow: true },
      { center: 0.4, width: doorW + 0.3, bottom: 0, top: doorH, isWindow: false },
      { center: 3.4, width: 1.6, bottom: 1.15, top: 2.6, isWindow: true },
    ]);
    addSegmentedWall(group, cameraOccluders, localColliders, 'x', -hd, w, wallH, floorY, wallThick, pbr.roughStone, [
      { center: 2.6, width: 1.6, bottom: 1.2, top: 2.55, isWindow: true },
    ]);
    addSegmentedWall(group, cameraOccluders, localColliders, 'z', -hw, d, wallH, floorY, wallThick, pbr.roughStone, [
      { center: 0.8, width: 1.8, bottom: 1.1, top: 2.6, isWindow: true },
    ]);
    addSegmentedWall(group, cameraOccluders, localColliders, 'z', hw, d, wallH, floorY, wallThick, pbr.roughStone, [
      { center: 0, width: 1.8, bottom: 1.1, top: 2.6, isWindow: true },
    ]);

    addTimberFrameAndRafters(group, w, d, wallH, floorY);

    const roof = createGableRoof(w + 0.3, d + 0.3, 2.9, pbr.slateRoof, pbr.timberDark);
    roof.position.y = floorY + wallH;
    group.add(roof);
    cameraOccluders.push(roof);

    // Swinging heavy smithy door
    const door = createHingedDoor(doorW + 0.3, doorH, floorY, hd, 'front_door', 'Smithy Door');
    door.pivot.position.x += 0.4;
    door.interactLocal.x = 0.4;
    door.colliderLocal.lx = 0.4;
    group.add(door.pivot);
    doors.push(door);

    // Interior Stone Furnace + Tall Chimney (northwest corner inside)
    const furnX = -3.1;
    const furnZ = -2.2;
    const furnace = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.4, 1.7), pbr.roughStoneDark);
    furnace.position.set(furnX, floorY + 1.2, furnZ);
    group.add(furnace);
    localColliders.push({ lx: furnX, lz: furnZ, hx: 1.1, hz: 0.9 });

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.2, 5.8, 1.2), pbr.roughStoneDark);
    chimney.position.set(furnX, floorY + wallH + 1.2, furnZ);
    group.add(chimney);

    const embers = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.72, 0.28),
      flatMat('#ff5e1a', { emissive: '#ff4800', emissiveIntensity: 1.15 }),
    );
    embers.position.set(furnX, floorY + 1.15, furnZ + 0.82);
    group.add(embers);
    flameMeshes.push(embers);

    // Heavy Iron Anvil on Oak Block (center-left inside)
    const anvX = -2.4;
    const anvZ = 0.8;
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 0.68, 8), pbr.treeBark);
    stump.position.set(anvX, floorY + 0.34, anvZ);
    group.add(stump);
    const anvilBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.3, 0.36), pbr.hammeredIron);
    anvilBase.position.set(anvX, floorY + 0.82, anvZ);
    group.add(anvilBase);
    const anvilTop = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.24, 0.4), pbr.hammeredIron);
    anvilTop.position.set(anvX, floorY + 1.04, anvZ);
    group.add(anvilTop);
    localColliders.push({ lx: anvX, lz: anvZ, hx: 0.62, hz: 0.56 });

    // Tool Rack + Quench Barrel + Smithing Counter on East side
    const rack = createWallShelf(2.2, ['#626b75', '#875736', '#c47b43', '#494e54']);
    rack.position.set(3.2, floorY, -hd + 0.48);
    group.add(rack);

    const counter = createCounter(2.6, 1.05, 0.88);
    counter.position.set(3.1, floorY, 0.5);
    group.add(counter);
    localColliders.push({ lx: 3.1, lz: 0.5, hx: 1.35, hz: 0.48 });

    addInteriorLantern(0, floorY + wallH - 0.55, 0, 6.0);

    const sign = createShopSignpost('#c85a32', 'blacksmith');
    sign.position.set(-3.6, 0, hd + 1.5);
    group.add(sign);

    enableShadows(group);
    featureLocals.furnace = new THREE.Vector3(furnX, floorY + 1.2, furnZ + 1.2);
    featureLocals.anvil = new THREE.Vector3(anvX, floorY + 1.0, anvZ);
    featureLocals.tool_rack = new THREE.Vector3(3.2, floorY + 1.2, -hd + 0.8);

    return {
      group,
      footprintHalfSize: { hx: hw + 0.35, hz: hd + 0.35 },
      localColliders,
      doors,
      chimneyTopLocal: new THREE.Vector3(furnX, floorY + wallH + 4.1, furnZ),
      flameMeshes,
      frontDoorLocal: new THREE.Vector3(0.4, floorY + 1.1, hd + 1.4),
      featureLocals,
      cameraOccluders,
      placeableSurfaces,
    };
  }

  if (type === 'camp') {
    // Lumberjack's Camp: generous walk-in timber log lodge open at the front with benches & stacked logs
    const w = 8.4;
    const d = 6.8;
    const wallH = ceilH;
    const hw = w * 0.5;
    const hd = d * 0.5;

    addFloorAndPlinth(w, d, pbr.timberFloor);

    // Back wall + left/right walls with open timber front & side windows
    addSegmentedWall(group, cameraOccluders, localColliders, 'x', -hd, w, wallH, floorY, wallThick, pbr.timberWeathered, [
      { center: 0, width: 1.8, bottom: 1.2, top: 2.6, isWindow: true },
    ]);
    addSegmentedWall(group, cameraOccluders, localColliders, 'z', -hw, d, wallH, floorY, wallThick, pbr.timberWeathered, [
      { center: 0, width: 1.6, bottom: 1.2, top: 2.6, isWindow: true },
    ]);
    addSegmentedWall(group, cameraOccluders, localColliders, 'z', hw, d, wallH, floorY, wallThick, pbr.timberWeathered, [
      { center: 0, width: 1.6, bottom: 1.2, top: 2.6, isWindow: true },
    ]);

    // Front open-lodge header + doorway framing
    addSegmentedWall(group, cameraOccluders, localColliders, 'x', hd, w, wallH, floorY, wallThick, pbr.timberWeathered, [
      { center: 0, width: doorW + 1.4, bottom: 0, top: doorH + 0.3, isWindow: false },
    ]);

    addTimberFrameAndRafters(group, w, d, wallH, floorY);
    const roof = createGableRoof(w + 0.4, d + 0.4, 2.5, pbr.thatchRoof, pbr.timberWeathered);
    roof.position.y = floorY + wallH;
    group.add(roof);
    cameraOccluders.push(roof);

    // Interior woodworking bench + shelves + stacked logs
    const bench = createCounter(2.8, 0.96, 0.95);
    bench.position.set(-2.2, floorY, -1.5);
    group.add(bench);
    localColliders.push({ lx: -2.2, lz: -1.5, hx: 1.45, hz: 0.52 });

    const logGeo = new THREE.CylinderGeometry(0.24, 0.24, 2.2, 8);
    logGeo.rotateZ(Math.PI / 2);
    for (const [lx, ly, lz] of [
      [2.2, 0.24, -1.8],
      [2.2, 0.24, -1.25],
      [2.2, 0.64, -1.52],
    ]) {
      const log = new THREE.Mesh(logGeo, pbr.treeBark);
      log.position.set(lx, floorY + ly, lz);
      group.add(log);
    }
    localColliders.push({ lx: 2.2, lz: -1.5, hx: 1.2, hz: 0.65 });

    // Chopping stump + axe out front
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, 0.68, 8), pbr.treeBark);
    stump.position.set(2.4, 0.34, hd + 1.4);
    group.add(stump);
    const axeHandle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.08), pbr.timberWeathered);
    axeHandle.position.set(2.48, 0.92, hd + 1.4);
    axeHandle.rotation.z = -0.35;
    group.add(axeHandle);
    const axeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.06), pbr.hammeredIron);
    axeBlade.position.set(2.36, 0.74, hd + 1.4);
    group.add(axeBlade);

    addInteriorLantern(0, floorY + wallH - 0.55, 0, 5.2);

    const sign = createShopSignpost('#6b8e3f', 'camp');
    sign.position.set(-3.2, 0, hd + 1.4);
    group.add(sign);

    enableShadows(group);
    return {
      group,
      footprintHalfSize: { hx: hw + 0.35, hz: hd + 0.35 },
      localColliders,
      doors,
      flameMeshes,
      frontDoorLocal: new THREE.Vector3(0, floorY + 1.1, hd + 1.5),
      featureLocals,
      cameraOccluders,
      placeableSurfaces,
    };
  }

  // Hollow walk-in shops for Apothecary, Tailor, Leatherworker & Butcher, and Fisherman's Hut
  const specs: Record<
    'apothecary' | 'tailor' | 'leatherworker' | 'hut',
    {
      w: number;
      d: number;
      roofMat: THREE.Material;
      wallMat: THREE.Material;
      accent: string;
      doorName: string;
    }
  > = {
    apothecary: {
      w: 9.0,
      d: 7.6,
      roofMat: pbr.thatchRoof,
      wallMat: pbr.limePlaster,
      accent: '#53a66f',
      doorName: 'Apothecary Door',
    },
    tailor: {
      w: 9.2,
      d: 7.6,
      roofMat: pbr.warmTileRoof,
      wallMat: pbr.limePlaster,
      accent: '#b84b6a',
      doorName: 'Tailor Door',
    },
    leatherworker: {
      w: 9.6,
      d: 7.8,
      roofMat: pbr.thatchRoof,
      wallMat: pbr.limePlaster,
      accent: '#a86936',
      doorName: 'Workshop Door',
    },
    hut: {
      w: 8.2,
      d: 6.8,
      roofMat: pbr.thatchRoof,
      wallMat: pbr.timberWeathered,
      accent: '#4c8fb5',
      doorName: 'Hut Door',
    },
  };

  const cfg = specs[type];
  const { w, d } = cfg;
  const wallH = ceilH;
  const hw = w * 0.5;
  const hd = d * 0.5;

  addFloorAndPlinth(w, d, pbr.timberFloor);

  addSegmentedWall(group, cameraOccluders, localColliders, 'x', hd, w, wallH, floorY, wallThick, cfg.wallMat, [
    { center: -hw + 1.75, width: 1.45, bottom: 1.15, top: 2.55, isWindow: true },
    { center: 0, width: doorW, bottom: 0, top: doorH, isWindow: false },
    { center: hw - 1.75, width: 1.45, bottom: 1.15, top: 2.55, isWindow: true },
  ]);
  addSegmentedWall(group, cameraOccluders, localColliders, 'x', -hd, w, wallH, floorY, wallThick, cfg.wallMat, [
    { center: 0, width: 1.7, bottom: 1.2, top: 2.6, isWindow: true },
  ]);
  addSegmentedWall(group, cameraOccluders, localColliders, 'z', -hw, d, wallH, floorY, wallThick, cfg.wallMat, [
    { center: 0, width: 1.6, bottom: 1.2, top: 2.6, isWindow: true },
  ]);
  addSegmentedWall(group, cameraOccluders, localColliders, 'z', hw, d, wallH, floorY, wallThick, cfg.wallMat, [
    { center: 0, width: 1.6, bottom: 1.2, top: 2.6, isWindow: true },
  ]);

  addTimberFrameAndRafters(group, w, d, wallH, floorY);

  const roof = createGableRoof(w + 0.3, d + 0.3, 2.75, cfg.roofMat, cfg.wallMat);
  roof.position.y = floorY + wallH;
  group.add(roof);
  cameraOccluders.push(roof);

  // Subtle stone chimney on back-right roof corner
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.92, 3.6, 0.92), pbr.roughStoneDark);
  chimney.position.set(w * 0.28, floorY + wallH + 1.2, -d * 0.2);
  group.add(chimney);

  // Swinging Hinged Door
  const door = createHingedDoor(doorW, doorH, floorY, hd, 'front_door', cfg.doorName);
  group.add(door.pivot);
  doors.push(door);

  // Shop-specific walk-in interiors
  if (type === 'apothecary') {
    const counter = createCounter(3.2, 1.02, 0.85);
    counter.position.set(0, floorY, -1.6);
    group.add(counter);
    localColliders.push({ lx: 0, lz: -1.6, hx: 1.65, hz: 0.46 });

    const shelf = createWallShelf(2.5, ['#57d47b', '#69a8f0', '#e3645b', '#e6c24c']);
    shelf.position.set(-2.5, floorY, -hd + 0.48);
    group.add(shelf);

    // Bubbling emerald cauldron inside
    const cauldron = new THREE.Mesh(new THREE.SphereGeometry(0.48, 9, 7), pbr.hammeredIron);
    cauldron.position.set(2.5, floorY + 0.45, -1.4);
    group.add(cauldron);
    const brew = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.36, 0.08, 8),
      flatMat('#5cd685', { emissive: '#2da356', emissiveIntensity: 0.55 }),
    );
    brew.position.set(2.5, floorY + 0.78, -1.4);
    group.add(brew);
    localColliders.push({ lx: 2.5, lz: -1.4, hx: 0.52, hz: 0.52 });

    const rug = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.04, 2.2), pbr.makeFabricMat('#4b7357'));
    rug.position.set(0, floorY + 0.02, 0.9);
    group.add(rug);
  } else if (type === 'tailor') {
    const awning = new THREE.Mesh(new THREE.BoxGeometry(doorW + 1.8, 0.14, 1.4), pbr.makeFabricMat('#b84b6a'));
    awning.position.set(0, floorY + doorH + 0.45, hd + 0.72);
    awning.rotation.x = 0.28;
    group.add(awning);

    const counter = createCounter(3.2, 1.0, 0.88);
    counter.position.set(-1.6, floorY, -1.5);
    group.add(counter);
    localColliders.push({ lx: -1.6, lz: -1.5, hx: 1.65, hz: 0.48 });

    // Wooden weaving loom inside
    const loom = new THREE.Group();
    loom.position.set(2.6, floorY, -1.6);
    for (const sx of [-0.75, 0.75]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.1, 0.14), pbr.timberDark);
      post.position.set(sx, 1.05, 0);
      loom.add(post);
    }
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.4, 0.06), pbr.makeFabricMat('#4c7fb8'));
    cloth.position.set(0, 1.05, 0);
    loom.add(cloth);
    group.add(loom);
    localColliders.push({ lx: 2.6, lz: -1.6, hx: 0.85, hz: 0.35 });

    const shelf = createWallShelf(2.5, ['#c95555', '#4c7fb8', '#e0b84c', '#8a5796']);
    shelf.position.set(2.4, floorY, -hd + 0.48);
    group.add(shelf);
  } else if (type === 'leatherworker') {
    const counter = createCounter(3.2, 1.02, 0.88);
    counter.position.set(-1.8, floorY, -1.6);
    group.add(counter);
    localColliders.push({ lx: -1.8, lz: -1.6, hx: 1.65, hz: 0.48 });

    // Butcher chopping block inside
    const block = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.58, 0.88, 8), pbr.timberWeathered);
    block.position.set(2.6, floorY + 0.44, -1.2);
    group.add(block);
    localColliders.push({ lx: 2.6, lz: -1.2, hx: 0.6, hz: 0.6 });

    // Tanning hide frame outside
    const rackLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.85, 0.14), pbr.timberDark);
    rackLeft.position.set(2.6, 0.92, hd + 1.3);
    const rackRight = rackLeft.clone();
    rackRight.position.x = 3.9;
    const rackBar = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.14, 0.14), pbr.timberDark);
    rackBar.position.set(3.25, 1.8, hd + 1.3);
    const hide = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.2, 0.08), pbr.makeFabricMat('#b07543'));
    hide.position.set(3.25, 1.1, hd + 1.3);
    group.add(rackLeft, rackRight, rackBar, hide);
  } else if (type === 'hut') {
    const counter = createCounter(2.8, 0.98, 0.85);
    counter.position.set(-1.5, floorY, -1.4);
    group.add(counter);
    localColliders.push({ lx: -1.5, lz: -1.4, hx: 1.45, hz: 0.46 });

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.36, 0.88, 8), pbr.timberWeathered);
    barrel.position.set(2.3, floorY + 0.44, -1.5);
    group.add(barrel);
    localColliders.push({ lx: 2.3, lz: -1.5, hx: 0.45, hz: 0.45 });

    // Fish drying rack outside
    const fishRack = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.1), pbr.timberDark);
    fishRack.position.set(-2.3, 1.6, hd + 1.1);
    group.add(fishRack);
    for (let i = 0; i < 3; i++) {
      const fish = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), flatMat('#9eb8c7', { metalness: 0.2 }));
      fish.scale.set(0.6, 1.5, 0.4);
      fish.position.set(-2.7 + i * 0.4, 1.3, hd + 1.1);
      group.add(fish);
    }
  }

  addInteriorLantern(0, floorY + wallH - 0.55, 0, 5.2);

  const sign = createShopSignpost(cfg.accent, type);
  sign.position.set(-hw - 0.5, 0, hd + 1.35);
  group.add(sign);

  enableShadows(group);
  return {
    group,
    footprintHalfSize: { hx: hw + 0.35, hz: hd + 0.35 },
    localColliders,
    doors,
    chimneyTopLocal: new THREE.Vector3(w * 0.28, floorY + wallH + 3.0, -d * 0.2),
    flameMeshes,
    frontDoorLocal: new THREE.Vector3(0, floorY + 1.1, hd + 1.4),
    featureLocals,
    cameraOccluders,
    placeableSurfaces,
  };
}

/**
 * PBR-textured wooden dock extending from (dock.x, dock.z) into Idlewood Lake.
 */
export function createWoodenDock(dock: DockDef): THREE.Group {
  const pbr = getPbrMaterials();
  const group = new THREE.Group();
  group.position.set(dock.x, 0, dock.z);
  group.rotation.y = dock.rotationY;

  const ramp = new THREE.Mesh(new THREE.BoxGeometry(dock.width - 0.1, 0.16, 2.0), pbr.dockPlanks);
  ramp.position.set(0, DOCK_DECK_Y * 0.5, -0.2);
  ramp.rotation.x = -0.14;
  group.add(ramp);

  const plankCount = Math.floor(dock.length / 0.65);
  const plankStep = dock.length / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(dock.width, 0.14, plankStep - 0.08),
      i % 2 === 0 ? pbr.dockPlanks : pbr.timberWeathered,
    );
    plank.position.set(0, DOCK_DECK_Y - 0.07, 0.6 + i * plankStep);
    group.add(plank);
  }

  for (const sx of [-dock.width * 0.44, dock.width * 0.44]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, dock.length + 0.4), pbr.timberDark);
    beam.position.set(sx, DOCK_DECK_Y - 0.22, dock.length * 0.5 + 0.2);
    group.add(beam);
  }

  for (let z = 1.0; z <= dock.length + 0.2; z += 3.5) {
    for (const sx of [-dock.width * 0.46, dock.width * 0.46]) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 3.2, 7), pbr.treeBark);
      piling.position.set(sx, DOCK_DECK_Y - 0.95, z);
      group.add(piling);
    }
  }

  const lanternPost = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.55, 0.18), pbr.timberDark);
  lanternPost.position.set(-dock.width * 0.45, DOCK_DECK_Y + 1.28, dock.length - 0.4);
  group.add(lanternPost);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.08), pbr.darkRustedIron);
  arm.position.set(-dock.width * 0.45 + 0.22, DOCK_DECK_Y + 2.45, dock.length - 0.4);
  group.add(arm);

  const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.34, 8), pbr.darkRustedIron);
  cage.position.set(-dock.width * 0.45 + 0.42, DOCK_DECK_Y + 2.22, dock.length - 0.4);
  group.add(cage);

  const waxCandle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.18, 8), pbr.beeswax);
  waxCandle.position.set(-dock.width * 0.45 + 0.42, DOCK_DECK_Y + 2.18, dock.length - 0.4);
  group.add(waxCandle);

  const lanternGlow = new THREE.Mesh(
    new THREE.ConeGeometry(0.06, 0.14, 6),
    flatMat('#ffcf75', { emissive: '#ffaa38', emissiveIntensity: 0.9 }),
  );
  lanternGlow.position.set(-dock.width * 0.45 + 0.42, DOCK_DECK_Y + 2.32, dock.length - 0.4);
  group.add(lanternGlow);

  enableShadows(group);
  return group;
}

/**
 * PBR bark & textured foliage trees (regular pine/meadow or broad oak).
 */
export function createTree(kind: 'regular' | 'oak', rng: () => number): THREE.Group {
  const pbr = getPbrMaterials();
  const group = new THREE.Group();
  const scale = 0.88 + rng() * 0.34;

  if (kind === 'oak') {
    const trunkH = 2.7 * scale;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32 * scale, 0.54 * scale, trunkH, 7),
      pbr.treeBark,
    );
    trunk.position.y = trunkH * 0.5;
    group.add(trunk);

    const canopyColors = ['#3d7434', '#4a853c', '#599443'];
    const puffs = [
      [0, trunkH + 1.2 * scale, 0, 1.95 * scale],
      [-1.05 * scale, trunkH + 0.7 * scale, 0.55 * scale, 1.35 * scale],
      [1.1 * scale, trunkH + 0.8 * scale, -0.45 * scale, 1.4 * scale],
      [0.25 * scale, trunkH + 0.75 * scale, 1.05 * scale, 1.25 * scale],
    ];
    puffs.forEach(([px, py, pz, r], idx) => {
      const leaf = new THREE.Mesh(
        new THREE.IcosahedronGeometry(r, 1),
        pbr.makeFoliageMat(canopyColors[idx % canopyColors.length]),
      );
      leaf.position.set(px, py, pz);
      leaf.rotation.set(rng() * 2, rng() * 2, 0);
      group.add(leaf);
    });
  } else {
    const trunkH = 2.1 * scale;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18 * scale, 0.3 * scale, trunkH, 7),
      pbr.treeBark,
    );
    trunk.position.y = trunkH * 0.5;
    group.add(trunk);

    const shades = ['#457d39', '#538f41', '#63a049'];
    for (let i = 0; i < 3; i++) {
      const r = (1.65 - i * 0.36) * scale;
      const h = (1.9 - i * 0.2) * scale;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), pbr.makeFoliageMat(shades[i]));
      cone.position.y = trunkH + i * 1.05 * scale + 0.55 * scale;
      cone.rotation.y = rng() * Math.PI;
      group.add(cone);
    }
  }

  group.rotation.y = rng() * Math.PI * 2;
  enableShadows(group);
  return group;
}

/**
 * Mossy granite boulder or quarry outcrop crag.
 */
export function createRock(scale: number, rng: () => number): THREE.Mesh {
  const pbr = getPbrMaterials();
  const geo = new THREE.DodecahedronGeometry(scale, 1);
  const mesh = new THREE.Mesh(geo, pbr.mossyGranite);
  mesh.scale.set(0.85 + rng() * 0.55, 0.6 + rng() * 0.55, 0.85 + rng() * 0.55);
  mesh.rotation.set(rng() * 0.8, rng() * Math.PI * 2, rng() * 0.8);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Mossy granite ore vein node with metallic copper, tin, or iron veins.
 */
export function createOreNode(oreType: string, rng: () => number): THREE.Group {
  const pbr = getPbrMaterials();
  const group = new THREE.Group();
  const baseRock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 1), pbr.mossyGranite);
  baseRock.scale.set(1.15, 0.78, 1.05);
  baseRock.position.y = 0.45;
  baseRock.rotation.y = rng() * Math.PI * 2;
  group.add(baseRock);

  const veinPalette: Record<string, { color: string; metal: number }> = {
    ore_copper: { color: '#d4733b', metal: 0.65 },
    ore_tin: { color: '#c4d2db', metal: 0.72 },
    ore_iron: { color: '#586475', metal: 0.78 },
  };
  const vein = veinPalette[oreType] ?? { color: '#b58e52', metal: 0.5 };
  const veinMat = flatMat(vein.color, { metalness: vein.metal, roughness: 0.32 });

  for (let i = 0; i < 5; i++) {
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.26 + rng() * 0.14, 0), veinMat);
    const a = (i / 5) * Math.PI * 2 + rng() * 0.4;
    crystal.position.set(Math.cos(a) * 0.65, 0.58 + rng() * 0.35, Math.sin(a) * 0.65);
    crystal.rotation.set(rng() * 2, rng() * 2, rng() * 2);
    group.add(crystal);
  }

  enableShadows(group);
  return group;
}

/**
 * Furrowed PBR soil bed for flax or vegetable crop plots.
 */
export function createCropPlot(kind: 'flax' | 'veg', rng: () => number): THREE.Group {
  const pbr = getPbrMaterials();
  const group = new THREE.Group();
  const bed = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 1.8), pbr.tilledSoil);
  bed.position.y = 0.11;
  group.add(bed);

  const frameX = new THREE.BoxGeometry(2.74, 0.26, 0.12);
  for (const sz of [-0.92, 0.92]) {
    const rail = new THREE.Mesh(frameX, pbr.timberWeathered);
    rail.position.set(0, 0.14, sz);
    group.add(rail);
  }

  if (kind === 'flax') {
    const stemMat = pbr.makeFoliageMat('#689e47');
    const flowerMat = flatMat('#74a8e8', { roughness: 0.65 });
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 4; c++) {
        const px = -0.9 + c * 0.6 + (rng() - 0.5) * 0.12;
        const pz = -0.4 + r * 0.8 + (rng() - 0.5) * 0.12;
        const stem = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.85, 5), stemMat);
        stem.position.set(px, 0.55, pz);
        group.add(stem);
        const blossom = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), flowerMat);
        blossom.position.set(px, 0.96, pz);
        group.add(blossom);
      }
    }
  } else {
    const cabbageMat = pbr.makeFoliageMat('#5fa352');
    const pumpkinMat = flatMat('#de7d2c', { roughness: 0.72 });
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        const px = -0.82 + c * 0.82;
        const pz = -0.4 + r * 0.8;
        const isPumpkin = (r + c) % 2 === 0;
        const veg = new THREE.Mesh(
          new THREE.DodecahedronGeometry(isPumpkin ? 0.26 : 0.22, 0),
          isPumpkin ? pumpkinMat : cabbageMat,
        );
        veg.scale.set(1.1, 0.82, 1.1);
        veg.position.set(px, 0.34, pz);
        group.add(veg);
      }
    }
  }

  enableShadows(group);
  return group;
}

export interface SheepPenResult {
  group: THREE.Group;
  gateDoor: HingedDoorSpec;
  sheep: Array<{ mesh: THREE.Group; homeX: number; homeZ: number; phase: number }>;
}

/**
 * Weathered split-rail fenced sheep pen with a swinging wooden gate and grazing sheep.
 */
export function createSheepPen(sheepCount: number, rng: () => number): SheepPenResult {
  const pbr = getPbrMaterials();
  const group = new THREE.Group();
  const penW = 8.4;
  const penD = 7.4;
  const hw = penW * 0.5;
  const hd = penD * 0.5;

  const postGeo = new THREE.BoxGeometry(0.2, 1.25, 0.2);

  for (let x = -hw; x <= hw + 0.01; x += 2.1) {
    for (const z of [-hd, hd]) {
      if (z === hd && Math.abs(x) < 1.1) continue;
      const post = new THREE.Mesh(postGeo, pbr.timberDark);
      post.position.set(x, 0.62, z);
      group.add(post);
    }
  }
  for (let z = -hd + 1.85; z < hd - 0.1; z += 1.85) {
    for (const x of [-hw, hw]) {
      const post = new THREE.Mesh(postGeo, pbr.timberDark);
      post.position.set(x, 0.62, z);
      group.add(post);
    }
  }

  for (const ry of [0.44, 0.92]) {
    const backRail = new THREE.Mesh(new THREE.BoxGeometry(penW, 0.12, 0.1), pbr.timberWeathered);
    backRail.position.set(0, ry, -hd);
    group.add(backRail);

    for (const sx of [-1, 1]) {
      const frontRail = new THREE.Mesh(new THREE.BoxGeometry(penW * 0.36, 0.12, 0.1), pbr.timberWeathered);
      frontRail.position.set(sx * (hw - penW * 0.18), ry, hd);
      group.add(frontRail);
    }

    for (const sx of [-hw, hw]) {
      const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, penD), pbr.timberWeathered);
      sideRail.position.set(sx, ry, 0);
      group.add(sideRail);
    }
  }

  // Swinging Wooden Pen Gate at front opening (+Z)
  const gateW = 2.25;
  const gatePivot = new THREE.Group();
  gatePivot.position.set(-gateW * 0.5, 0, hd);
  for (const gy of [0.44, 0.92]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(gateW, 0.12, 0.08), pbr.timberWeathered);
    bar.position.set(gateW * 0.5, gy, 0);
    gatePivot.add(bar);
  }
  const diag = new THREE.Mesh(new THREE.BoxGeometry(gateW * 0.95, 0.1, 0.08), pbr.timberDark);
  diag.position.set(gateW * 0.5, 0.68, 0);
  diag.rotation.z = 0.24;
  gatePivot.add(diag);
  for (const gx of [0.1, gateW - 0.1]) {
    const stile = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.05, 0.1), pbr.timberDark);
    stile.position.set(gx, 0.62, 0);
    gatePivot.add(stile);
  }
  group.add(gatePivot);

  const gateDoor: HingedDoorSpec = {
    idSuffix: 'pen_gate',
    labelOpen: 'Open Sheep Pen Gate',
    labelClose: 'Close Sheep Pen Gate',
    pivot: gatePivot,
    openAngle: -1.55,
    isOpen: false,
    currentAngle: 0,
    interactLocal: new THREE.Vector3(0, 1.0, hd + 0.2),
    colliderLocal: { lx: 0, lz: hd, hx: gateW * 0.5, hz: 0.2 },
  };

  // Hay bale & trough
  const hay = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.78, 0.9), pbr.thatchRoof);
  hay.position.set(-hw + 1.3, 0.39, -hd + 1.1);
  group.add(hay);

  const trough = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.44, 0.55), pbr.timberDark);
  trough.position.set(hw - 1.4, 0.22, -hd + 0.9);
  group.add(trough);

  const woolMat = pbr.makeFabricMat('#f2ede0');
  const faceMat = flatMat('#3c3834');
  const sheep: Array<{ mesh: THREE.Group; homeX: number; homeZ: number; phase: number }> = [];

  for (let i = 0; i < sheepCount; i++) {
    const s = new THREE.Group();
    const body = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), woolMat);
    body.scale.set(1.0, 0.85, 1.3);
    body.position.y = 0.68;
    s.add(body);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.4), faceMat);
    head.position.set(0, 0.82, 0.66);
    s.add(head);

    for (const lx of [-0.22, 0.22]) {
      for (const lz of [-0.32, 0.32]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.42, 0.11), faceMat);
        leg.position.set(lx, 0.21, lz);
        s.add(leg);
      }
    }

    const hx = (rng() - 0.5) * (penW - 2.6);
    const hz = (rng() - 0.5) * (penD - 2.6);
    s.position.set(hx, 0, hz);
    s.rotation.y = rng() * Math.PI * 2;
    group.add(s);
    sheep.push({ mesh: s, homeX: hx, homeZ: hz, phase: rng() * Math.PI * 2 });
  }

  enableShadows(group);
  return { group, gateDoor, sheep };
}

/**
 * Campfire stone ring with animated flame & warm point light.
 */
export function createCampfireRing(): { group: THREE.Group; flame: THREE.Mesh; light: THREE.PointLight } {
  const pbr = getPbrMaterials();
  const group = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), pbr.mossyGranite);
    stone.position.set(Math.cos(a) * 0.78, 0.14, Math.sin(a) * 0.78);
    group.add(stone);
  }
  for (let i = 0; i < 3; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 1.0, 6), pbr.treeBark);
    log.rotation.z = Math.PI / 2;
    log.rotation.y = (i / 3) * Math.PI;
    log.position.y = 0.12;
    group.add(log);
  }
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.32, 0.85, 5),
    flatMat('#ff8a24', { emissive: '#ff5500', emissiveIntensity: 1.0 }),
  );
  flame.position.y = 0.5;
  group.add(flame);

  const light = new THREE.PointLight('#ff9d42', 4.5, 11, 1.8);
  light.position.set(0, 1.1, 0);
  group.add(light);

  enableShadows(group, true, true);
  return { group, flame, light };
}

export function createFishingSpot(kind: 'net' | 'rod'): { group: THREE.Group; ring: THREE.Mesh; marker: THREE.Mesh } {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.82, 14),
    new THREE.MeshBasicMaterial({
      color: '#dcf5ff',
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  group.add(ring);

  const marker =
    kind === 'rod'
      ? new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 5), flatMat('#d94638'))
      : new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.06, 5, 8), flatMat('#c9a66b'));
  if (kind === 'net') {
    marker.rotation.x = Math.PI / 2;
  }
  marker.position.y = 0.08;
  group.add(marker);

  return { group, ring, marker };
}

export function createNpcMesh(role: string): THREE.Group {
  const pbr = getPbrMaterials();
  const group = new THREE.Group();
  const palette: Record<string, { tunic: string; trim: string; hat: string }> = {
    Innkeeper: { tunic: '#7a3538', trim: '#c9c0a8', hat: '#5a3318' },
    Blacksmith: { tunic: '#4a3f38', trim: '#7e4c28', hat: '#3c342e' },
    Apothecary: { tunic: '#3e6b4f', trim: '#9e937c', hat: '#2f523d' },
    Tailor: { tunic: '#445c82', trim: '#c9c0a8', hat: '#783c52' },
    'Leatherworker & Butcher': { tunic: '#7e4c28', trim: '#9e937c', hat: '#5a3318' },
    Fisherman: { tunic: '#49677a', trim: '#c9c0a8', hat: '#7e4c28' },
    Lumberjack: { tunic: '#6b3a34', trim: '#4b6645', hat: '#5a3318' },
  };
  const colors = palette[role] ?? { tunic: '#5d6b7d', trim: '#c9c0a8', hat: '#5a3318' };

  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.68, 0.3), pbr.makeFabricMat('#3d332a'));
  legs.position.y = 0.34;
  group.add(legs);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.74, 0.38), pbr.makeFabricMat(colors.tunic));
  torso.position.y = 1.04;
  group.add(torso);

  const apron = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.58, 0.42), pbr.makeFabricMat(colors.trim));
  apron.position.y = 0.88;
  group.add(apron);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.63, 0.12, 0.43), pbr.timberDark);
  belt.position.y = 0.78;
  group.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.05), pbr.coolForgedIron);
  buckle.position.set(0, 0.78, 0.22);
  group.add(buckle);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), flatMat('#e8be96', { roughness: 0.85, metalness: 0 }));
  head.position.y = 1.63;
  group.add(head);

  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.38, 8), pbr.makeFabricMat(colors.hat));
  hat.position.y = 1.96;
  group.add(hat);

  for (const sx of [-0.4, 0.4]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, 0.2), pbr.makeFabricMat(colors.tunic));
    arm.position.set(sx, 1.02, 0);
    group.add(arm);
  }

  // Signature Warm Oak + Cool Forged Iron tool for craftsman NPCs
  if (role === 'Blacksmith' || role === 'Lumberjack') {
    const tool = new THREE.Group();
    tool.position.set(0.44, 0.86, 0.16);
    tool.rotation.x = 0.55;
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.68, 8), pbr.timberWeathered);
    tool.add(handle);
    const headMesh =
      role === 'Blacksmith'
        ? new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.24), pbr.coolForgedIron)
        : new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.22), pbr.coolForgedIron);
    headMesh.position.y = 0.3;
    tool.add(headMesh);
    group.add(tool);
  }

  enableShadows(group);
  return group;
}

export function createCreatureMesh(type: string): THREE.Group {
  const pbr = getPbrMaterials();
  const group = new THREE.Group();

  if (type === 'chicken') {
    const body = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), pbr.makeFabricMat('#f4efe4'));
    body.scale.set(0.9, 0.85, 1.25);
    body.position.y = 0.34;
    group.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.18), pbr.makeFabricMat('#f4efe4'));
    head.position.set(0, 0.54, 0.24);
    group.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 4), flatMat('#e6a22e'));
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.52, 0.37);
    group.add(beak);
    const comb = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.12), flatMat('#cc352d'));
    comb.position.set(0, 0.66, 0.24);
    group.add(comb);
  } else if (type === 'boar') {
    const body = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48, 0), pbr.makeTintedWoodMat('#694b38'));
    body.scale.set(0.95, 0.88, 1.45);
    body.position.y = 0.54;
    group.add(body);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.3), flatMat('#523a2c'));
    snout.position.set(0, 0.52, 0.68);
    group.add(snout);
    for (const sx of [-0.14, 0.14]) {
      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.18, 4), flatMat('#ebe4d1'));
      tusk.rotation.x = 0.4;
      tusk.position.set(sx, 0.54, 0.82);
      group.add(tusk);
    }
    for (const lx of [-0.22, 0.22]) {
      for (const lz of [-0.36, 0.32]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.36, 0.12), flatMat('#422f24'));
        leg.position.set(lx, 0.18, lz);
        group.add(leg);
      }
    }
  } else {
    const skinMat = flatMat('#638c47');
    const tunicMat = pbr.makeFabricMat('#6e4c34');
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.48, 0.22), flatMat('#453528'));
    legs.position.y = 0.24;
    group.add(legs);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 0.26), tunicMat);
    torso.position.y = 0.72;
    group.add(torso);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.32, 0.32), skinMat);
    head.position.y = 1.18;
    group.add(head);
    for (const sx of [-0.26, 0.26]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.26, 4), skinMat);
      ear.rotation.z = sx > 0 ? -Math.PI * 0.45 : Math.PI * 0.45;
      ear.position.set(sx, 1.2, 0);
      group.add(ear);
    }
    const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.45, 5), pbr.timberDark);
    spear.position.set(0.34, 0.82, 0.15);
    spear.rotation.x = 0.25;
    group.add(spear);
  }

  enableShadows(group);
  return group;
}

export function createCrossroadsSignpost(): THREE.Group {
  const pbr = getPbrMaterials();
  const group = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 3.15, 0.26), pbr.timberDark);
  post.position.y = 1.575;
  group.add(post);

  // Dark rusted iron base collar & cap band with oversized 3D rivets
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.32), pbr.darkRustedIron);
  collar.position.y = 0.42;
  group.add(collar);
  const topCap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.18, 4), pbr.darkRustedIron);
  topCap.rotation.y = Math.PI / 4;
  topCap.position.y = 3.22;
  group.add(topCap);

  const rivetGeo = new THREE.OctahedronGeometry(0.036, 0);
  const boards = [
    { y: 2.75, rot: 0.12 },
    { y: 2.38, rot: Math.PI * 0.52 },
    { y: 2.02, rot: -Math.PI * 0.48 },
    { y: 1.68, rot: Math.PI + 0.1 },
  ];
  for (const b of boards) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.26, 0.1), pbr.timberWeathered);
    board.position.set(Math.cos(b.rot) * 0.46, b.y, Math.sin(b.rot) * 0.46);
    board.rotation.y = -b.rot;
    group.add(board);

    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.32), pbr.coolForgedIron);
    strap.position.y = b.y;
    group.add(strap);

    const bolt = new THREE.Mesh(rivetGeo, pbr.rivetIron);
    bolt.position.set(Math.cos(b.rot) * 0.18, b.y, Math.sin(b.rot) * 0.18);
    group.add(bolt);
  }

  const baseStone = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.58, 0.32, 8), pbr.roughStone);
  baseStone.position.y = 0.16;
  group.add(baseStone);

  enableShadows(group);
  return group;
}
