import * as THREE from 'three';

export type EquipSlotId =
  | 'head'
  | 'neck'
  | 'shoulders'
  | 'back'
  | 'chest'
  | 'hands'
  | 'belt'
  | 'legs'
  | 'feet'
  | 'left_hand'
  | 'right_hand'
  | 'ring_1'
  | 'ring_2';

export interface CircleCollider {
  kind: 'circle';
  x: number;
  z: number;
  radius: number;
  enabled?: boolean;
}

export interface BoxCollider {
  kind: 'obb';
  x: number;
  z: number;
  hx: number;
  hz: number;
  rotationY: number;
  enabled?: boolean;
}

export type Collider = CircleCollider | BoxCollider;

export type SceneContext = 'overworld';

export type InteractCategory =
  | 'landmark'
  | 'npc'
  | 'resource'
  | 'creature'
  | 'door'
  | 'interior';

export interface Interactable {
  id: string;
  label: string;
  scene: SceneContext;
  position: THREE.Vector3;
  radius: number;
  category: InteractCategory;
  targetMesh?: THREE.Object3D;
  onInteract: () => void;
}

export type EditableKind = 'landmark' | 'npc' | 'resource' | 'sheep_pen' | 'dock' | 'prop';

export interface EditableObject {
  id: string;
  label: string;
  kind: EditableKind;
  mesh: THREE.Object3D;
  snapMode: 'terrain' | 'water' | 'dock' | 'surface';
  canDelete?: boolean;
  onTransformSync: () => void;
  onDelete?: () => void;
}

export interface BuildingFootprint {
  id: string;
  x: number;
  z: number;
  hx: number;
  hz: number;
  rotationY: number;
}

export type EnemyType = 'chicken' | 'boar' | 'goblin_scout' | (string & {});

export interface CombatEnemy {
  id: string;
  name: string;
  type: EnemyType;
  level: number;
  mesh: THREE.Group;
  position: THREE.Vector3;
  homeX: number;
  homeZ: number;
  wanderRadius: number;
  speed: number;
  chaseSpeed: number;
  phase: number;
  radius: number;
  height: number;
  hp: number;
  maxHp: number;
  damage: number;
  attackRange: number;
  attackCooldown: number;
  aggroRange: number;
  leashRange: number;
  hostile: boolean;
  alive: boolean;
  provoked: boolean;
  respawnSec: number;
  respawnTimer: number;
  knockbackVel: THREE.Vector3;
  staggerTimer: number;
  hitFlashTimer: number;
  attackWindup: number;
  attackWindupDuration: number;
  attackCooldownTimer: number;
  hpBarGroup: THREE.Group;
  hpBarFill: THREE.Mesh;
}

export type FloatingCombatTone = 'damage' | 'crit' | 'block' | 'parry' | 'player_hit';

export interface FloatingCombatText {
  worldPos: THREE.Vector3;
  text: string;
  tone: FloatingCombatTone;
}
