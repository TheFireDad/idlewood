import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type {
  PlacedModularPieceDef,
  PlacedPropDef,
  PropPrefabId,
  WorldLayout,
} from '../world/types.ts';
import type { EditableObject } from '../systems/types.ts';
import type { OverworldBundle } from '../world/overworldBuilder.ts';
import {
  WATER_LEVEL,
  findClosestPathSegmentIndex,
  getPathSegmentMidpoint,
  getSampledPath,
  getTerrainHeight,
} from '../world/terrain.ts';
import { saveWorldLayoutDraft } from '../world/layoutLoader.ts';
import { PREFAB_CATALOG, buildPrefabGhost } from '../world/prefabs.ts';
import { DECOR_CATALOG, isDecorPrefab, loadDecorInstance } from '../world/decorLoader.ts';
import {
  MODULAR_GRID_SIZE,
  findModularAssetByPath,
} from '../world/modularCatalog.ts';
import { loadModularPieceInstance, logModularCatalogSummary } from '../world/modularLoader.ts';

export type EditorMode = 'translate' | 'rotate';

export interface ModularPlacementState {
  activeAssetPath: string | null;
  gridSize: number;
  heightStep: number;
  heightOffset: number;
  yawDeg: number;
}

export interface SelectedRoadPoint {
  pathIndex: number;
  pointIndex: number;
  pathId: string;
  handle: THREE.Mesh;
}

export interface EditorSelectionInfo {
  type: 'none' | 'object' | 'roadPoint';
  label: string;
  kindLabel: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  canDelete: boolean;
  canSplitRoad: boolean;
  canDeleteRoadPoint: boolean;
}

export interface WorldEditorCallbacks {
  onLog: (msg: string, tone?: 'info' | 'action') => void;
  onSelectionChange: (info: EditorSelectionInfo) => void;
  onModeChange: (mode: EditorMode) => void;
  onActiveChange: (active: boolean) => void;
  onPlacementChange: (prefab: PropPrefabId | null) => void;
  onModularStateChange?: (state: ModularPlacementState) => void;
  onDraftSaved: () => void;
}

const HANDLE_GEO = new THREE.SphereGeometry(0.54, 12, 10);
const HANDLE_MAT = new THREE.MeshStandardMaterial({
  color: '#ffcf4d',
  emissive: '#ff9900',
  emissiveIntensity: 0.78,
  roughness: 0.3,
});
const HANDLE_SELECTED_MAT = new THREE.MeshStandardMaterial({
  color: '#63f5ff',
  emissive: '#00c8ff',
  emissiveIntensity: 0.98,
  roughness: 0.25,
});

const MIDPOINT_GEO = new THREE.SphereGeometry(0.36, 10, 8);
const MIDPOINT_MAT = new THREE.MeshStandardMaterial({
  color: '#7cffb2',
  emissive: '#22c46b',
  emissiveIntensity: 0.7,
  transparent: true,
  opacity: 0.72,
  roughness: 0.3,
});

function createPlusSpriteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(20, 44, 32, 0.85)';
  ctx.beginPath();
  ctx.arc(32, 32, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#7cffb2';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#eafff3';
  ctx.fillRect(28, 16, 8, 32);
  ctx.fillRect(16, 28, 32, 8);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const PLUS_SPRITE_MAT = new THREE.SpriteMaterial({
  map: createPlusSpriteTexture(),
  transparent: true,
  depthTest: false,
});

export class WorldEditor {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly callbacks: WorldEditorCallbacks;

  private layout: WorldLayout;
  private overworld: OverworldBundle;

  private readonly transformControls: TransformControls;
  private readonly gizmoHelper: THREE.Object3D;
  private readonly roadOverlayGroup = new THREE.Group();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();

  private active = false;
  private mode: EditorMode = 'translate';
  private isDraggingGizmo = false;
  private justFinishedGizmoDrag = false;
  private pointerDownPos = { x: 0, y: 0, button: 0 };

  private selectedObj: EditableObject | null = null;
  private selectedRoadPoint: SelectedRoadPoint | null = null;
  private selectionBox: THREE.BoxHelper | null = null;

  private roadHandles: Array<{
    mesh: THREE.Mesh;
    pathIndex: number;
    pointIndex: number;
    pathId: string;
  }> = [];

  private midpointHandles: Array<{
    mesh: THREE.Mesh;
    sprite: THREE.Sprite;
    pathIndex: number;
    segmentIndex: number;
    pathId: string;
  }> = [];

  // Build / Placement Mode state (regular prefabs, decor .glb, and modular glTF pieces)
  private placingPrefab: PropPrefabId | null = null;
  private placingGlbPath: string | undefined = undefined;
  private placingModularPath: string | null = null;
  private modularGridSize = MODULAR_GRID_SIZE;
  private modularHeightStep = 1.0;
  private modularHeightOffset = 0;
  private lastModularBaseY = 0;
  private placementLoadSeq = 0;
  private placementGhost: THREE.Group | null = null;
  private placementYaw = 0;
  private placementValid = false;

  private lastTerrainRebuildMs = 0;
  private pendingRoadTerrainRefresh = false;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    layout: WorldLayout,
    overworld: OverworldBundle,
    callbacks: WorldEditorCallbacks,
  ) {
    this.scene = scene;
    this.camera = camera;
    this.domElement = domElement;
    this.layout = layout;
    this.overworld = overworld;
    this.callbacks = callbacks;

    this.roadOverlayGroup.name = 'dev_road_overlay';
    this.roadOverlayGroup.visible = false;
    this.scene.add(this.roadOverlayGroup);

    this.transformControls = new TransformControls(camera, domElement);
    this.transformControls.setSpace('world');
    this.transformControls.setSize(0.85);
    this.transformControls.enabled = false;
    this.gizmoHelper = this.transformControls.getHelper();
    this.gizmoHelper.visible = false;
    this.scene.add(this.gizmoHelper);

    this.bindTransformEvents();
    this.bindPointerEvents();
    this.rebuildRoadHandles();
    this.applyModeAxisLocks();
  }

  rebindWorld(layout: WorldLayout, overworld: OverworldBundle): void {
    this.cancelPlacement();
    this.clearSelection();
    this.layout = layout;
    this.overworld = overworld;
    this.rebuildRoadHandles();
    this.roadOverlayGroup.visible = this.active;
  }

  isActive(): boolean {
    return this.active;
  }

  isPlacing(): boolean {
    return this.placingPrefab !== null || this.placingModularPath !== null;
  }

  isPlacingModular(): boolean {
    return this.placingModularPath !== null;
  }

  getMode(): EditorMode {
    return this.mode;
  }

  toggle(): void {
    this.setActive(!this.active);
  }

  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    this.transformControls.enabled = active;
    this.gizmoHelper.visible = active && (this.selectedObj !== null || this.selectedRoadPoint !== null);
    this.roadOverlayGroup.visible = active;

    if (active) {
      if (document.pointerLockElement) document.exitPointerLock?.();
      this.rebuildRoadHandles();
      logModularCatalogSummary();
      this.emitModularState();
      this.callbacks.onLog(
        'Dev Mode enabled — click objects/road handles, use Build or Modular tabs to place pieces, or toggle Fly Mode.',
        'action',
      );
    } else {
      this.cancelPlacement();
      this.clearSelection();
      this.callbacks.onLog('Dev Mode closed.', 'info');
    }

    this.callbacks.onActiveChange(active);
  }

  setMode(mode: EditorMode): void {
    if (this.selectedRoadPoint && mode === 'rotate') {
      this.mode = 'translate';
    } else {
      this.mode = mode;
    }
    this.transformControls.setMode(this.mode);
    this.applyModeAxisLocks();
    this.callbacks.onModeChange(this.mode);
  }

  // --- Build / Place Mode ---
  startPlacement(prefab: PropPrefabId, customGlbPath?: string): void {
    if (!this.active) this.setActive(true);
    if (this.placingPrefab === prefab && this.placingGlbPath === customGlbPath) {
      this.cancelPlacement();
      return;
    }

    this.clearSelection();
    this.removeGhost();
    this.placingModularPath = null;
    this.placingPrefab = prefab;
    this.placingGlbPath = customGlbPath;
    this.placementYaw = 0;
    this.placementValid = false;
    const seq = ++this.placementLoadSeq;
    this.emitModularState();

    if (isDecorPrefab(prefab)) {
      const decorMeta =
        prefab !== 'decor_glb' ? DECOR_CATALOG.find((d) => d.id === prefab) : undefined;
      const label = decorMeta?.label ?? customGlbPath ?? prefab;
      this.callbacks.onPlacementChange(prefab);
      this.callbacks.onLog(`Loading decor preview: ${label}…`, 'info');

      void loadDecorInstance(prefab, customGlbPath, true)
        .then((loaded) => {
          if (seq !== this.placementLoadSeq || this.placingPrefab !== prefab) return;
          this.placementGhost = loaded.group;
          this.placementGhost.visible = false;
          this.scene.add(this.placementGhost);
          this.callbacks.onLog(
            `Placing ${label} — LMB place on floor/table/ground (Shift+LMB chain), R/Scroll rotate, RMB/Esc cancel.`,
            'action',
          );
        })
        .catch((err: unknown) => {
          if (seq !== this.placementLoadSeq) return;
          const msg = err instanceof Error ? err.message : String(err);
          this.callbacks.onLog(`Could not load "${customGlbPath ?? prefab}": ${msg}`, 'info');
          this.cancelPlacement();
        });
      return;
    }

    this.placementGhost = buildPrefabGhost(prefab);
    this.placementGhost.visible = false;
    this.scene.add(this.placementGhost);

    const meta = PREFAB_CATALOG.find((c) => c.id === prefab);
    this.callbacks.onPlacementChange(prefab);
    this.callbacks.onLog(
      `Placing ${meta?.label ?? prefab} — LMB place (Shift+LMB chain), R/Scroll rotate, RMB/Esc cancel.`,
      'action',
    );
  }

  startModularPlacement(assetPath: string): void {
    if (!this.active) this.setActive(true);
    if (this.placingModularPath === assetPath) {
      this.cancelPlacement();
      return;
    }

    this.clearSelection();
    this.removeGhost();
    this.placingPrefab = null;
    this.placingGlbPath = undefined;
    this.placingModularPath = assetPath;
    // Keep current 90° yaw & height offset when switching pieces so walls/corners/roofs align immediately!
    this.placementYaw = Math.round(this.placementYaw / (Math.PI / 2)) * (Math.PI / 2);
    this.placementValid = false;
    const seq = ++this.placementLoadSeq;

    const entry = findModularAssetByPath(assetPath);
    const label = entry?.label ?? assetPath.split('/').pop() ?? 'Modular Piece';
    this.callbacks.onPlacementChange(null);
    this.emitModularState();

    void loadModularPieceInstance(assetPath, true)
      .then((loaded) => {
        if (seq !== this.placementLoadSeq || this.placingModularPath !== assetPath) return;
        this.placementGhost = loaded.group;
        this.placementGhost.rotation.y = this.placementYaw;
        this.placementGhost.visible = false;
        this.scene.add(this.placementGhost);
        this.callbacks.onLog(
          `Modular: ${label} — LMB Place · R/Q/E 90° Rot · Scroll/↑↓ Height · RMB/Esc Cancel.`,
          'action',
        );
      })
      .catch((err: unknown) => {
        if (seq !== this.placementLoadSeq) return;
        const msg = err instanceof Error ? err.message : String(err);
        this.callbacks.onLog(`Could not load modular piece "${assetPath}": ${msg}`, 'info');
        this.cancelPlacement();
      });
  }

  setModularGridSize(size: number): void {
    this.modularGridSize = Math.max(0, size);
    this.emitModularState();
  }

  setModularHeightStep(step: number): void {
    this.modularHeightStep = Math.max(0.25, step);
    this.emitModularState();
  }

  adjustModularHeight(dir: 1 | -1): void {
    this.modularHeightOffset =
      Math.round((this.modularHeightOffset + dir * this.modularHeightStep) * 100) / 100;
    if (this.placingModularPath && this.placementGhost && this.placementValid) {
      this.placementGhost.position.y = this.lastModularBaseY + this.modularHeightOffset;
    }
    this.emitModularState();
  }

  resetModularHeight(): void {
    this.modularHeightOffset = 0;
    if (this.placingModularPath && this.placementGhost && this.placementValid) {
      this.placementGhost.position.y = this.lastModularBaseY;
    }
    this.emitModularState();
  }

  private emitModularState(): void {
    const rawDeg = Math.round(((this.placementYaw * 180) / Math.PI) % 360);
    const yawDeg = ((rawDeg % 360) + 360) % 360;
    this.callbacks.onModularStateChange?.({
      activeAssetPath: this.placingModularPath,
      gridSize: this.modularGridSize,
      heightStep: this.modularHeightStep,
      heightOffset: this.modularHeightOffset,
      yawDeg,
    });
  }

  cancelPlacement(): void {
    if (!this.placingPrefab && !this.placingModularPath) return;
    this.placementLoadSeq++;
    this.placingPrefab = null;
    this.placingGlbPath = undefined;
    this.placingModularPath = null;
    this.placementValid = false;
    this.removeGhost();
    this.callbacks.onPlacementChange(null);
    this.emitModularState();
  }

  rotatePlacement(deltaRadians: number): void {
    if (!this.placementGhost) return;
    this.placementYaw += deltaRadians;
    if (this.placingModularPath) {
      // Snap modular rotation strictly to clean 90° increments
      this.placementYaw = Math.round(this.placementYaw / (Math.PI / 2)) * (Math.PI / 2);
      this.emitModularState();
    }
    this.placementGhost.rotation.y = this.placementYaw;
  }

  private removeGhost(): void {
    if (!this.placementGhost) return;
    this.scene.remove(this.placementGhost);
    this.placementGhost = null;
  }

  private commitPlacement(keepPlacing: boolean): void {
    if (!this.placementGhost || !this.placementValid) return;

    // 1. Modular glTF/glb building piece placement (persists in worldLayout.modularPieces)
    if (this.placingModularPath) {
      const assetPath = this.placingModularPath;
      const pos = this.placementGhost.position;
      const entry = findModularAssetByPath(assetPath);
      const safeKey = (entry?.id ?? 'mod').toLowerCase().replace(/[^a-z0-9_]/g, '');
      const def: PlacedModularPieceDef = {
        id: `mod_${safeKey}_${Date.now().toString(36)}_${Math.floor(Math.random() * 1000)}`,
        assetPath,
        position: { x: pos.x, y: pos.y, z: pos.z },
        rotation: { x: 0, y: this.placementYaw, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
      };

      if (!this.layout.modularPieces) {
        this.layout.modularPieces = [];
      }
      this.layout.modularPieces.push(def);
      this.overworld.spawnModularPiece(def);
      this.overworld.refreshGrass();
      saveWorldLayoutDraft(this.layout);
      this.callbacks.onDraftSaved();

      const label = entry?.label ?? assetPath.split('/').pop() ?? 'Modular Piece';
      this.callbacks.onLog(
        `Placed modular ${label} at (${pos.x.toFixed(1)}, ${pos.y.toFixed(2)}, ${pos.z.toFixed(1)}).`,
        'action',
      );
      return;
    }

    // 2. Standard prefab / decor .glb placement
    if (!this.placingPrefab) return;

    const prefab = this.placingPrefab;
    const glbPath = this.placingGlbPath;
    const pos = this.placementGhost.position;
    const isDecor = isDecorPrefab(prefab);
    const def: PlacedPropDef = {
      id: `${prefab}_${Date.now().toString(36)}_${Math.floor(Math.random() * 1000)}`,
      prefab,
      x: pos.x,
      ...(isDecor ? { y: pos.y } : {}),
      z: pos.z,
      rotationY: this.placementYaw,
      ...(glbPath ? { glbPath } : {}),
    };

    if (!this.layout.props) {
      this.layout.props = [];
    }
    this.layout.props.push(def);
    const editable = this.overworld.spawnPlacedProp(def);
    this.overworld.refreshGrass();
    saveWorldLayoutDraft(this.layout);
    this.callbacks.onDraftSaved();

    const decorMeta =
      isDecor && prefab !== 'decor_glb'
        ? DECOR_CATALOG.find((d) => d.id === prefab)
        : undefined;
    const procMeta = !isDecor ? PREFAB_CATALOG.find((c) => c.id === prefab) : undefined;
    const label = decorMeta?.label ?? procMeta?.label ?? glbPath ?? prefab;

    this.callbacks.onLog(
      `Placed ${label} at (${pos.x.toFixed(1)}, ${pos.y.toFixed(2)}, ${pos.z.toFixed(1)}).`,
      'action',
    );

    if (!keepPlacing) {
      this.cancelPlacement();
      this.selectObject(editable);
    }
  }

  // --- Selection & Deletion ---
  clearSelection(): void {
    this.selectedObj = null;
    this.selectedRoadPoint = null;
    this.transformControls.detach();
    this.gizmoHelper.visible = false;
    if (this.selectionBox) {
      this.scene.remove(this.selectionBox);
      this.selectionBox.dispose();
      this.selectionBox = null;
    }
    this.updateHandleMaterials();
    this.emitSelectionInfo();
  }

  hasSelection(): boolean {
    return this.selectedObj !== null || this.selectedRoadPoint !== null;
  }

  deleteSelected(): void {
    if (!this.active) return;
    if (this.selectedRoadPoint) {
      this.deleteSelectedRoadPoint();
      return;
    }
    if (this.selectedObj) {
      if (!this.selectedObj.canDelete || !this.selectedObj.onDelete) {
        this.callbacks.onLog(`"${this.selectedObj.label}" is a core world landmark and cannot be deleted.`, 'info');
        return;
      }
      const label = this.selectedObj.label;
      const fn = this.selectedObj.onDelete;
      this.clearSelection();
      fn();
      this.overworld.refreshGrass();
      saveWorldLayoutDraft(this.layout);
      this.callbacks.onDraftSaved();
      this.callbacks.onLog(`Deleted ${label}.`, 'action');
    }
  }

  // --- Road Editing ---
  splitSelectedRoadSegment(): void {
    if (!this.active) return;

    if (this.selectedRoadPoint) {
      const { pathIndex, pointIndex } = this.selectedRoadPoint;
      const path = this.layout.terrain.paths[pathIndex];
      if (!path || path.points.length < 2) return;

      const segIdx = pointIndex < path.points.length - 1 ? pointIndex : pointIndex - 1;
      const mid = getPathSegmentMidpoint(path, segIdx);
      this.insertRoadPoint(pathIndex, segIdx + 1, mid.x, mid.z);
      return;
    }

    this.callbacks.onLog('Select a road control point, click a green "+" handle, or Shift-click a road.', 'info');
  }

  deleteSelectedRoadPoint(): void {
    if (!this.active || !this.selectedRoadPoint) return;
    this.deleteRoadPointAt(this.selectedRoadPoint.pathIndex, this.selectedRoadPoint.pointIndex);
  }

  private deleteRoadPointAt(pathIndex: number, pointIndex: number): void {
    const path = this.layout.terrain.paths[pathIndex];
    if (!path || path.points.length <= 2) {
      this.callbacks.onLog('A road path must keep at least 2 control points.', 'info');
      return;
    }

    path.points.splice(pointIndex, 1);
    this.clearSelection();
    this.overworld.rebuildRoads(true);
    this.rebuildRoadHandles();
    saveWorldLayoutDraft(this.layout);
    this.callbacks.onDraftSaved();
    this.callbacks.onLog(`Deleted control point from "${path.id}".`, 'action');
  }

  private insertRoadPoint(pathIndex: number, insertAt: number, x: number, z: number): void {
    const path = this.layout.terrain.paths[pathIndex];
    if (!path) return;
    const b = this.layout.meta.bounds;
    const cx = THREE.MathUtils.clamp(x, b.minX + 6, b.maxX - 6);
    const cz = THREE.MathUtils.clamp(z, b.minZ + 6, b.maxZ - 6);
    path.points.splice(insertAt, 0, { x: cx, z: cz });

    this.overworld.rebuildRoads(true);
    this.rebuildRoadHandles();
    saveWorldLayoutDraft(this.layout);
    this.callbacks.onDraftSaved();

    const newHandle = this.roadHandles.find(
      (h) => h.pathIndex === pathIndex && h.pointIndex === insertAt,
    );
    if (newHandle) {
      this.selectRoadHandle(newHandle);
    }
    this.callbacks.onLog(
      `Inserted bend on "${path.id}" at (${cx.toFixed(1)}, ${cz.toFixed(1)}).`,
      'action',
    );
  }

  private extendSelectedRoad(x: number, z: number): void {
    if (!this.selectedRoadPoint) return;
    const pathIndex = this.selectedRoadPoint.pathIndex;
    const path = this.layout.terrain.paths[pathIndex];
    if (!path || path.points.length < 2) return;

    const first = path.points[0];
    const last = path.points[path.points.length - 1];
    const dStart = Math.hypot(x - first.x, z - first.z);
    const dEnd = Math.hypot(x - last.x, z - last.z);
    const insertAt = dStart < dEnd ? 0 : path.points.length;

    this.insertRoadPoint(pathIndex, insertAt, x, z);
  }

  private applyModeAxisLocks(): void {
    if (this.mode === 'translate') {
      this.transformControls.showX = true;
      // Allow vertical elevation on interior/wall/ceiling decor while keeping ground snap on buildings/fences
      this.transformControls.showY = this.selectedObj?.snapMode === 'surface';
      this.transformControls.showZ = true;
    } else {
      this.transformControls.showX = false;
      this.transformControls.showY = true;
      this.transformControls.showZ = false;
    }
  }

  private bindTransformEvents(): void {
    this.transformControls.addEventListener('dragging-changed', (ev) => {
      const dragging = Boolean((ev as { value?: unknown }).value);
      this.isDraggingGizmo = dragging;
      if (!dragging) {
        this.justFinishedGizmoDrag = true;
        window.setTimeout(() => {
          this.justFinishedGizmoDrag = false;
        }, 60);

        if (this.pendingRoadTerrainRefresh) {
          this.pendingRoadTerrainRefresh = false;
          this.overworld.rebuildRoads(true);
          this.syncRoadHandlePositions();
        }
        saveWorldLayoutDraft(this.layout);
        this.callbacks.onDraftSaved();
      }
    });

    this.transformControls.addEventListener('objectChange', () => {
      if (this.selectedObj) {
        this.snapEditableObject(this.selectedObj);
        this.selectedObj.onTransformSync();
        if (this.selectionBox) {
          this.selectionBox.update();
        }
        this.emitSelectionInfo();
      } else if (this.selectedRoadPoint) {
        const rp = this.selectedRoadPoint;
        const pt = this.layout.terrain.paths[rp.pathIndex]?.points[rp.pointIndex];
        if (!pt) return;

        const b = this.layout.meta.bounds;
        rp.handle.position.x = THREE.MathUtils.clamp(rp.handle.position.x, b.minX + 6, b.maxX - 6);
        rp.handle.position.z = THREE.MathUtils.clamp(rp.handle.position.z, b.minZ + 6, b.maxZ - 6);

        pt.x = rp.handle.position.x;
        pt.z = rp.handle.position.z;
        rp.handle.position.y = getTerrainHeight(pt.x, pt.z, this.layout) + 0.55;

        const now = performance.now();
        const doFullBlend = now - this.lastTerrainRebuildMs > 75;
        this.overworld.rebuildRoads(doFullBlend);
        if (doFullBlend) {
          this.lastTerrainRebuildMs = now;
          this.pendingRoadTerrainRefresh = false;
        } else {
          this.pendingRoadTerrainRefresh = true;
        }

        this.syncRoadHandlePositions();
        this.emitSelectionInfo();
      }
    });
  }

  private snapEditableObject(editable: EditableObject): void {
    const b = this.layout.meta.bounds;
    editable.mesh.position.x = THREE.MathUtils.clamp(editable.mesh.position.x, b.minX + 6, b.maxX - 6);
    editable.mesh.position.z = THREE.MathUtils.clamp(editable.mesh.position.z, b.minZ + 6, b.maxZ - 6);

    if (editable.snapMode === 'terrain') {
      editable.mesh.position.y = getTerrainHeight(
        editable.mesh.position.x,
        editable.mesh.position.z,
        this.layout,
      );
    } else if (editable.snapMode === 'surface') {
      // Allow lifting decor onto tables/walls/rafters, but never sink below terrain
      const floorY = getTerrainHeight(
        editable.mesh.position.x,
        editable.mesh.position.z,
        this.layout,
      );
      if (editable.mesh.position.y < floorY) {
        editable.mesh.position.y = floorY;
      }
    } else if (editable.snapMode === 'water') {
      editable.mesh.position.y = WATER_LEVEL;
    } else if (editable.snapMode === 'dock') {
      editable.mesh.position.y = 0;
    }
  }

  private updateRaycasterFromClient(clientX: number, clientY: number): void {
    const rect = this.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
  }

  private bindPointerEvents(): void {
    this.domElement.addEventListener('pointermove', (e) => {
      if (!this.active || !this.isPlacing() || !this.placementGhost) return;
      this.updateRaycasterFromClient(e.clientX, e.clientY);

      const isModular = this.placingModularPath !== null;
      const targets: THREE.Object3D[] =
        isModular || (this.placingPrefab && isDecorPrefab(this.placingPrefab))
          ? [...this.overworld.placeableSurfaces, this.overworld.terrainMesh]
          : [this.overworld.terrainMesh];
      const hits = this.raycaster.intersectObjects(targets, true);

      if (hits.length > 0) {
        const hit = hits[0];
        const pt = hit.point;
        const b = this.layout.meta.bounds;
        let cx = THREE.MathUtils.clamp(pt.x, b.minX + 6, b.maxX - 6);
        let cz = THREE.MathUtils.clamp(pt.z, b.minZ + 6, b.maxZ - 6);

        if (isModular) {
          if (this.modularGridSize > 0) {
            cx = Math.round(cx / this.modularGridSize) * this.modularGridSize;
            cz = Math.round(cz / this.modularGridSize) * this.modularGridSize;
          }
          const baseY =
            hit.object === this.overworld.terrainMesh
              ? getTerrainHeight(cx, cz, this.layout)
              : Math.round(pt.y * 20) / 20;
          this.lastModularBaseY = baseY;
          const cy = baseY + this.modularHeightOffset;
          this.placementGhost.position.set(cx, cy, cz);
        } else {
          const cy =
            hit.object === this.overworld.terrainMesh
              ? getTerrainHeight(cx, cz, this.layout)
              : pt.y;
          this.placementGhost.position.set(cx, cy, cz);
        }

        this.placementGhost.rotation.y = this.placementYaw;
        this.placementGhost.visible = true;
        this.placementValid = true;
      } else {
        this.placementGhost.visible = false;
        this.placementValid = false;
      }
    });

    this.domElement.addEventListener(
      'wheel',
      (e) => {
        if (!this.active || !this.isPlacing()) return;
        e.preventDefault();
        if (this.placingModularPath) {
          // Scroll wheel adjusts vertical stacking/height offset for modular building
          this.adjustModularHeight(e.deltaY < 0 ? 1 : -1);
        } else {
          const step = (Math.PI / 12) * (e.deltaY > 0 ? 1 : -1); // 15° steps
          this.rotatePlacement(step);
        }
      },
      { passive: false },
    );

    this.domElement.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      this.pointerDownPos = { x: e.clientX, y: e.clientY, button: e.button };
    });

    this.domElement.addEventListener('pointerup', (e) => {
      if (!this.active) return;
      if (this.isDraggingGizmo || this.justFinishedGizmoDrag) return;
      const movedDist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (movedDist > 6) return;

      // Right-click handling: cancel placement mode OR delete hovered road control point
      if (e.button === 2) {
        if (this.isPlacing()) {
          this.cancelPlacement();
          return;
        }
        this.updateRaycasterFromClient(e.clientX, e.clientY);
        const handleHits = this.raycaster.intersectObjects(
          this.roadHandles.map((h) => h.mesh),
          false,
        );
        if (handleHits.length > 0) {
          const hitMesh = handleHits[0].object;
          const found = this.roadHandles.find((h) => h.mesh === hitMesh);
          if (found) {
            this.deleteRoadPointAt(found.pathIndex, found.pointIndex);
          }
        }
        return;
      }

      if (e.button !== 0) return;

      // Placement Mode commit
      if (this.isPlacing()) {
        this.commitPlacement(e.shiftKey);
        return;
      }

      if (this.transformControls.axis !== null) return;
      this.handleCanvasPick(e.clientX, e.clientY, e.shiftKey, e.altKey);
    });
  }

  private handleCanvasPick(clientX: number, clientY: number, shiftKey: boolean, altKey: boolean): void {
    this.updateRaycasterFromClient(clientX, clientY);

    // 1. Alt-click on empty ground extends the currently selected road from its nearest end
    if (altKey && this.selectedRoadPoint) {
      const groundHits = this.raycaster.intersectObject(this.overworld.terrainMesh, false);
      if (groundHits.length > 0) {
        this.extendSelectedRoad(groundHits[0].point.x, groundHits[0].point.z);
        return;
      }
    }

    // 2. Shift-click on any road ribbon mesh inserts a control point on the closest segment
    if (shiftKey) {
      const roadHits = this.raycaster.intersectObjects(this.overworld.roadRibbonGroup.children, false);
      const segHit = roadHits.find((h) => typeof h.object.userData?.pathIndex === 'number');
      if (segHit) {
        const pathIndex = segHit.object.userData.pathIndex as number;
        const path = this.layout.terrain.paths[pathIndex];
        if (path) {
          const segIdx = findClosestPathSegmentIndex(path, segHit.point.x, segHit.point.z);
          this.insertRoadPoint(pathIndex, segIdx + 1, segHit.point.x, segHit.point.z);
          return;
        }
      }
    }

    // 3. Click midpoint ghost '+' handle -> immediately splice a new road control point & select it
    const midTargets: THREE.Object3D[] = [];
    for (const mh of this.midpointHandles) {
      midTargets.push(mh.mesh, mh.sprite);
    }
    const midHits = this.raycaster.intersectObjects(midTargets, false);
    if (midHits.length > 0) {
      const hitObj = midHits[0].object;
      const found = this.midpointHandles.find((m) => m.mesh === hitObj || m.sprite === hitObj);
      if (found) {
        this.insertRoadPoint(
          found.pathIndex,
          found.segmentIndex + 1,
          found.mesh.position.x,
          found.mesh.position.z,
        );
        return;
      }
    }

    // 4. Click road control-point sphere handles
    const handleHits = this.raycaster.intersectObjects(
      this.roadHandles.map((h) => h.mesh),
      false,
    );
    if (handleHits.length > 0) {
      const hitMesh = handleHits[0].object;
      const found = this.roadHandles.find((h) => h.mesh === hitMesh);
      if (found) {
        this.selectRoadHandle(found);
        return;
      }
    }

    // 5. Click any selectable world object (buildings, NPCs, props, fences, sheep pen, dock)
    const roots = this.overworld.editableObjects.map((o) => o.mesh);
    const objHits = this.raycaster.intersectObjects(roots, true);
    if (objHits.length > 0) {
      let cursor: THREE.Object3D | null = objHits[0].object;
      while (cursor) {
        const match = this.overworld.editableObjects.find((o) => o.mesh === cursor);
        if (match) {
          this.selectObject(match);
          return;
        }
        cursor = cursor.parent;
      }
    }

    // 6. Clicked empty ground -> deselect
    this.clearSelection();
  }

  private selectObject(obj: EditableObject): void {
    this.selectedRoadPoint = null;
    this.selectedObj = obj;

    if (this.selectionBox) {
      this.scene.remove(this.selectionBox);
      this.selectionBox.dispose();
    }
    this.selectionBox = new THREE.BoxHelper(obj.mesh, 0xf2c94c);
    this.scene.add(this.selectionBox);

    this.transformControls.attach(obj.mesh);
    this.transformControls.setMode(this.mode);
    this.applyModeAxisLocks();
    this.gizmoHelper.visible = true;
    this.updateHandleMaterials();
    this.emitSelectionInfo();
  }

  private selectRoadHandle(entry: {
    mesh: THREE.Mesh;
    pathIndex: number;
    pointIndex: number;
    pathId: string;
  }): void {
    this.selectedObj = null;
    if (this.selectionBox) {
      this.scene.remove(this.selectionBox);
      this.selectionBox.dispose();
      this.selectionBox = null;
    }

    this.selectedRoadPoint = {
      pathIndex: entry.pathIndex,
      pointIndex: entry.pointIndex,
      pathId: entry.pathId,
      handle: entry.mesh,
    };

    this.mode = 'translate';
    this.transformControls.setMode('translate');
    this.applyModeAxisLocks();
    this.transformControls.attach(entry.mesh);
    this.gizmoHelper.visible = true;
    this.callbacks.onModeChange('translate');
    this.updateHandleMaterials();
    this.emitSelectionInfo();
  }

  private rebuildRoadHandles(): void {
    while (this.roadOverlayGroup.children.length > 0) {
      const child = this.roadOverlayGroup.children[0];
      this.roadOverlayGroup.remove(child);
      if (child instanceof THREE.Line) {
        child.geometry.dispose();
      }
    }
    this.roadHandles = [];
    this.midpointHandles = [];

    this.layout.terrain.paths.forEach((path, pathIndex) => {
      // Main control-point handles
      path.points.forEach((pt, pointIndex) => {
        const y = getTerrainHeight(pt.x, pt.z, this.layout) + 0.55;
        const sphere = new THREE.Mesh(HANDLE_GEO, HANDLE_MAT);
        sphere.position.set(pt.x, y, pt.z);
        sphere.name = `road_handle_${path.id}_${pointIndex}`;
        this.roadOverlayGroup.add(sphere);
        this.roadHandles.push({
          mesh: sphere,
          pathIndex,
          pointIndex,
          pathId: path.id,
        });
      });

      // Midpoint ghost '+' splice handles between adjacent control points
      for (let segIdx = 0; segIdx < path.points.length - 1; segIdx++) {
        const mid = getPathSegmentMidpoint(path, segIdx);
        const my = getTerrainHeight(mid.x, mid.z, this.layout) + 0.52;
        const sphere = new THREE.Mesh(MIDPOINT_GEO, MIDPOINT_MAT);
        sphere.position.set(mid.x, my, mid.z);
        this.roadOverlayGroup.add(sphere);

        const sprite = new THREE.Sprite(PLUS_SPRITE_MAT);
        sprite.position.set(mid.x, my + 0.65, mid.z);
        sprite.scale.set(0.82, 0.82, 1);
        this.roadOverlayGroup.add(sprite);

        this.midpointHandles.push({
          mesh: sphere,
          sprite,
          pathIndex,
          segmentIndex: segIdx,
          pathId: path.id,
        });
      }
    });

    this.rebuildRoadGuideLines();
    this.updateHandleMaterials();
  }

  private rebuildRoadGuideLines(): void {
    for (let i = this.roadOverlayGroup.children.length - 1; i >= 0; i--) {
      const child = this.roadOverlayGroup.children[i];
      if (child instanceof THREE.Line) {
        this.roadOverlayGroup.remove(child);
        child.geometry.dispose();
      }
    }

    const lineMat = new THREE.LineBasicMaterial({ color: '#ffe07d' });
    for (const path of this.layout.terrain.paths) {
      const { samples } = getSampledPath(path);
      if (samples.length < 2) continue;
      const pts = samples.map(
        (p) => new THREE.Vector3(p.x, getTerrainHeight(p.x, p.z, this.layout) + 0.52, p.z),
      );
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(geo, lineMat);
      this.roadOverlayGroup.add(line);
    }
  }

  private syncRoadHandlePositions(): void {
    for (const h of this.roadHandles) {
      const pt = this.layout.terrain.paths[h.pathIndex]?.points[h.pointIndex];
      if (!pt) continue;
      h.mesh.position.y = getTerrainHeight(pt.x, pt.z, this.layout) + 0.55;
    }
    for (const m of this.midpointHandles) {
      const path = this.layout.terrain.paths[m.pathIndex];
      if (!path) continue;
      const mid = getPathSegmentMidpoint(path, m.segmentIndex);
      const my = getTerrainHeight(mid.x, mid.z, this.layout) + 0.52;
      m.mesh.position.set(mid.x, my, mid.z);
      m.sprite.position.set(mid.x, my + 0.65, mid.z);
    }
    this.rebuildRoadGuideLines();
  }

  private updateHandleMaterials(): void {
    for (const h of this.roadHandles) {
      const isSelected =
        this.selectedRoadPoint !== null &&
        this.selectedRoadPoint.pathIndex === h.pathIndex &&
        this.selectedRoadPoint.pointIndex === h.pointIndex;
      h.mesh.material = isSelected ? HANDLE_SELECTED_MAT : HANDLE_MAT;
      h.mesh.scale.setScalar(isSelected ? 1.28 : 1.0);
    }
  }

  private emitSelectionInfo(): void {
    if (this.selectedObj) {
      const p = this.selectedObj.mesh.position;
      this.callbacks.onSelectionChange({
        type: 'object',
        label: this.selectedObj.label,
        kindLabel: this.selectedObj.kind.replace('_', ' '),
        x: p.x,
        y: p.y,
        z: p.z,
        rotationY: this.selectedObj.mesh.rotation.y,
        canDelete: Boolean(this.selectedObj.canDelete && this.selectedObj.onDelete),
        canSplitRoad: false,
        canDeleteRoadPoint: false,
      });
    } else if (this.selectedRoadPoint) {
      const rp = this.selectedRoadPoint;
      const path = this.layout.terrain.paths[rp.pathIndex];
      const p = rp.handle.position;
      this.callbacks.onSelectionChange({
        type: 'roadPoint',
        label: `${rp.pathId} [Pt ${rp.pointIndex + 1}]`,
        kindLabel: 'road point',
        x: p.x,
        y: getTerrainHeight(p.x, p.z, this.layout),
        z: p.z,
        rotationY: 0,
        canDelete: (path?.points.length ?? 0) > 2,
        canSplitRoad: true,
        canDeleteRoadPoint: (path?.points.length ?? 0) > 2,
      });
    } else {
      this.callbacks.onSelectionChange({
        type: 'none',
        label: 'None',
        kindLabel: 'Click an object, road handle, or "+" midpoint',
        x: 0,
        y: 0,
        z: 0,
        rotationY: 0,
        canDelete: false,
        canSplitRoad: false,
        canDeleteRoadPoint: false,
      });
    }
  }

  update(elapsed: number): void {
    if (!this.active) return;
    for (let i = 0; i < this.roadHandles.length; i++) {
      const h = this.roadHandles[i];
      const isSel =
        this.selectedRoadPoint !== null &&
        this.selectedRoadPoint.pathIndex === h.pathIndex &&
        this.selectedRoadPoint.pointIndex === h.pointIndex;
      const base = isSel ? 1.28 : 1.0;
      const pulse = Math.sin(elapsed * 3.5 + i * 0.7) * 0.08;
      h.mesh.scale.setScalar(base + pulse);
    }
    if (this.selectionBox) {
      this.selectionBox.update();
    }
  }
}
