import * as THREE from 'three';
import './style.css';
import {
  clearWorldLayoutDraft,
  getFileWorldLayout,
  loadActiveWorldLayout,
  serializeWorldLayout,
} from './world/layoutLoader.ts';
import { getZoneAt } from './world/terrain.ts';
import { buildOverworld, type OverworldBundle } from './world/overworldBuilder.ts';
import { PlayerController } from './player/playerController.ts';
import { InteractionSystem } from './systems/interactionSystem.ts';
import { keybindManager } from './systems/keybindManager.ts';
import { InventorySystem } from './systems/inventorySystem.ts';
import { HudManager } from './ui/hud.ts';
import { InventoryPanel } from './ui/inventoryPanel.ts';
import { DevPanel } from './ui/devPanel.ts';
import { WorldEditor } from './editor/worldEditor.ts';

function main(): void {
  const app = document.getElementById('app');
  if (!app) throw new Error('Missing #app mount element');

  // Load layout strictly from world/worldLayout.json (or localStorage Dev draft if saved)
  const initialLoad = loadActiveWorldLayout();
  let worldLayout = initialLoad.layout;

  // 1. Renderer setup with warm ACES tone mapping & soft shadows
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  app.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#b8daf0');
  scene.fog = new THREE.Fog(new THREE.Color('#d7e6cf'), 76, 235);

  const camera = new THREE.PerspectiveCamera(
    55,
    window.innerWidth / window.innerHeight,
    0.1,
    340,
  );

  // 2. Warm medieval daylight lighting rig
  const hemiLight = new THREE.HemisphereLight('#cde8ff', '#7d8f4f', 0.96);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#fff0cf', 1.85);
  sunLight.position.set(42, 64, 32);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 165;
  const shadowHalf = 46;
  sunLight.shadow.camera.left = -shadowHalf;
  sunLight.shadow.camera.right = shadowHalf;
  sunLight.shadow.camera.top = shadowHalf;
  sunLight.shadow.camera.bottom = -shadowHalf;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);
  scene.add(sunLight.target);

  let lastZoneId = '';
  let player!: PlayerController;
  let interactions!: InteractionSystem;
  let overworld!: OverworldBundle;
  let worldEditor!: WorldEditor;
  let inventoryPanel!: InventoryPanel;
  let devPanel!: DevPanel;

  const syncControlLocks = () => {
    if (!player || !worldEditor || !devPanel) return;
    const anyBlockingUi =
      hud.chatLog.isInputFocused() ||
      inventoryPanel.isOpen() ||
      hud.isSkillsOpen() ||
      devPanel.isListeningForKeybind();

    player.setInputLocked(hud.chatLog.isInputFocused() || devPanel.isListeningForKeybind());
    player.setClickToLockEnabled(!anyBlockingUi && !worldEditor.isActive());
    player.setScrollZoomEnabled(!worldEditor.isPlacing());
    hud.updatePointerHint(player.isPointerLocked(), worldEditor.isActive(), player.isFlyMode());
  };

  // 3. HUD + Separated Chat/Log
  const hud = new HudManager(app, {
    onToggleInventory: () => inventoryPanel.toggle(),
    onToggleDevMode: () => worldEditor.toggle(),
    onSkillsVisibilityChange: () => syncControlLocks(),
    onChatFocusChange: () => syncControlLocks(),
  });

  // 4. Drag-and-Drop Inventory System (11 Equipment Slots + 24 Backpack + 16 Inn Chest)
  const inventorySystem = new InventorySystem();
  inventoryPanel = new InventoryPanel(hud.root, inventorySystem, {
    onLog: (msg, tone) => hud.addLog(msg, tone),
    onVisibilityChange: (open, chestOpen) => {
      hud.setInventoryButtonActive(open);
      if (!chestOpen) {
        overworld.setInnChestLidOpen(false);
      }
      syncControlLocks();
    },
  });

  // 5. Build Seamless Walk-In Overworld strictly from worldLayout.json
  const createOverworldInstance = () =>
    buildOverworld(worldLayout, {
      onLog: (msg, tone) => hud.addLog(msg, tone),
      onRestInInn: () => {
        player.restoreAllVitals();
        hud.addLog('You rest soundly in the Idlewood Inn bed. HP, Stamina & Mana restored!', 'rest');
      },
      onOpenInnChest: () => {
        inventoryPanel.openPanel(true);
        hud.addLog('Opened the Idlewood Inn Storage Chest.', 'action');
      },
    });

  overworld = createOverworldInstance();
  scene.add(overworld.group);

  // 6. Player & Interaction System
  player = new PlayerController(worldLayout, renderer.domElement);
  scene.add(player.rig.root);

  interactions = new InteractionSystem(overworld.interactables);

  // 7. Dev / World Editor (Edit + Build + Hotkeys + Fly Mode + Road Editing)
  const copyLayoutJson = async () => {
    const json = serializeWorldLayout(worldLayout);
    try {
      await navigator.clipboard.writeText(json);
      devPanel.setStatus('Copied worldLayout.json to clipboard!');
      hud.addLog('Copied serialized worldLayout.json to clipboard.', 'action');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = json;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      devPanel.setStatus('Copied worldLayout.json to clipboard!');
      hud.addLog('Copied serialized worldLayout.json to clipboard.', 'action');
    }
  };

  const downloadLayoutJson = () => {
    const json = serializeWorldLayout(worldLayout);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'worldLayout.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    devPanel.setStatus('Downloaded worldLayout.json.');
    hud.addLog('Downloaded worldLayout.json.', 'action');
  };

  const resetLayoutToFile = () => {
    clearWorldLayoutDraft();
    worldLayout = getFileWorldLayout();

    scene.remove(overworld.group);
    overworld.dispose();
    overworld = createOverworldInstance();
    scene.add(overworld.group);

    player.setLayout(worldLayout);
    interactions.setTargets(overworld.interactables);
    worldEditor.rebindWorld(worldLayout, overworld);
    devPanel.setStatus('Reset to original world/worldLayout.json.');
    hud.addLog('Reset world layout back to world/worldLayout.json.', 'action');
  };

  const toggleFlyMode = () => {
    const next = player.toggleFlyMode();
    devPanel.setFlyMode(next);
    syncControlLocks();
    hud.addLog(
      next
        ? 'No-Clip Fly Mode enabled (WASD camera-dir, Space Up, Ctrl/Q Down, Shift Boost).'
        : 'No-Clip Fly Mode disabled.',
      'action',
    );
  };

  devPanel = new DevPanel(hud.root, {
    onClose: () => worldEditor.setActive(false),
    onSetMode: (mode) => worldEditor.setMode(mode),
    onToggleFlyMode: () => toggleFlyMode(),
    onDeleteSelected: () => worldEditor.deleteSelected(),
    onSplitRoad: () => worldEditor.splitSelectedRoadSegment(),
    onDeleteRoadPoint: () => worldEditor.deleteSelectedRoadPoint(),
    onSelectBuildPrefab: (prefab, customGlbPath) => worldEditor.startPlacement(prefab, customGlbPath),
    onCancelPlacement: () => worldEditor.cancelPlacement(),
    onCopyJson: () => {
      void copyLayoutJson();
    },
    onDownloadJson: () => downloadLayoutJson(),
    onResetToFile: () => resetLayoutToFile(),
    onLog: (msg) => hud.addLog(msg, 'info'),
  });

  worldEditor = new WorldEditor(
    scene,
    camera,
    renderer.domElement,
    worldLayout,
    overworld,
    {
      onLog: (msg, tone) => hud.addLog(msg, tone),
      onSelectionChange: (info) => devPanel.updateSelection(info),
      onModeChange: (mode) => devPanel.setMode(mode),
      onActiveChange: (active) => {
        devPanel.setVisible(active);
        hud.setDevButtonActive(active);
        if (!active && player.isFlyMode()) {
          player.setFlyMode(false);
          devPanel.setFlyMode(false);
        }
        syncControlLocks();
      },
      onPlacementChange: (prefab) => {
        devPanel.setActivePlacement(prefab);
        syncControlLocks();
      },
      onDraftSaved: () => {
        devPanel.setStatus('Draft saved to localStorage.');
      },
    },
  );

  // 8. Centralized keyboard shortcuts driven by keybindManager
  const onGlobalKeyDown = (e: KeyboardEvent) => {
    if (devPanel.isListeningForKeybind()) return;
    if (hud.chatLog.isInputFocused()) return;
    if (e.repeat) return;

    if (e.code === 'Escape') {
      if (worldEditor.isPlacing()) {
        worldEditor.cancelPlacement();
      } else if (inventoryPanel.isOpen()) {
        inventoryPanel.close();
      } else if (hud.isSkillsOpen()) {
        hud.setSkillsOpen(false);
      } else if (worldEditor.isActive() && worldEditor.hasSelection()) {
        worldEditor.clearSelection();
      } else if (worldEditor.isActive()) {
        worldEditor.setActive(false);
      }
      return;
    }

    if (keybindManager.matches('devMode', e.code)) {
      e.preventDefault();
      worldEditor.toggle();
      return;
    }

    if (keybindManager.matches('inventory', e.code)) {
      e.preventDefault();
      inventoryPanel.toggle();
      return;
    }

    if (keybindManager.matches('skills', e.code)) {
      e.preventDefault();
      hud.toggleSkills();
      return;
    }

    if (keybindManager.matches('chatFocus', e.code)) {
      if (!inventoryPanel.isOpen() && !hud.isSkillsOpen()) {
        e.preventDefault();
        hud.chatLog.focusInput();
      }
      return;
    }

    // Dev Mode shortcuts (G = Move, R = Rotate / rotate placement ghost, Delete = Delete Selected)
    if (worldEditor.isActive() && !inventoryPanel.isOpen() && !hud.isSkillsOpen()) {
      if (e.code === 'Delete') {
        e.preventDefault();
        worldEditor.deleteSelected();
        return;
      }
      if (e.code === 'KeyR') {
        if (worldEditor.isPlacing()) {
          worldEditor.rotatePlacement(Math.PI / 12); // 15° steps
        } else {
          worldEditor.setMode('rotate');
        }
        return;
      }
      if (e.code === 'KeyG' && !worldEditor.isPlacing()) {
        worldEditor.setMode('translate');
        return;
      }
    }

    if (
      keybindManager.matches('interact', e.code) &&
      !inventoryPanel.isOpen() &&
      !hud.isSkillsOpen() &&
      !worldEditor.isPlacing()
    ) {
      interactions.triggerActive();
    }
  };

  const onPointerLockChange = () => {
    hud.updatePointerHint(player.isPointerLocked(), worldEditor.isActive(), player.isFlyMode());
  };

  const onResize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };

  window.addEventListener('keydown', onGlobalKeyDown);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  window.addEventListener('resize', onResize);

  hud.addLog(
    `Welcome to ${worldLayout.meta.name}! Walk right into any building — open doors with [${keybindManager.getLabel('interact')}].${
      initialLoad.fromDraft ? ' (Loaded saved Dev draft.)' : ''
    }`,
    'zone',
  );
  hud.addLog(
    `Press [${keybindManager.getLabel('devMode')}] for Dev Menu (Edit, Build, Fly Mode & Hotkeys), [${keybindManager.getLabel('inventory')}] for Inventory, [${keybindManager.getLabel('skills')}] for Skills.`,
    'info',
  );

  // 9. Main animation loop
  const clock = new THREE.Clock();
  const sunOffset = new THREE.Vector3(42, 64, 32);
  let rafId = 0;

  const animate = () => {
    rafId = requestAnimationFrame(animate);

    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;

    player.update(dt, camera, overworld.colliders, overworld.cameraOccluders);
    overworld.update(dt, elapsed, player.position);
    worldEditor.update(elapsed);

    sunLight.position.set(
      player.position.x + sunOffset.x,
      sunOffset.y,
      player.position.z + sunOffset.z,
    );
    sunLight.target.position.set(player.position.x, 0, player.position.z);

    const zone = getZoneAt(player.position.x, player.position.z, worldLayout);
    const zoneLabel = zone ? zone.label : `${worldLayout.meta.name} Meadows`;
    const zoneId = zone ? zone.id : 'meadows_wilds';
    if (zoneId !== lastZoneId) {
      if (lastZoneId !== '') {
        hud.addLog(`Entered ${zoneLabel}.`, 'zone');
      }
      lastZoneId = zoneId;
    }
    hud.updateZone(zoneLabel, player.position.x, player.position.z);

    const suppressPrompt =
      inventoryPanel.isOpen() ||
      hud.isSkillsOpen() ||
      worldEditor.isActive() ||
      player.isFlyMode();

    const activePrompt = interactions.update(
      'overworld',
      player.position,
      camera,
      window.innerWidth,
      window.innerHeight,
    );

    hud.updateVitals(player.vitals);
    hud.updatePrompt(activePrompt, suppressPrompt);
    hud.updateSpeechBubble(dt, player.position, camera, window.innerWidth, window.innerHeight);

    renderer.render(scene, camera);
  };

  animate();

  // Clean HMR disposal so stale module instances can never persist across Vite hot reloads
  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onGlobalKeyDown);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('resize', onResize);
      player.dispose();
      overworld.dispose();
      renderer.dispose();
      app.innerHTML = '';
    });
  }
}

main();
