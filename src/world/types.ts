export interface Vec2XZ {
  x: number;
  z: number;
}

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  facing?: 'north' | 'south' | 'east' | 'west';
}

export interface WorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface WorldMeta {
  name: string;
  biome: string;
  sizeMeters: number;
  bounds: WorldBounds;
  spawnPoint: SpawnPoint;
}

export interface PathDef {
  id: string;
  width: number;
  points: Vec2XZ[];
}

export interface DockDef {
  x: number;
  z: number;
  width: number;
  length: number;
  rotationY: number;
}

export interface LakeDef {
  id: string;
  center: Vec2XZ;
  radiusX: number;
  radiusZ: number;
  dock: DockDef;
}

export interface TerrainDef {
  paths: PathDef[];
  lake: LakeDef;
}

export type LandmarkType =
  | 'inn'
  | 'blacksmith'
  | 'apothecary'
  | 'tailor'
  | 'leatherworker'
  | 'hut'
  | 'camp';

export interface LandmarkDef {
  id: string;
  type: LandmarkType;
  x: number;
  z: number;
  rotationY?: number;
  npc: string;
  interact: string;
  features?: string[];
}

export interface ResourceDef {
  type: string;
  count?: number;
  respawnSec?: number;
  x?: number;
  z?: number;
  rotationY?: number;
  sheepCount?: number;
  interact?: string;
}

export interface SpawnDef {
  type: string;
  level: number;
  count: number;
  respawnSec: number;
  offset?: Vec2XZ;
}

export interface ZoneDef {
  id: string;
  label: string;
  center: Vec2XZ;
  radius: number;
  ground: string;
  landmarks?: LandmarkDef[];
  resources?: ResourceDef[];
  spawns?: SpawnDef[];
}

export interface InteriorInteractableDef {
  type: string;
  x: number;
  y?: number;
  z: number;
  interact: string;
}

export interface InteriorDef {
  label: string;
  entryFrom: string;
  spawnPoint?: SpawnPoint;
  spawnPoints?: SpawnPoint[];
  returnSpawn: SpawnPoint;
  size: {
    width: number;
    depth: number;
  };
  interactables: InteriorInteractableDef[];
}

export type DecorPrefabId =
  | 'decor_shield'
  | 'decor_chandelier'
  | 'decor_wall_sconce'
  | 'decor_grain_sack'
  | 'decor_tankard'
  | 'decor_tapped_barrel'
  | 'decor_glb';

export type PropPrefabId =
  | 'fence_segment'
  | 'fence_gate'
  | 'stone_wall'
  | 'lantern_post'
  | 'wooden_crate'
  | 'barrel'
  | 'hay_bale'
  | 'bench'
  | 'tree_regular'
  | 'tree_oak'
  | 'boulder'
  | 'signpost'
  | 'campfire'
  | 'torch'
  | DecorPrefabId;

export interface PlacedPropDef {
  id: string;
  prefab: PropPrefabId;
  x: number;
  y?: number;
  z: number;
  rotationY: number;
  glbPath?: string;
}

export interface Vec3XYZ {
  x: number;
  y: number;
  z: number;
}

export interface PlacedModularPieceDef {
  id: string;
  assetPath: string;
  position: Vec3XYZ;
  rotation: Vec3XYZ;
  scale: Vec3XYZ;
}

export interface WorldLayout {
  meta: WorldMeta;
  terrain: TerrainDef;
  zones: ZoneDef[];
  interiors: Record<string, InteriorDef>;
  props?: PlacedPropDef[];
  modularPieces?: PlacedModularPieceDef[];
}
