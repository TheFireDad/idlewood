import * as THREE from 'three';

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
