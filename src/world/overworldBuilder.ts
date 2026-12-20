import * as THREE from 'three';
import type { LandmarkDef, PlacedModularPieceDef, PlacedPropDef, WorldLayout } from './types.ts';
import { createSeededRng } from './layoutLoader.ts';
import {
  WATER_LEVEL,
  buildLakeWater,
  buildPathAccents,
  buildRoadRibbons,
  buildTerrainMesh,
  getLakeNormalizedDist,
  getTerrainHeight,
  refreshTerrainMesh,
  signedDistanceToPaths,
} from './terrain.ts';
import {
  createCampfireRing,
  createCreatureMesh,
  createCropPlot,
  createCrossroadsSignpost,
  createFishingSpot,
  createLandmarkBuilding,
  createNpcMesh,
  createOreNode,
  createRock,
  createSheepPen,
  createTree,
  createWoodenDock,
  flatMat,
  type HingedDoorSpec,
} from './assets.ts';
import { PREFAB_CATALOG, buildPrefabMesh } from './prefabs.ts';
import { DECOR_CATALOG, isDecorPrefab, loadDecorInstance } from './decorLoader.ts';
import { findModularAssetByPath } from './modularCatalog.ts';
import { loadModularPieceInstance, type ModularColliderLocal } from './modularLoader.ts';
import { attachGlbNpcVariant } from './npcLoader.ts';
import { GrassField } from './grassSystem.ts';
import type {
  BoxCollider,
  BuildingFootprint,
  CircleCollider,
  Collider,
  CombatEnemy,
  EditableObject,
  Interactable,
} from '../systems/types.ts';

export interface OverworldCallbacks {
  onLog: (msg: string, tone?: 'info' | 'action' | 'zone' | 'rest') => void;
  onRestInInn: () => void;
  onOpenInnChest: () => void;
  onTalkInnkeeper?: () => void;
  onGatherResource?: (kind: string) => void;
}

export interface OverworldBundle {
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
  roadRibbonGroup: THREE.Group;
  colliders: Collider[];
  interactables: Interactable[];
  editableObjects: EditableObject[];
  enemies: CombatEnemy[];
  cameraOccluders: THREE.Object3D[];
  placeableSurfaces: THREE.Object3D[];
  rebuildRoads: (includeTerrainBlend: boolean) => void;
  refreshGrass: () => void;
  setInnChestLidOpen: (open: boolean) => void;
  spawnPlacedProp: (propDef: PlacedPropDef) => EditableObject;
  spawnModularPiece: (pieceDef: PlacedModularPieceDef) => EditableObject;
  update: (dt: number, elapsed: number, playerPos: THREE.Vector3) => void;
  dispose: () => void;
}

interface ChimneySmoke {
  origin: THREE.Vector3;
  puffs: Array<{ mesh: THREE.Mesh; phase: number; speed: number; driftX: number; driftZ: number }>;
}

interface AnimatedCreature {
  mesh: THREE.Group;
  homeX: number;
  homeZ: number;
  radius: number;
  speed: number;
  phase: number;
}

interface ActiveDoorRecord {
  spec: HingedDoorSpec;
  collider: BoxCollider;
  interactable: Interactable;
}

function getDefaultLandmarkRotation(lm: LandmarkDef): number {
  switch (lm.id) {
    case 'idlewood_inn':
      return 0;
    case 'blacksmith_forge':
      return -0.22;
    case 'apothecary_cottage':
      return Math.PI - 0.16;
    case 'tailor_shop':
      return Math.PI + 0.16;
    case 'leatherworker_butcher':
      return 0;
    case 'fisherman_hut':
      return 0.78;
    case 'lumberjack_camp':
      return 0.46;
    default:
      return Math.atan2(-lm.x, -lm.z);
  }
}

function titleCase(id: string): string {
  return id
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function removeFromArray<T>(arr: T[], item: T): void {
  const idx = arr.indexOf(item);
  if (idx !== -1) arr.splice(idx, 1);
}

/**
 * Builds the entire seamless walk-in Idlewood 250m x 250m overworld strictly from worldLayout.json.
 */
export function buildOverworld(layout: WorldLayout, callbacks: OverworldCallbacks): OverworldBundle {
  const group = new THREE.Group();
  group.name = 'overworld_root';

  const colliders: Collider[] = [];
  const interactables: Interactable[] = [];
  const editableObjects: EditableObject[] = [];
  const enemies: CombatEnemy[] = [];
  const cameraOccluders: THREE.Object3D[] = [];
  const placeableSurfaces: THREE.Object3D[] = [];
  const buildingFootprints: BuildingFootprint[] = [];

  const flameMeshes: THREE.Mesh[] = [];
  const flickerLights: Array<{ light: THREE.PointLight; base: number; phase: number }> = [];
  const chimneySmokes: ChimneySmoke[] = [];
  const npcs: Array<{
    mesh: THREE.Group;
    baseY: number;
    phase: number;
    updateIdle?: (elapsed: number) => void;
  }> = [];
  const creatures: AnimatedCreature[] = [];
  const fishingSpots: Array<{ ring: THREE.Mesh; marker: THREE.Mesh; phase: number }> = [];
  const clouds: Array<{ mesh: THREE.Group; speed: number }> = [];
  const activeDoors: ActiveDoorRecord[] = [];
  const interiorUpdaters: Array<(dt: number) => void> = [];
  const placedCenters: Array<{ x: number; z: number; r: number }> = [];

  let setInnChestLidOpenFn: (open: boolean) => void = () => {};

  const bounceTargets = new Map<THREE.Object3D, number>();
  const triggerBounce = (mesh?: THREE.Object3D) => {
    if (mesh) bounceTargets.set(mesh, 1.0);
  };

  // 1. Terrain, smooth CatmullRom road ribbons, cobble accents, reflective lake water, and dock
  const terrainMesh = buildTerrainMesh(layout);
  group.add(terrainMesh);

  let roadRibbonGroup = buildRoadRibbons(layout);
  group.add(roadRibbonGroup);

  group.add(buildPathAccents(layout));

  const lakeWater = buildLakeWater(layout);
  group.add(lakeWater.mesh);

  const dockMesh = createWoodenDock(layout.terrain.lake.dock);
  group.add(dockMesh);
  editableObjects.push({
    id: 'idlewood_dock',
    label: 'Wooden Lake Dock',
    kind: 'dock',
    mesh: dockMesh,
    snapMode: 'dock',
    canDelete: false,
    onTransformSync: () => {
      dockMesh.position.y = 0;
      layout.terrain.lake.dock.x = dockMesh.position.x;
      layout.terrain.lake.dock.z = dockMesh.position.z;
      layout.terrain.lake.dock.rotationY = dockMesh.rotation.y;
      grassField.refresh(layout, buildingFootprints);
    },
  });

  placedCenters.push({ x: layout.meta.spawnPoint.x, z: layout.meta.spawnPoint.z, r: 4.5 });
  placedCenters.push({ x: layout.terrain.lake.dock.x, z: layout.terrain.lake.dock.z, r: 5.5 });

  // Crossroads 4-way signpost near the hub intersection
  const signX = 4.2;
  const signZ = 4.2;
  const signY = getTerrainHeight(signX, signZ, layout);
  const crossroadsSign = createCrossroadsSignpost();
  crossroadsSign.position.set(signX, signY, signZ);
  group.add(crossroadsSign);
  const signCollider: CircleCollider = { kind: 'circle', x: signX, z: signZ, radius: 0.45 };
  colliders.push(signCollider);
  placedCenters.push({ x: signX, z: signZ, r: 2.0 });
  const signInteractable: Interactable = {
    id: 'crossroads_signpost',
    label: 'Read Crossroads Signpost',
    scene: 'overworld',
    position: new THREE.Vector3(signX, signY + 1.8, signZ),
    radius: 3.0,
    category: 'landmark',
    targetMesh: crossroadsSign,
    onInteract: () => {
      triggerBounce(crossroadsSign);
      callbacks.onLog(
        'Signpost: North — Quarry | West — Western Grove | East & South-East — Idlewood Lake | South — Farmstead & Outskirts.',
        'info',
      );
    },
  };
  interactables.push(signInteractable);
  editableObjects.push({
    id: 'crossroads_signpost',
    label: 'Crossroads Signpost',
    kind: 'prop',
    mesh: crossroadsSign,
    snapMode: 'terrain',
    canDelete: false,
    onTransformSync: () => {
      signCollider.x = crossroadsSign.position.x;
      signCollider.z = crossroadsSign.position.z;
      signInteractable.position.set(
        crossroadsSign.position.x,
        crossroadsSign.position.y + 1.8,
        crossroadsSign.position.z,
      );
    },
  });

  // Helper to spawn subtle rising chimney smoke puffs
  const smokeMat = flatMat('#ece8df', { transparent: true, opacity: 0.52, roughness: 1 });
  const smokeGeo = new THREE.DodecahedronGeometry(0.28, 0);
  const addChimneySmoke = (worldPos: THREE.Vector3, rng: () => number): ChimneySmoke => {
    const puffs: ChimneySmoke['puffs'] = [];
    for (let i = 0; i < 4; i++) {
      const puff = new THREE.Mesh(smokeGeo, smokeMat);
      puff.position.copy(worldPos);
      group.add(puff);
      puffs.push({
        mesh: puff,
        phase: i * 0.25 + rng() * 0.1,
        speed: 0.24 + rng() * 0.08,
        driftX: 0.45 + rng() * 0.25,
        driftZ: -0.25 + rng() * 0.3,
      });
    }
    const smoke: ChimneySmoke = { origin: worldPos.clone(), puffs };
    chimneySmokes.push(smoke);
    return smoke;
  };

  // Helper to attach a hinged door/gate to its parent object's transform
  const registerHingedDoor = (
    ownerId: string,
    parentGroup: THREE.Object3D,
    doorSpec: HingedDoorSpec,
  ): {
    collider: BoxCollider;
    interactable: Interactable;
    record: ActiveDoorRecord;
    sync: () => void;
  } => {
    const doorCol: BoxCollider = {
      kind: 'obb',
      x: 0,
      z: 0,
      hx: doorSpec.colliderLocal.hx,
      hz: doorSpec.colliderLocal.hz,
      rotationY: parentGroup.rotation.y,
      enabled: !doorSpec.isOpen,
    };
    colliders.push(doorCol);

    const doorInteract: Interactable = {
      id: `${ownerId}_${doorSpec.idSuffix}`,
      label: doorSpec.isOpen ? doorSpec.labelClose : doorSpec.labelOpen,
      scene: 'overworld',
      position: new THREE.Vector3(),
      radius: 2.9,
      category: 'door',
      onInteract: () => {
        doorSpec.isOpen = !doorSpec.isOpen;
        doorInteract.label = doorSpec.isOpen ? doorSpec.labelClose : doorSpec.labelOpen;
        doorCol.enabled = !doorSpec.isOpen;
      },
    };
    interactables.push(doorInteract);

    const sync = () => {
      const rot = parentGroup.rotation.y;
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      const cl = doorSpec.colliderLocal;
      doorCol.x = parentGroup.position.x + cl.lx * c + cl.lz * s;
      doorCol.z = parentGroup.position.z - cl.lx * s + cl.lz * c;
      doorCol.rotationY = rot;

      const il = doorSpec.interactLocal;
      doorInteract.position.set(
        parentGroup.position.x + il.x * c + il.z * s,
        parentGroup.position.y + il.y,
        parentGroup.position.z - il.x * s + il.z * c,
      );
    };
    sync();

    const record: ActiveDoorRecord = { spec: doorSpec, collider: doorCol, interactable: doorInteract };
    activeDoors.push(record);
    return { collider: doorCol, interactable: doorInteract, record, sync };
  };

  // Helper to test clear placement for count-based zone resources
  const isClearSpot = (x: number, z: number, radius: number, allowPaths = false): boolean => {
    const b = layout.meta.bounds;
    if (x < b.minX + 10 || x > b.maxX - 10 || z < b.minZ + 10 || z > b.maxZ - 10) return false;
    if (!allowPaths && signedDistanceToPaths(x, z, layout.terrain.paths) < radius + 1.2) return false;
    if (getLakeNormalizedDist(x, z, layout) < 1.14) return false;
    for (const p of placedCenters) {
      if (Math.hypot(x - p.x, z - p.z) < radius + p.r) return false;
    }
    return true;
  };

  // 2. Build all 7 Seamless Walk-In Landmark Buildings
  const rngGlobal = createSeededRng('idlewood_overworld_v1');

  for (const zone of layout.zones) {
    if (!zone.landmarks) continue;
    for (const lm of zone.landmarks) {
      const rotY = lm.rotationY ?? getDefaultLandmarkRotation(lm);
      const groundY = getTerrainHeight(lm.x, lm.z, layout);
      const built = createLandmarkBuilding(lm.type);
      built.group.position.set(lm.x, groundY, lm.z);
      built.group.rotation.y = rotY;
      group.add(built.group);

      cameraOccluders.push(...built.cameraOccluders);
      placeableSurfaces.push(...built.placeableSurfaces);
      if (built.updateInterior) {
        interiorUpdaters.push(built.updateInterior);
      }

      const footprint: BuildingFootprint = {
        id: lm.id,
        x: lm.x,
        z: lm.z,
        hx: built.footprintHalfSize.hx,
        hz: built.footprintHalfSize.hz,
        rotationY: rotY,
      };
      buildingFootprints.push(footprint);

      const buildingRadius = Math.hypot(built.footprintHalfSize.hx, built.footprintHalfSize.hz) + 1.5;
      placedCenters.push({ x: lm.x, z: lm.z, r: buildingRadius });

      // Per-wall & interior furniture OBB colliders (hollow walk-in interior!)
      const wallColliders: BoxCollider[] = built.localColliders.map((lc) => {
        const col: BoxCollider = {
          kind: 'obb',
          x: 0,
          z: 0,
          hx: lc.hx,
          hz: lc.hz,
          rotationY: rotY,
        };
        colliders.push(col);
        return col;
      });

      const syncWallColliders = () => {
        const rot = built.group.rotation.y;
        const c = Math.cos(rot);
        const s = Math.sin(rot);
        built.localColliders.forEach((lc, i) => {
          wallColliders[i].x = built.group.position.x + lc.lx * c + lc.lz * s;
          wallColliders[i].z = built.group.position.z - lc.lx * s + lc.lz * c;
          wallColliders[i].rotationY = rot;
        });
      };
      syncWallColliders();

      // Hinged doors on the walk-in building
      const doorSyncs = built.doors.map((doorSpec) => registerHingedDoor(lm.id, built.group, doorSpec).sync);

      flameMeshes.push(...built.flameMeshes);

      const computeLocalToWorld = (local: THREE.Vector3) =>
        local
          .clone()
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), built.group.rotation.y)
          .add(built.group.position);

      const smokeRef = built.chimneyTopLocal
        ? addChimneySmoke(computeLocalToWorld(built.chimneyTopLocal), rngGlobal)
        : null;

      const anchoredPoints: Array<{ target: THREE.Vector3; local: THREE.Vector3 }> = [];

      // Place Landmark NPC cleanly near the front entrance (or behind the open East tavern bar in Idlewood Inn)
      const npcLocal =
        lm.id === 'idlewood_inn'
          ? new THREE.Vector3(4.55, 0.05, -3.35) // Behind East tavern bar with unobstructed view of Great Room
          : built.frontDoorLocal.clone().add(new THREE.Vector3(2.25, -1.1, 0.45));
      const npcWorld = computeLocalToWorld(npcLocal);
      const npcY = lm.id === 'idlewood_inn' ? built.group.position.y + 0.05 : getTerrainHeight(npcWorld.x, npcWorld.z, layout);
      const npcMesh = createNpcMesh(lm.npc);
      npcMesh.position.set(npcWorld.x, npcY, npcWorld.z);
      npcMesh.rotation.y = rotY;
      group.add(npcMesh);
      const npcRecord: {
        mesh: THREE.Group;
        baseY: number;
        phase: number;
        updateIdle?: (elapsed: number) => void;
      } = { mesh: npcMesh, baseY: npcY, phase: rngGlobal() * Math.PI * 2 };
      npcs.push(npcRecord);

      void attachGlbNpcVariant(npcMesh, lm.id, lm.npc, npcRecord.phase).then((handle) => {
        if (handle) {
          npcRecord.updateIdle = handle.updateIdle;
        }
      });

      const npcCollider: CircleCollider = {
        kind: 'circle',
        x: npcWorld.x,
        z: npcWorld.z,
        radius: 0.45,
      };
      colliders.push(npcCollider);

      const npcInteractable: Interactable = {
        id: `npc_${lm.id}`,
        label: lm.id === 'idlewood_inn' ? 'Talk to Innkeeper' : `${lm.npc} — ${lm.interact}`,
        scene: 'overworld',
        position: new THREE.Vector3(npcWorld.x, npcY + 1.85, npcWorld.z),
        radius: lm.id === 'idlewood_inn' ? 4.4 : 3.6,
        category: 'npc',
        targetMesh: npcMesh,
        onInteract: () => {
          triggerBounce(npcMesh);
          if (lm.id === 'idlewood_inn') {
            if (callbacks.onTalkInnkeeper) {
              callbacks.onTalkInnkeeper();
            } else {
              callbacks.onLog(
                `${lm.npc}: "Welcome to Idlewood Inn! Warm yourself by the hearth, or head up the west stairs to the player rooms anytime."`,
                'action',
              );
            }
          } else {
            callbacks.onLog(
              `${lm.npc}: "${lm.interact}" — Step right inside ${titleCase(lm.id)} anytime!`,
              'action',
            );
          }
        },
      };
      interactables.push(npcInteractable);

      editableObjects.push({
        id: `npc_${lm.id}`,
        label: `NPC: ${lm.npc}`,
        kind: 'npc',
        mesh: npcMesh,
        snapMode: 'terrain',
        canDelete: false,
        onTransformSync: () => {
          npcRecord.baseY = npcMesh.position.y;
          npcCollider.x = npcMesh.position.x;
          npcCollider.z = npcMesh.position.z;
          npcInteractable.position.set(
            npcMesh.position.x,
            npcMesh.position.y + 1.85,
            npcMesh.position.z,
          );
        },
      });

      // Walk-in Inn Bed & Storage Chest (moved directly inside Idlewood Inn — no warp!)
      if (lm.id === 'idlewood_inn') {
        if (built.setChestLidOpen) {
          setInnChestLidOpenFn = built.setChestLidOpen;
        }
        const innDef = layout.interiors.inn_room_01;
        const bedInteractText =
          innDef?.interactables.find((it) => it.type === 'player_room_door' || it.type === 'bed')
            ?.interact ?? 'Rest in Player Room (Restore HP & Stamina)';
        const chestInteractText =
          innDef?.interactables.find((it) => it.type === 'storage_chest')?.interact ??
          'Open Storage';

        if (built.innBedLocal) {
          const bedInteract: Interactable = {
            id: 'inn_bed',
            label: bedInteractText,
            scene: 'overworld',
            position: computeLocalToWorld(built.innBedLocal),
            radius: 2.8,
            category: 'interior',
            onInteract: () => callbacks.onRestInInn(),
          };
          interactables.push(bedInteract);
          anchoredPoints.push({ target: bedInteract.position, local: built.innBedLocal });
        }

        if (built.innChestLocal) {
          const chestInteract: Interactable = {
            id: 'inn_storage_chest',
            label: chestInteractText,
            scene: 'overworld',
            position: computeLocalToWorld(built.innChestLocal),
            radius: 2.7,
            category: 'interior',
            onInteract: () => {
              setInnChestLidOpenFn(true);
              callbacks.onOpenInnChest();
            },
          };
          interactables.push(chestInteract);
          anchoredPoints.push({ target: chestInteract.position, local: built.innChestLocal });
        }
      }

      // Landmark features (indoor cooking hearth, furnace, anvil, tool rack)
      if (lm.features) {
        for (const feat of lm.features) {
          if (feat === 'upstairs_room_warp') continue; // Seamless walk-in now!
          const fLocal = built.featureLocals[feat];
          if (!fLocal) continue;
          const fOffsetLocal = fLocal.clone().add(new THREE.Vector3(0, 0.35, 0));
          const featureLabels: Record<string, string> = {
            cooking_hearth: 'Cooking Hearth (Cook Food)',
            furnace: 'Blacksmith Furnace (Smelt Ore)',
            anvil: 'Blacksmith Anvil (Smith Gear)',
            tool_rack: 'Tool Rack (Inspect Tools)',
          };
          const featInteract: Interactable = {
            id: `${lm.id}_${feat}`,
            label: featureLabels[feat] ?? titleCase(feat),
            scene: 'overworld',
            position: computeLocalToWorld(fOffsetLocal),
            radius: 2.9,
            category: 'landmark',
            onInteract: () => {
              callbacks.onLog(`Used ${featureLabels[feat] ?? titleCase(feat)} inside ${titleCase(lm.id)}.`, 'action');
            },
          };
          interactables.push(featInteract);
          anchoredPoints.push({ target: featInteract.position, local: fOffsetLocal });
        }
      }

      editableObjects.push({
        id: lm.id,
        label: titleCase(lm.id),
        kind: 'landmark',
        mesh: built.group,
        snapMode: 'terrain',
        canDelete: false,
        onTransformSync: () => {
          lm.x = built.group.position.x;
          lm.z = built.group.position.z;
          lm.rotationY = built.group.rotation.y;

          footprint.x = built.group.position.x;
          footprint.z = built.group.position.z;
          footprint.rotationY = built.group.rotation.y;

          syncWallColliders();
          for (const ds of doorSyncs) ds();

          if (smokeRef && built.chimneyTopLocal) {
            smokeRef.origin.copy(computeLocalToWorld(built.chimneyTopLocal));
          }
          for (const ap of anchoredPoints) {
            ap.target.copy(computeLocalToWorld(ap.local));
          }
          grassField.refresh(layout, buildingFootprints);
        },
      });
    }
  }

  // 3. Build Zone Resources & Spawns strictly from worldLayout.json
  for (const zone of layout.zones) {
    const rng = createSeededRng(`zone_${zone.id}`);

    if (zone.id === 'rocky_outcrop') {
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2 + rng() * 0.4;
        const dist = zone.radius * (0.55 + rng() * 0.45);
        const rx = zone.center.x + Math.cos(angle) * dist;
        const rz = zone.center.z + Math.sin(angle) * dist;
        if (!isClearSpot(rx, rz, 2.5)) continue;
        const scale = 1.4 + rng() * 1.9;
        const ry = getTerrainHeight(rx, rz, layout);
        const rock = createRock(scale, rng);
        rock.position.set(rx, ry + scale * 0.42, rz);
        group.add(rock);
        const rockCol: CircleCollider = { kind: 'circle', x: rx, z: rz, radius: scale * 0.85 };
        colliders.push(rockCol);
        placedCenters.push({ x: rx, z: rz, r: scale + 1.2 });
        const rockEditable: EditableObject = {
          id: `quarry_rock_${i}`,
          label: `Quarry Boulder #${i + 1}`,
          kind: 'prop',
          mesh: rock,
          snapMode: 'terrain',
          canDelete: true,
          onTransformSync: () => {
            rock.position.y = getTerrainHeight(rock.position.x, rock.position.z, layout) + scale * 0.42;
            rockCol.x = rock.position.x;
            rockCol.z = rock.position.z;
          },
          onDelete: () => {
            group.remove(rock);
            removeFromArray(colliders, rockCol);
            removeFromArray(editableObjects, rockEditable);
          },
        };
        editableObjects.push(rockEditable);
      }
    }

    if (zone.resources) {
      let cropRowIndex = 0;

      for (const res of zone.resources) {
        if (res.type === 'sheep_pen' && res.x !== undefined && res.z !== undefined) {
          const py = getTerrainHeight(res.x, res.z, layout);
          const pen = createSheepPen(res.sheepCount ?? 4, rng);
          pen.group.position.set(res.x, py, res.z);
          pen.group.rotation.y = res.rotationY ?? 0;
          group.add(pen.group);
          placedCenters.push({ x: res.x, z: res.z, r: 6.5 });

          const fenceSpecs = [
            { lx: 0, lz: -3.7, hx: 4.3, hz: 0.3 },
            { lx: -4.2, lz: 0, hx: 0.3, hz: 3.8 },
            { lx: 4.2, lz: 0, hx: 0.3, hz: 3.8 },
            { lx: -2.7, lz: 3.7, hx: 1.6, hz: 0.3 },
            { lx: 2.7, lz: 3.7, hx: 1.6, hz: 0.3 },
          ];
          const fenceColliders: BoxCollider[] = fenceSpecs.map((fs) => {
            const col: BoxCollider = {
              kind: 'obb',
              x: res.x! + fs.lx,
              z: res.z! + fs.lz,
              hx: fs.hx,
              hz: fs.hz,
              rotationY: pen.group.rotation.y,
            };
            colliders.push(col);
            return col;
          });

          const penGateSync = registerHingedDoor('sheep_pen', pen.group, pen.gateDoor).sync;

          for (const s of pen.sheep) {
            creatures.push({
              mesh: s.mesh,
              homeX: s.homeX,
              homeZ: s.homeZ,
              radius: 0.7,
              speed: 0.35 + rng() * 0.2,
              phase: s.phase,
            });
          }

          const penInteract: Interactable = {
            id: 'sheep_pen',
            label: res.interact ?? 'Shear / Feed Sheep',
            scene: 'overworld',
            position: new THREE.Vector3(res.x, py + 1.5, res.z),
            radius: 4.2,
            category: 'resource',
            targetMesh: pen.group,
            onInteract: () => {
              callbacks.onLog('You pet and tend the woolly sheep in the Idlewood pasture. Baa!', 'action');
            },
          };
          interactables.push(penInteract);

          const syncPen = () => {
            res.x = pen.group.position.x;
            res.z = pen.group.position.z;
            res.rotationY = pen.group.rotation.y;
            const c = Math.cos(pen.group.rotation.y);
            const s = Math.sin(pen.group.rotation.y);
            fenceSpecs.forEach((fs, idx) => {
              fenceColliders[idx].x = pen.group.position.x + fs.lx * c + fs.lz * s;
              fenceColliders[idx].z = pen.group.position.z - fs.lx * s + fs.lz * c;
              fenceColliders[idx].rotationY = pen.group.rotation.y;
            });
            penGateSync();
            penInteract.position.set(pen.group.position.x, pen.group.position.y + 1.4, pen.group.position.z);
          };
          syncPen();

          editableObjects.push({
            id: 'sheep_pen',
            label: 'Sheep Pen',
            kind: 'sheep_pen',
            mesh: pen.group,
            snapMode: 'terrain',
            canDelete: false,
            onTransformSync: syncPen,
          });
          continue;
        }

        if (res.type === 'campfire_ring' && res.x !== undefined && res.z !== undefined) {
          const cy = getTerrainHeight(res.x, res.z, layout);
          const camp = createCampfireRing();
          camp.group.position.set(res.x, cy, res.z);
          camp.group.rotation.y = res.rotationY ?? 0;
          group.add(camp.group);
          flameMeshes.push(camp.flame);
          flickerLights.push({ light: camp.light, base: 4.5, phase: 1.2 });
          placedCenters.push({ x: res.x, z: res.z, r: 2.2 });
          const campCol: CircleCollider = { kind: 'circle', x: res.x, z: res.z, radius: 0.85 };
          colliders.push(campCol);

          const campInteract: Interactable = {
            id: 'campfire_ring',
            label: res.interact ?? 'Cook Food',
            scene: 'overworld',
            position: new THREE.Vector3(res.x, cy + 1.15, res.z),
            radius: 3.1,
            category: 'resource',
            targetMesh: camp.group,
            onInteract: () => {
              callbacks.onLog('Warm embers crackle at the campfire ring. Ready for cooking!', 'action');
            },
          };
          interactables.push(campInteract);

          editableObjects.push({
            id: 'campfire_ring',
            label: 'Campfire Ring',
            kind: 'resource',
            mesh: camp.group,
            snapMode: 'terrain',
            canDelete: false,
            onTransformSync: () => {
              res.x = camp.group.position.x;
              res.z = camp.group.position.z;
              res.rotationY = camp.group.rotation.y;
              campCol.x = camp.group.position.x;
              campCol.z = camp.group.position.z;
              campInteract.position.set(
                camp.group.position.x,
                camp.group.position.y + 1.15,
                camp.group.position.z,
              );
            },
          });
          continue;
        }

        if (
          (res.type === 'fishing_spot_net' || res.type === 'fishing_spot_rod') &&
          res.x !== undefined &&
          res.z !== undefined
        ) {
          const kind = res.type === 'fishing_spot_net' ? 'net' : 'rod';
          const spot = createFishingSpot(kind);
          spot.group.position.set(res.x, WATER_LEVEL, res.z);
          group.add(spot.group);
          fishingSpots.push({ ring: spot.ring, marker: spot.marker, phase: rng() * Math.PI * 2 });

          const spotInteract: Interactable = {
            id: res.type,
            label: res.interact ?? (kind === 'net' ? 'Fish (Net)' : 'Fish (Rod)'),
            scene: 'overworld',
            position: new THREE.Vector3(res.x, WATER_LEVEL + 1.2, res.z),
            radius: 4.4,
            category: 'resource',
            targetMesh: spot.group,
            onInteract: () => {
              callbacks.onLog(`You cast out at Idlewood Lake — ${res.interact ?? 'Fishing'}.`, 'action');
              callbacks.onGatherResource?.('Fishing');
            },
          };
          interactables.push(spotInteract);

          editableObjects.push({
            id: res.type,
            label: titleCase(res.type),
            kind: 'resource',
            mesh: spot.group,
            snapMode: 'water',
            canDelete: false,
            onTransformSync: () => {
              spot.group.position.y = WATER_LEVEL;
              res.x = spot.group.position.x;
              res.z = spot.group.position.z;
              spotInteract.position.set(spot.group.position.x, WATER_LEVEL + 1.2, spot.group.position.z);
            },
          });
          continue;
        }

        if (res.type === 'crop_plot_flax' || res.type === 'crop_plot_veg') {
          const count = res.count ?? 6;
          const kind = res.type === 'crop_plot_flax' ? 'flax' : 'veg';
          const baseZ = zone.center.z - 8 + cropRowIndex * 5.2;
          cropRowIndex++;

          for (let i = 0; i < count; i++) {
            const col = i % 3;
            const subRow = Math.floor(i / 3);
            const px = zone.center.x - 4.5 + col * 4.2;
            const pz = baseZ + subRow * 2.5;
            const py = getTerrainHeight(px, pz, layout);
            const plot = createCropPlot(kind, rng);
            plot.position.set(px, py, pz);
            group.add(plot);
            placedCenters.push({ x: px, z: pz, r: 2.1 });

            const plotInteract: Interactable = {
              id: `${res.type}_${i}`,
              label: kind === 'flax' ? 'Harvest Flax Plot' : 'Harvest Vegetable Plot',
              scene: 'overworld',
              position: new THREE.Vector3(px, py + 1.1, pz),
              radius: 2.7,
              category: 'resource',
              targetMesh: plot,
              onInteract: () => {
                triggerBounce(plot);
                callbacks.onLog(
                  kind === 'flax'
                    ? 'Inspecting fresh blue-blossomed flax stalks (Farming).'
                    : 'Inspecting ripe cabbages and pumpkins in the tilled bed (Farming).',
                  'action',
                );
                callbacks.onGatherResource?.('Farming');
              },
            };
            interactables.push(plotInteract);

            const plotEditable: EditableObject = {
              id: `${res.type}_${i}`,
              label: `${kind === 'flax' ? 'Flax' : 'Vegetable'} Plot #${i + 1}`,
              kind: 'resource',
              mesh: plot,
              snapMode: 'terrain',
              canDelete: true,
              onTransformSync: () => {
                plotInteract.position.set(plot.position.x, plot.position.y + 1.1, plot.position.z);
              },
              onDelete: () => {
                group.remove(plot);
                removeFromArray(interactables, plotInteract);
                removeFromArray(editableObjects, plotEditable);
              },
            };
            editableObjects.push(plotEditable);
          }
          continue;
        }

        // Count-based trees & ore veins
        const count = res.count ?? 0;
        for (let i = 0; i < count; i++) {
          let px = zone.center.x;
          let pz = zone.center.z;
          let found = false;
          for (let attempt = 0; attempt < 40; attempt++) {
            const angle = rng() * Math.PI * 2;
            const dist = Math.sqrt(rng()) * (zone.radius - 2.5);
            const cx = zone.center.x + Math.cos(angle) * dist;
            const cz = zone.center.z + Math.sin(angle) * dist;
            if (isClearSpot(cx, cz, res.type.startsWith('tree') ? 3.2 : 2.3)) {
              px = cx;
              pz = cz;
              found = true;
              break;
            }
          }
          if (!found) continue;

          const py = getTerrainHeight(px, pz, layout);
          if (res.type === 'tree_regular' || res.type === 'tree_oak') {
            const kind = res.type === 'tree_oak' ? 'oak' : 'regular';
            const tree = createTree(kind, rng);
            tree.position.set(px, py, pz);
            group.add(tree);
            const treeCol: CircleCollider = {
              kind: 'circle',
              x: px,
              z: pz,
              radius: kind === 'oak' ? 0.8 : 0.55,
            };
            colliders.push(treeCol);
            placedCenters.push({ x: px, z: pz, r: 3.1 });

            const treeInteract: Interactable = {
              id: `${res.type}_${i}`,
              label: kind === 'oak' ? 'Chop Oak Tree' : 'Chop Tree',
              scene: 'overworld',
              position: new THREE.Vector3(px, py + 2.0, pz),
              radius: 3.2,
              category: 'resource',
              targetMesh: tree,
              onInteract: () => {
                triggerBounce(tree);
                callbacks.onLog(
                  `You test your grip against the ${kind === 'oak' ? 'sturdy Oak' : 'meadow'} trunk (Woodworking).`,
                  'action',
                );
                callbacks.onGatherResource?.('Woodworking');
              },
            };
            interactables.push(treeInteract);

            const treeEditable: EditableObject = {
              id: `${res.type}_${i}`,
              label: `${kind === 'oak' ? 'Oak' : 'Meadow'} Tree #${i + 1}`,
              kind: 'resource',
              mesh: tree,
              snapMode: 'terrain',
              canDelete: true,
              onTransformSync: () => {
                treeCol.x = tree.position.x;
                treeCol.z = tree.position.z;
                treeInteract.position.set(tree.position.x, tree.position.y + 2.0, tree.position.z);
              },
              onDelete: () => {
                group.remove(tree);
                removeFromArray(colliders, treeCol);
                removeFromArray(interactables, treeInteract);
                removeFromArray(editableObjects, treeEditable);
              },
            };
            editableObjects.push(treeEditable);
          } else if (res.type.startsWith('ore_')) {
            const ore = createOreNode(res.type, rng);
            ore.position.set(px, py, pz);
            group.add(ore);
            const oreCol: CircleCollider = { kind: 'circle', x: px, z: pz, radius: 1.05 };
            colliders.push(oreCol);
            placedCenters.push({ x: px, z: pz, r: 2.5 });

            const oreLabel =
              res.type === 'ore_copper'
                ? 'Mine Copper Vein'
                : res.type === 'ore_tin'
                  ? 'Mine Tin Vein'
                  : 'Mine Iron Vein';

            const oreInteract: Interactable = {
              id: `${res.type}_${i}`,
              label: oreLabel,
              scene: 'overworld',
              position: new THREE.Vector3(px, py + 1.35, pz),
              radius: 3.0,
              category: 'resource',
              targetMesh: ore,
              onInteract: () => {
                triggerBounce(ore);
                callbacks.onLog(
                  `Metallic glints catch the sun on the ${oreLabel.replace('Mine ', '')} (Mining).`,
                  'action',
                );
                callbacks.onGatherResource?.('Mining');
              },
            };
            interactables.push(oreInteract);

            const oreEditable: EditableObject = {
              id: `${res.type}_${i}`,
              label: `${oreLabel.replace('Mine ', '')} #${i + 1}`,
              kind: 'resource',
              mesh: ore,
              snapMode: 'terrain',
              canDelete: true,
              onTransformSync: () => {
                oreCol.x = ore.position.x;
                oreCol.z = ore.position.z;
                oreInteract.position.set(ore.position.x, ore.position.y + 1.35, ore.position.z);
              },
              onDelete: () => {
                group.remove(ore);
                removeFromArray(colliders, oreCol);
                removeFromArray(interactables, oreInteract);
                removeFromArray(editableObjects, oreEditable);
              },
            };
            editableObjects.push(oreEditable);
          }
        }
      }
    }

    if (zone.spawns) {
      const hpBgMat = new THREE.MeshBasicMaterial({ color: '#1b1410', side: THREE.DoubleSide });
      const hpFillMat = new THREE.MeshBasicMaterial({ color: '#c84433', side: THREE.DoubleSide });

      for (const sp of zone.spawns) {
        const originX = zone.center.x + (sp.offset?.x ?? 0);
        const originZ = zone.center.z + (sp.offset?.z ?? 0);
        for (let i = 0; i < sp.count; i++) {
          const angle = (i / sp.count) * Math.PI * 2 + rng() * 0.9;
          const dist = 3.5 + rng() * 9.5;
          const cx = originX + Math.cos(angle) * dist;
          const cz = originZ + Math.sin(angle) * dist;
          if (getLakeNormalizedDist(cx, cz, layout) < 1.1) continue;

          const cy = getTerrainHeight(cx, cz, layout);
          const mesh = createCreatureMesh(sp.type);
          mesh.position.set(cx, cy, cz);
          group.add(mesh);

          const isChicken = sp.type === 'chicken';
          const isBoar = sp.type === 'boar';
          const height = isChicken ? 0.85 : isBoar ? 1.05 : 1.5;
          const maxHp = isChicken ? 22 : isBoar ? 56 : 72;

          // World-space floating HP bar (shown when damaged or aggroed)
          const hpBarGroup = new THREE.Group();
          hpBarGroup.position.set(0, height + 0.35, 0);
          hpBarGroup.visible = false;
          const hpBg = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.13), hpBgMat);
          hpBarGroup.add(hpBg);
          const hpBarFill = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.085), hpFillMat);
          hpBarFill.position.z = 0.01;
          hpBarGroup.add(hpBarFill);
          mesh.add(hpBarGroup);

          const niceName = titleCase(sp.type);
          const enemy: CombatEnemy = {
            id: `spawn_${sp.type}_${i}`,
            name: niceName,
            type: sp.type,
            level: sp.level,
            mesh,
            position: new THREE.Vector3(cx, cy, cz),
            homeX: cx,
            homeZ: cz,
            wanderRadius: isChicken ? 1.8 : 2.6,
            speed: isChicken ? 0.65 : 0.45,
            chaseSpeed: isChicken ? 3.8 : isBoar ? 4.35 : 4.75,
            phase: rng() * Math.PI * 2,
            radius: isChicken ? 0.55 : isBoar ? 0.88 : 0.78,
            height,
            hp: maxHp,
            maxHp,
            damage: isChicken ? 0 : isBoar ? 14 : 18,
            attackRange: isBoar ? 2.1 : 2.25,
            attackCooldown: isBoar ? 1.65 : 1.55,
            aggroRange: isChicken ? 0 : isBoar ? 9.5 : 11.5,
            leashRange: 23,
            hostile: !isChicken,
            alive: true,
            provoked: false,
            respawnSec: sp.respawnSec ?? 25,
            respawnTimer: 0,
            knockbackVel: new THREE.Vector3(),
            staggerTimer: 0,
            hitFlashTimer: 0,
            attackWindup: 0,
            attackWindupDuration: isBoar ? 0.46 : 0.44,
            attackCooldownTimer: 0,
            hpBarGroup,
            hpBarFill,
          };
          enemies.push(enemy);

          interactables.push({
            id: enemy.id,
            label: `${niceName} (Lv ${sp.level})`,
            scene: 'overworld',
            position: enemy.position,
            radius: 3.1,
            category: 'creature',
            targetMesh: mesh,
            onInteract: () => {
              if (!enemy.alive) return;
              triggerBounce(mesh);
              callbacks.onLog(
                `${niceName} (Lv ${sp.level} · ${enemy.hp}/${enemy.maxHp} HP) — Left Click to attack, RMB/F to block.`,
                'info',
              );
            },
          });
        }
      }
    }
  }

  // 4. Spawn Editable Fences, Gates, Stone Walls & Placed Props from layout.props (and Build Menu)
  if (!layout.props) {
    layout.props = [];
  }

  const spawnPlacedProp = (propDef: PlacedPropDef): EditableObject => {
    const py = propDef.y ?? getTerrainHeight(propDef.x, propDef.z, layout);

    // GLB Decor asset from public/models/decor/ (normalized to player height & Box3 grounded)
    if (isDecorPrefab(propDef.prefab)) {
      const decorRoot = new THREE.Group();
      decorRoot.position.set(propDef.x, py, propDef.z);
      decorRoot.rotation.y = propDef.rotationY;
      group.add(decorRoot);

      let decorCol: CircleCollider | null = null;
      let lightRec: { light: THREE.PointLight; base: number; phase: number } | null = null;
      let deleted = false;

      void loadDecorInstance(propDef.prefab, propDef.glbPath, false)
        .then((loaded) => {
          if (deleted) return;
          decorRoot.add(loaded.group);
          if (loaded.colliderRadius > 0) {
            decorCol = {
              kind: 'circle',
              x: decorRoot.position.x,
              z: decorRoot.position.z,
              radius: loaded.colliderRadius,
            };
            colliders.push(decorCol);
          }
          if (loaded.light) {
            lightRec = {
              light: loaded.light,
              base: loaded.light.intensity,
              phase: Math.abs(propDef.x + propDef.z) % 6,
            };
            flickerLights.push(lightRec);
          }
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          callbacks.onLog(`Failed to load decor model (${propDef.glbPath ?? propDef.prefab}): ${msg}`, 'info');
        });

      const decorMeta =
        propDef.prefab !== 'decor_glb'
          ? DECOR_CATALOG.find((d) => d.id === propDef.prefab)
          : undefined;
      const customLabel = propDef.glbPath
        ? propDef.glbPath.split('/').pop() ?? 'Custom GLB'
        : 'Decor Model';

      const editable: EditableObject = {
        id: propDef.id,
        label: decorMeta?.label ?? customLabel,
        kind: 'prop',
        mesh: decorRoot,
        snapMode: 'surface',
        canDelete: true,
        onTransformSync: () => {
          propDef.x = decorRoot.position.x;
          propDef.y = decorRoot.position.y;
          propDef.z = decorRoot.position.z;
          propDef.rotationY = decorRoot.rotation.y;
          if (decorCol) {
            decorCol.x = propDef.x;
            decorCol.z = propDef.z;
          }
        },
        onDelete: () => {
          deleted = true;
          group.remove(decorRoot);
          if (decorCol) removeFromArray(colliders, decorCol);
          if (lightRec) removeFromArray(flickerLights, lightRec);
          removeFromArray(editableObjects, editable);
          if (layout.props) {
            removeFromArray(layout.props, propDef);
          }
        },
      };
      editableObjects.push(editable);
      return editable;
    }

    const seedNum = propDef.id.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17);
    const built = buildPrefabMesh(propDef.prefab, seedNum);
    built.group.position.set(propDef.x, py, propDef.z);
    built.group.rotation.y = propDef.rotationY;
    group.add(built.group);

    let propBoxCol: BoxCollider | null = null;
    let propCircleCol: CircleCollider | null = null;
    if (built.colliderLocal) {
      propBoxCol = {
        kind: 'obb',
        x: propDef.x,
        z: propDef.z,
        hx: built.colliderLocal.hx,
        hz: built.colliderLocal.hz,
        rotationY: propDef.rotationY,
      };
      colliders.push(propBoxCol);
    } else if (built.circleRadius) {
      propCircleCol = {
        kind: 'circle',
        x: propDef.x,
        z: propDef.z,
        radius: built.circleRadius,
      };
      colliders.push(propCircleCol);
    }

    let gateEntry: ReturnType<typeof registerHingedDoor> | null = null;
    if (built.gateDoor) {
      gateEntry = registerHingedDoor(propDef.id, built.group, built.gateDoor);
    }

    let propInteract: Interactable | null = null;
    if (built.interactLabel) {
      propInteract = {
        id: `prop_${propDef.id}`,
        label: built.interactLabel,
        scene: 'overworld',
        position: new THREE.Vector3(propDef.x, py + 1.2, propDef.z),
        radius: 3.0,
        category: 'resource',
        targetMesh: built.group,
        onInteract: () => {
          triggerBounce(built.group);
          callbacks.onLog(`Interacted with ${built.interactLabel}.`, 'action');
        },
      };
      interactables.push(propInteract);
    }

    let lightRec: { light: THREE.PointLight; base: number; phase: number } | null = null;
    if (built.flameMesh) {
      flameMeshes.push(built.flameMesh);
    }
    if (built.flickerLight) {
      lightRec = { light: built.flickerLight, base: built.flickerLight.intensity, phase: seedNum % 6 };
      flickerLights.push(lightRec);
    }

    const catalogMeta = PREFAB_CATALOG.find((c) => c.id === propDef.prefab);
    const editable: EditableObject = {
      id: propDef.id,
      label: catalogMeta?.label ?? titleCase(propDef.prefab),
      kind: 'prop',
      mesh: built.group,
      snapMode: 'terrain',
      canDelete: true,
      onTransformSync: () => {
        propDef.x = built.group.position.x;
        propDef.z = built.group.position.z;
        propDef.rotationY = built.group.rotation.y;
        if (propBoxCol) {
          propBoxCol.x = propDef.x;
          propBoxCol.z = propDef.z;
          propBoxCol.rotationY = propDef.rotationY;
        }
        if (propCircleCol) {
          propCircleCol.x = propDef.x;
          propCircleCol.z = propDef.z;
        }
        if (gateEntry) {
          gateEntry.sync();
        }
        if (propInteract) {
          propInteract.position.set(propDef.x, built.group.position.y + 1.2, propDef.z);
        }
      },
      onDelete: () => {
        group.remove(built.group);
        if (propBoxCol) removeFromArray(colliders, propBoxCol);
        if (propCircleCol) removeFromArray(colliders, propCircleCol);
        if (gateEntry) {
          removeFromArray(colliders, gateEntry.collider);
          removeFromArray(interactables, gateEntry.interactable);
          removeFromArray(activeDoors, gateEntry.record);
        }
        if (propInteract) removeFromArray(interactables, propInteract);
        if (built.flameMesh) removeFromArray(flameMeshes, built.flameMesh);
        if (lightRec) removeFromArray(flickerLights, lightRec);
        removeFromArray(editableObjects, editable);
        if (layout.props) {
          removeFromArray(layout.props, propDef);
        }
      },
    };
    editableObjects.push(editable);
    return editable;
  };

  for (const propDef of layout.props) {
    spawnPlacedProp(propDef);
  }

  // 4b. Spawn Persisted Modular Building Pieces from layout.modularPieces (with OBB collision)
  if (!layout.modularPieces) {
    layout.modularPieces = [];
  }

  const spawnModularPiece = (pieceDef: PlacedModularPieceDef): EditableObject => {
    const modRoot = new THREE.Group();
    modRoot.name = `modular_piece_${pieceDef.id}`;
    modRoot.position.set(pieceDef.position.x, pieceDef.position.y, pieceDef.position.z);
    modRoot.rotation.set(pieceDef.rotation.x, pieceDef.rotation.y, pieceDef.rotation.z);
    modRoot.scale.set(pieceDef.scale.x, pieceDef.scale.y, pieceDef.scale.z);
    group.add(modRoot);

    let modCol: BoxCollider | null = null;
    let colLocal: ModularColliderLocal | null = null;
    let deleted = false;

    const syncCollider = () => {
      if (!modCol || !colLocal) return;
      const sx = Math.abs(modRoot.scale.x || 1);
      const sz = Math.abs(modRoot.scale.z || 1);
      const ry = modRoot.rotation.y;
      const cos = Math.cos(ry);
      const sin = Math.sin(ry);
      const ox = colLocal.cx * sx;
      const oz = colLocal.cz * sz;
      modCol.x = modRoot.position.x + ox * cos + oz * sin;
      modCol.z = modRoot.position.z - ox * sin + oz * cos;
      modCol.hx = colLocal.hx * sx;
      modCol.hz = colLocal.hz * sz;
      modCol.rotationY = ry;
    };

    void loadModularPieceInstance(pieceDef.assetPath, false)
      .then((loaded) => {
        if (deleted) return;
        modRoot.add(loaded.group);
        placeableSurfaces.push(loaded.group);

        if (loaded.colliderLocal) {
          const groundHere = getTerrainHeight(modRoot.position.x, modRoot.position.z, layout);
          const worldMinY = modRoot.position.y + loaded.colliderLocal.minY * (modRoot.scale.y || 1);
          // Only block ground-level 2D movement when the piece sits at walking height (not 2nd-story overhangs)
          if (worldMinY <= groundHere + 2.1) {
            colLocal = loaded.colliderLocal;
            modCol = {
              kind: 'obb',
              x: modRoot.position.x,
              z: modRoot.position.z,
              hx: colLocal.hx,
              hz: colLocal.hz,
              rotationY: modRoot.rotation.y,
            };
            syncCollider();
            colliders.push(modCol);
          }
        }
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        callbacks.onLog(`Failed to load modular piece (${pieceDef.assetPath}): ${msg}`, 'info');
      });

    const entry = findModularAssetByPath(pieceDef.assetPath);
    const label = entry?.label ?? pieceDef.assetPath.split('/').pop() ?? 'Modular Piece';

    const editable: EditableObject = {
      id: pieceDef.id,
      label: `Modular: ${label}`,
      kind: 'prop',
      mesh: modRoot,
      snapMode: 'surface',
      canDelete: true,
      onTransformSync: () => {
        pieceDef.position.x = modRoot.position.x;
        pieceDef.position.y = modRoot.position.y;
        pieceDef.position.z = modRoot.position.z;
        pieceDef.rotation.x = modRoot.rotation.x;
        pieceDef.rotation.y = modRoot.rotation.y;
        pieceDef.rotation.z = modRoot.rotation.z;
        pieceDef.scale.x = modRoot.scale.x;
        pieceDef.scale.y = modRoot.scale.y;
        pieceDef.scale.z = modRoot.scale.z;
        syncCollider();
      },
      onDelete: () => {
        deleted = true;
        group.remove(modRoot);
        if (modCol) removeFromArray(colliders, modCol);
        for (const ch of modRoot.children) {
          removeFromArray(placeableSurfaces, ch);
        }
        removeFromArray(editableObjects, editable);
        if (layout.modularPieces) {
          removeFromArray(layout.modularPieces, pieceDef);
        }
      },
    };
    editableObjects.push(editable);
    return editable;
  };

  for (const mp of layout.modularPieces) {
    spawnModularPiece(mp);
  }

  // 5. Scenic Meadows Valley Perimeter Trees & Rocks
  const rngDecor = createSeededRng('idlewood_valley_decor');
  for (let i = 0; i < 82; i++) {
    const px = layout.meta.bounds.minX + 10 + rngDecor() * (layout.meta.sizeMeters - 20);
    const pz = layout.meta.bounds.minZ + 10 + rngDecor() * (layout.meta.sizeMeters - 20);
    if (Math.hypot(px, pz) < 35) continue;
    if (!isClearSpot(px, pz, 4.0)) continue;

    const nearFarm = Math.hypot(px + 36, pz - 26) < 22;
    const nearQuarry = Math.hypot(px - 8, pz + 64) < 20;
    if (nearFarm || nearQuarry) continue;

    const py = getTerrainHeight(px, pz, layout);
    const kind = rngDecor() > 0.72 ? 'oak' : 'regular';
    const tree = createTree(kind, rngDecor);
    tree.position.set(px, py, pz);
    group.add(tree);
    const col: CircleCollider = { kind: 'circle', x: px, z: pz, radius: kind === 'oak' ? 0.78 : 0.52 };
    colliders.push(col);
    placedCenters.push({ x: px, z: pz, r: 4.5 });

    const decorEditable: EditableObject = {
      id: `decor_tree_${i}`,
      label: `Valley ${kind === 'oak' ? 'Oak' : 'Pine'} Tree`,
      kind: 'prop',
      mesh: tree,
      snapMode: 'terrain',
      canDelete: true,
      onTransformSync: () => {
        col.x = tree.position.x;
        col.z = tree.position.z;
      },
      onDelete: () => {
        group.remove(tree);
        removeFromArray(colliders, col);
        removeFromArray(editableObjects, decorEditable);
      },
    };
    editableObjects.push(decorEditable);
  }

  for (let i = 0; i < 24; i++) {
    const px = layout.meta.bounds.minX + 14 + rngDecor() * (layout.meta.sizeMeters - 28);
    const pz = layout.meta.bounds.minZ + 14 + rngDecor() * (layout.meta.sizeMeters - 28);
    if (Math.hypot(px, pz) < 32) continue;
    if (!isClearSpot(px, pz, 2.2)) continue;
    const py = getTerrainHeight(px, pz, layout);
    const sc = 0.65 + rngDecor() * 1.1;
    const rock = createRock(sc, rngDecor);
    rock.position.set(px, py + sc * 0.35, pz);
    group.add(rock);
    placedCenters.push({ x: px, z: pz, r: sc + 1.5 });
  }

  // 6. Instanced 3D Grass Tufts with Wind Sway (automatically excluding roads, lake, dock, buildings)
  const grassField = new GrassField(layout, buildingFootprints);
  group.add(grassField.mesh);

  // 7. Drifting Stylized Clouds
  const cloudMat = flatMat('#fffdf7', { roughness: 1, metalness: 0 });
  for (let i = 0; i < 12; i++) {
    const cloud = new THREE.Group();
    const puffs = 3 + Math.floor(rngDecor() * 3);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(
        new THREE.DodecahedronGeometry(3.2 + rngDecor() * 2.5, 0),
        cloudMat,
      );
      puff.scale.set(1.4, 0.55, 1.0);
      puff.position.set((p - puffs * 0.5) * 3.4, (rngDecor() - 0.5) * 0.9, (rngDecor() - 0.5) * 2.4);
      cloud.add(puff);
    }
    cloud.position.set(
      (rngDecor() - 0.5) * 240,
      36 + rngDecor() * 14,
      (rngDecor() - 0.5) * 240,
    );
    group.add(cloud);
    clouds.push({ mesh: cloud, speed: 0.8 + rngDecor() * 0.9 });
  }

  const refreshGrass = () => {
    grassField.refresh(layout, buildingFootprints);
  };

  // Dynamic road rebuild helper for Dev Mode CatmullRom road editing
  const rebuildRoads = (includeTerrainBlend: boolean) => {
    if (includeTerrainBlend) {
      refreshTerrainMesh(terrainMesh, layout);
      grassField.refresh(layout, buildingFootprints);
    }
    group.remove(roadRibbonGroup);
    roadRibbonGroup.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
      }
    });
    roadRibbonGroup = buildRoadRibbons(layout);
    group.add(roadRibbonGroup);
    bundle.roadRibbonGroup = roadRibbonGroup;
  };

  const update = (dt: number, elapsed: number, playerPos: THREE.Vector3) => {
    lakeWater.update(elapsed);
    grassField.update(elapsed);

    for (const upd of interiorUpdaters) {
      upd(dt);
    }

    // Smoothly swing hinged doors & fence gates
    for (const dr of activeDoors) {
      const target = dr.spec.isOpen ? dr.spec.openAngle : 0;
      dr.spec.currentAngle += (target - dr.spec.currentAngle) * Math.min(1, dt * 8.5);
      dr.spec.pivot.rotation.y = dr.spec.currentAngle;
    }

    for (let i = 0; i < flameMeshes.length; i++) {
      const f = flameMeshes[i];
      const pulse = 0.88 + Math.sin(elapsed * 9.5 + i * 2.1) * 0.16;
      f.scale.set(pulse, 0.9 + Math.cos(elapsed * 11 + i) * 0.18, pulse);
    }
    for (const fl of flickerLights) {
      fl.light.intensity = fl.base + Math.sin(elapsed * 8.2 + fl.phase) * 0.65;
    }

    for (const cs of chimneySmokes) {
      for (const p of cs.puffs) {
        const t = (elapsed * p.speed + p.phase) % 1;
        p.mesh.position.set(
          cs.origin.x + t * p.driftX * 3.0,
          cs.origin.y + t * 5.2,
          cs.origin.z + t * p.driftZ * 3.0,
        );
        const s = 0.45 + Math.sin(t * Math.PI) * 1.15;
        p.mesh.scale.setScalar(s);
        p.mesh.rotation.y = elapsed * 0.4 + p.phase * 6;
      }
    }

    for (const fs of fishingSpots) {
      const wave = (elapsed * 0.55 + fs.phase) % 1;
      const scale = 0.7 + wave * 1.1;
      fs.ring.scale.setScalar(scale);
      (fs.ring.material as THREE.MeshBasicMaterial).opacity = (1 - wave) * 0.65;
      fs.marker.position.y = 0.08 + Math.sin(elapsed * 2.8 + fs.phase) * 0.05;
    }

    for (const npc of npcs) {
      if (npc.updateIdle) {
        npc.mesh.position.y = npc.baseY;
        npc.updateIdle(elapsed);
      } else {
        npc.mesh.position.y = npc.baseY + Math.sin(elapsed * 2.1 + npc.phase) * 0.025;
      }
      const dx = playerPos.x - npc.mesh.position.x;
      const dz = playerPos.z - npc.mesh.position.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < 42) {
        const targetYaw = Math.atan2(dx, dz);
        const diff = Math.atan2(
          Math.sin(targetYaw - npc.mesh.rotation.y),
          Math.cos(targetYaw - npc.mesh.rotation.y),
        );
        npc.mesh.rotation.y += diff * Math.min(1, dt * 4);
      }
    }

    for (const c of creatures) {
      const t = elapsed * c.speed + c.phase;
      const nx = c.homeX + Math.cos(t) * c.radius;
      const nz = c.homeZ + Math.sin(t * 0.75) * c.radius;
      const dx = nx - c.mesh.position.x;
      const dz = nz - c.mesh.position.z;
      c.mesh.position.x = nx;
      c.mesh.position.z = nz;
      if (c.mesh.parent === group) {
        c.mesh.position.y = getTerrainHeight(nx, nz, layout);
      }
      if (dx * dx + dz * dz > 1e-6) {
        c.mesh.rotation.y = Math.atan2(dx, dz);
      }
    }

    for (const c of clouds) {
      c.mesh.position.x += c.speed * dt;
      if (c.mesh.position.x > 135) c.mesh.position.x = -135;
    }

    for (const [mesh, remaining] of bounceTargets.entries()) {
      const next = Math.max(0, remaining - dt * 3.8);
      const bump = Math.sin(next * Math.PI) * 0.09;
      mesh.scale.set(1 + bump, 1 - bump * 0.5, 1 + bump);
      if (next <= 0) {
        mesh.scale.set(1, 1, 1);
        bounceTargets.delete(mesh);
      } else {
        bounceTargets.set(mesh, next);
      }
    }
  };

  const dispose = () => {
    grassField.dispose();
  };

  const bundle: OverworldBundle = {
    group,
    terrainMesh,
    roadRibbonGroup,
    colliders,
    interactables,
    editableObjects,
    enemies,
    cameraOccluders,
    placeableSurfaces,
    rebuildRoads,
    refreshGrass,
    setInnChestLidOpen: (open: boolean) => setInnChestLidOpenFn(open),
    spawnPlacedProp,
    spawnModularPiece,
    update,
    dispose,
  };

  return bundle;
}
