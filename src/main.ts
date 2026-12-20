import * as THREE from 'three';
import './style.css';
import {
  clearWorldLayoutDraft,
  getFileWorldLayout,
  loadActiveWorldLayout,
  serializeWorldLayout,
} from './world/layoutLoader.ts';
import { getWalkableHeight, getZoneAt } from './world/terrain.ts';
import { buildOverworld, type OverworldBundle } from './world/overworldBuilder.ts';
import { PlayerController } from './player/playerController.ts';
import { CharacterCreatorStudio } from './player/characterStudio.ts';
import { CombatSystem } from './systems/combatSystem.ts';
import { InteractionSystem } from './systems/interactionSystem.ts';
import { keybindManager } from './systems/keybindManager.ts';
import { InventorySystem } from './systems/inventorySystem.ts';
import { QuestSystem } from './systems/questSystem.ts';
import {
  listSavedCharacters,
  makeCharacterId,
  saveCharacterData,
  type CharacterAppearance,
  type CharacterSaveData,
} from './systems/saveSystem.ts';
import { HudManager } from './ui/hud.ts';
import { InventoryPanel } from './ui/inventoryPanel.ts';
import { DevPanel } from './ui/devPanel.ts';
import { DialogueModal, type DialogueNode } from './ui/dialogueModal.ts';
import { MainMenuModal } from './ui/mainMenuModal.ts';
import { PauseMenuModal } from './ui/pauseMenuModal.ts';
import { WorldEditor } from './editor/worldEditor.ts';

function facingToYaw(facing?: 'north' | 'south' | 'east' | 'west'): number {
  switch (facing) {
    case 'north':
      return Math.PI;
    case 'south':
      return 0;
    case 'east':
      return Math.PI / 2;
    case 'west':
      return -Math.PI / 2;
    default:
      return Math.PI / 2;
  }
}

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
  let dialogueModal!: DialogueModal;
  let mainMenu!: MainMenuModal;
  let pauseMenu!: PauseMenuModal;
  let questSystem!: QuestSystem;
  let devTools: {
    toggle: () => void;
    isOpen: () => boolean;
    setOpen: (open: boolean) => void;
    update: (elapsed: number) => void;
    dispose: () => void;
  } | null = null;

  // Per-character persistent session state (saved strictly in localStorage, never worldLayout.json)
  let sessionActive = false;
  let activeCharacterId: string | null = null;
  let activeCharacterName = 'Adventurer';
  let activeCharacterCreatedAt = Date.now();
  let activeCoins = 0;

  const isPlayerOutsideInn = (): boolean => {
    let innX = -14;
    let innZ = -14;
    for (const z of worldLayout.zones) {
      const found = z.landmarks?.find((lm) => lm.id === 'idlewood_inn');
      if (found) {
        innX = found.x;
        innZ = found.z;
        break;
      }
    }
    return Math.abs(player.position.x - innX) > 7.1 || Math.abs(player.position.z - innZ) > 5.6;
  };

  const saveActiveCharacter = (): void => {
    if (!sessionActive || !activeCharacterId || !player || !questSystem) return;
    const facingYaw =
      typeof player.getFacingYaw === 'function'
        ? player.getFacingYaw()
        : player.rig.root.rotation.y;

    saveCharacterData({
      version: 1,
      id: activeCharacterId,
      name: activeCharacterName,
      createdAt: activeCharacterCreatedAt,
      updatedAt: Date.now(),
      appearance: player.getAppearance(),
      inventory: inventorySystem.exportState(),
      vitals: { ...player.vitals },
      skills: hud.exportSkillsState(),
      coins: activeCoins,
      position: {
        x: Number(player.position.x.toFixed(3)),
        y: Number(player.position.y.toFixed(3)),
        z: Number(player.position.z.toFixed(3)),
      },
      facingYaw: Number(facingYaw.toFixed(4)),
      quests: questSystem.exportState(),
    });
  };

  const syncControlLocks = () => {
    if (!player || !worldEditor || !devPanel) return;
    const menuOpen = mainMenu?.isOpen() ?? false;
    const pauseOpen = pauseMenu?.isOpen() ?? false;
    const dialogueOpen = dialogueModal?.isOpen() ?? false;
    const devAiOpen = devTools?.isOpen() ?? false;
    const anyBlockingUi =
      menuOpen ||
      pauseOpen ||
      dialogueOpen ||
      devAiOpen ||
      hud.chatLog.isInputFocused() ||
      inventoryPanel.isOpen() ||
      hud.isSkillsOpen() ||
      devPanel.isListeningForKeybind();

    player.setInputLocked(
      menuOpen ||
        pauseOpen ||
        dialogueOpen ||
        devAiOpen ||
        hud.chatLog.isInputFocused() ||
        devPanel.isListeningForKeybind(),
    );
    player.setClickToLockEnabled(!anyBlockingUi && !worldEditor.isActive());
    if (typeof player.setCombatEnabled === 'function') {
      player.setCombatEnabled(!anyBlockingUi && !worldEditor.isActive());
    }
    player.setScrollZoomEnabled(!menuOpen && !pauseOpen && !dialogueOpen && !worldEditor.isPlacing());
    hud.updatePointerHint(player.isPointerLocked(), worldEditor.isActive(), player.isFlyMode());
  };

  // 3. HUD + Separated Chat/Log + Active Quest Tracker
  const hud = new HudManager(app, {
    onToggleInventory: () => inventoryPanel.toggle(),
    onToggleDevMode: () => worldEditor.toggle(),
    onSkillsVisibilityChange: () => syncControlLocks(),
    onChatFocusChange: () => syncControlLocks(),
  });
  hud.setHudVisible(false);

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

  // 4b. OSRS-Style Quest System ("Welcome to Idlewood") & Branching NPC Dialogue
  questSystem = new QuestSystem({
    onLog: (msg, tone) => hud.addLog(msg, tone),
    onQuestChanged: () => {
      hud.updateQuestTracker(questSystem.getTrackerView());
      saveActiveCharacter();
    },
    onAwardReward: (reward) => {
      activeCoins += reward.coins;
      hud.setCharacterInfo(activeCharacterName, activeCoins);
      for (const xp of reward.xpRewards) {
        const res = hud.awardSkillXp(xp.skill, xp.xp);
        if (res.leveledUp) {
          hud.addLog(`Skill Level Up! ${xp.skill} reached Level ${res.newLevel}!`, 'rest');
        }
      }
      for (const item of reward.bonusItems) {
        inventorySystem.addItem(item.itemId, item.count);
      }
      saveActiveCharacter();
    },
  });

  dialogueModal = new DialogueModal(hud.root, {
    onVisibilityChange: () => syncControlLocks(),
    onLog: (msg, tone) => hud.addLog(msg, tone),
  });

  const openInnkeeperDialogue = (): void => {
    const invKey = keybindManager.getLabel('inventory');
    const step = questSystem.getOpeningQuestStepIndex();
    const completed = questSystem.isOpeningQuestCompleted();

    if (completed) {
      const nodes: DialogueNode[] = [
        {
          id: 'root',
          speaker: 'Innkeeper',
          icon: '🍺',
          text: `Good to see you again, ${activeCharacterName}! The hearth is warm and your room on the west side is always ready.`,
          choices: [
            { label: 'Any tips for hunting in the South Outskirts?', nextNodeId: 'hunting' },
            { label: 'Remind me about my room and storage chest.', nextNodeId: 'room' },
            { label: 'Thanks, I will be on my way!' },
          ],
        },
        {
          id: 'hunting',
          speaker: 'Innkeeper',
          icon: '🍺',
          text: 'Head south past the Crossroads to find wild boars and goblin scouts. Hold Right Click or F just before a strike lands for a timed parry!',
          choices: [{ label: 'Got it, thanks!' }],
        },
        {
          id: 'room',
          speaker: 'Innkeeper',
          icon: '🍺',
          text: 'Your bed and iron-banded storage chest are over along the west side of the Great Room. Rest at the bed to restore HP, Stamina, and Mana anytime.',
          choices: [{ label: 'Appreciate it!' }],
        },
      ];
      dialogueModal.startTree(nodes, 'root');
      return;
    }

    if (step === 0) {
      const nodes: DialogueNode[] = [
        {
          id: 'root',
          speaker: 'Innkeeper',
          icon: '🍺',
          text: `Ah, you're finally awake, ${activeCharacterName}! Welcome to the Idlewood Inn. Ready to stretch your legs in the valley?`,
          choices: [
            { label: 'Where am I? Tell me about Idlewood.', nextNodeId: 'lore' },
            {
              label: "I'm ready to get started. What should I do first?",
              nextNodeId: 'assign_gear',
            },
          ],
        },
        {
          id: 'lore',
          speaker: 'Innkeeper',
          icon: '🍺',
          text: 'Idlewood Crossroads lies right outside my door! You will find the Blacksmith, Apothecary, Tailor, and Leatherworker nearby, timber in the Western Grove, ore at the North Quarry, and wild boars to the South.',
          choices: [
            { label: 'Sounds lively! What should I do first?', nextNodeId: 'assign_gear' },
          ],
        },
        {
          id: 'assign_gear',
          speaker: 'Innkeeper',
          icon: '🍺',
          text: `First, check your satchel (press ${invKey}) and equip your starter gear — a shortsword, hatchet, or leather jerkin will serve you well. Once geared up, head outside to the Crossroads and try a swing or gather a resource!`,
          choices: [
            {
              label: 'Will do! I will check my satchel right away.',
              onSelect: () => {
                questSystem.completeStepTalkInnkeeper(inventorySystem.hasAnyEquippedItem());
              },
            },
          ],
        },
      ];
      dialogueModal.startTree(nodes, 'root');
      return;
    }

    if (step === 1) {
      const nodes: DialogueNode[] = [
        {
          id: 'root',
          speaker: 'Innkeeper',
          icon: '🍺',
          text: `Don't head out empty-handed, ${activeCharacterName}! Press [${invKey}] to open your Adventurer Satchel and double-click (or drag) a weapon or piece of armor to equip it.`,
          choices: [
            {
              label: `Open my Bag [${invKey}] now`,
              onSelect: () => {
                inventoryPanel.openPanel(false);
              },
            },
            { label: 'Thanks, I will equip something right away.' },
          ],
        },
      ];
      dialogueModal.startTree(nodes, 'root');
      return;
    }

    if (step === 2) {
      const nodes: DialogueNode[] = [
        {
          id: 'root',
          speaker: 'Innkeeper',
          icon: '🍺',
          text: `Looking sharp, ${activeCharacterName}! Now open the Inn door with [E], step outside to Idlewood Crossroads, and test a melee swing (Left Click) or gather a resource nearby — then come back to me!`,
          choices: [{ label: "I'm heading outside now!" }],
        },
      ];
      dialogueModal.startTree(nodes, 'root');
      return;
    }

    // Step 3: Return to Innkeeper & claim starter reward
    const nodes: DialogueNode[] = [
      {
        id: 'root',
        speaker: 'Innkeeper',
        icon: '🍺',
        text: `Well done, ${activeCharacterName}! You handle yourself like a true traveler. Take these coins, fresh hearth bread, and a bit of hard-earned wisdom for the road ahead.`,
        choices: [
          {
            label: 'Claim starter reward (25g, +XP & Hearth Bread)',
            onSelect: () => {
              questSystem.completeOpeningQuest();
            },
          },
        ],
      },
    ];
    dialogueModal.startTree(nodes, 'root');
  };

  // 5. Build Seamless Walk-In Overworld strictly from worldLayout.json
  const createOverworldInstance = () =>
    buildOverworld(worldLayout, {
      onLog: (msg, tone) => hud.addLog(msg, tone),
      onRestInInn: () => {
        player.restoreAllVitals();
        hud.addLog('You rest soundly in the Idlewood Inn bed. HP, Stamina & Mana restored!', 'rest');
        saveActiveCharacter();
      },
      onOpenInnChest: () => {
        inventoryPanel.openPanel(true);
        hud.addLog('Opened the Idlewood Inn Storage Chest.', 'action');
      },
      onTalkInnkeeper: () => {
        openInnkeeperDialogue();
      },
      onGatherResource: (skillKind) => {
        if (!sessionActive) return;
        const res = hud.awardSkillXp(skillKind, 8);
        if (res.leveledUp) {
          hud.addLog(`Skill Level Up! ${skillKind} reached Level ${res.newLevel}!`, 'rest');
        }
        questSystem.notifyCrossroadsAction('gather', isPlayerOutsideInn());
        saveActiveCharacter();
      },
    });

  overworld = createOverworldInstance();
  scene.add(overworld.group);

  // 6. Player, Combat System & Interaction System
  player = new PlayerController(worldLayout, renderer.domElement);
  scene.add(player.rig.root);

  const combatSystem = new CombatSystem({
    onLog: (msg, tone) => hud.addLog(msg, tone),
    onFloatingText: (evt) => hud.spawnFloatingCombatText(evt),
    onCameraShake: (intensity) => {
      if (typeof player.triggerCameraShake === 'function') {
        player.triggerCameraShake(intensity);
      }
    },
    onPlayerSwing: () => {
      if (!sessionActive) return;
      questSystem.notifyCrossroadsAction('swing', isPlayerOutsideInn());
    },
    onPlayerDefeated: () => {
      const sp = worldLayout.meta.spawnPoint;
      player.teleport(sp.x, sp.z);
      player.restoreAllVitals();
      hud.addLog(
        'You were knocked out and carried back to Idlewood Crossroads. Vitals restored!',
        'rest',
      );
      saveActiveCharacter();
    },
  });
  scene.add(combatSystem.vfxGroup);

  // Sync 3D equipment visuals, effective combat stats, quest equip check, and auto-save
  const syncLoadout = () => {
    if (typeof player.syncEquipment === 'function') {
      player.syncEquipment(inventorySystem.equipment);
    }
    combatSystem.syncEquipment(inventorySystem.equipment, player.vitals);
    if (sessionActive) {
      if (inventorySystem.hasAnyEquippedItem()) {
        questSystem.notifyGearEquipped();
      }
      saveActiveCharacter();
    }
  };
  syncLoadout();
  const unsubscribeEquipment = inventorySystem.subscribe(syncLoadout);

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
    onSelectModularPiece: (assetPath) => worldEditor.startModularPlacement(assetPath),
    onSetModularGrid: (gridSize) => worldEditor.setModularGridSize(gridSize),
    onSetModularHeightStep: (step) => worldEditor.setModularHeightStep(step),
    onAdjustModularHeight: (dir) => worldEditor.adjustModularHeight(dir),
    onResetModularHeight: () => worldEditor.resetModularHeight(),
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
      onModularStateChange: (state) => {
        devPanel.setModularPlacementState(state);
        syncControlLocks();
      },
      onDraftSaved: () => {
        devPanel.setStatus('Draft saved to localStorage.');
      },
    },
  );

  // 7b. Dev-Only Spawn-Style Backtick (`) AI Prompt Console (localhost dev server only)
  const isLocalHost =
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname === '::1' ||
    window.location.hostname === '[::1]';

  let disposed = false;
  if (import.meta.env.DEV && isLocalHost) {
    void import('./dev/devTools.ts').then(({ DevTools }) => {
      if (disposed) return;
      devTools = new DevTools(app, {
        scene,
        camera,
        canvas: renderer.domElement,
        getEditableObjects: () => overworld.editableObjects,
        isWorldEditorActive: () => worldEditor.isActive(),
        onTeleport: (tx, tz) => {
          player.teleport(tx, tz);
          saveActiveCharacter();
        },
        onToggleFlyMode: () => {
          toggleFlyMode();
          return player.isFlyMode();
        },
        onToggleDevMode: () => {
          worldEditor.toggle();
        },
        onOpenChange: () => syncControlLocks(),
      });
    });
  }

  // 7c. Main Menu & Character Creation Flow (Shown on load over live 3D Idlewood)
  const enterWorldFromSave = (save: CharacterSaveData) => {
    sessionActive = false;
    activeCharacterId = save.id;
    activeCharacterName = save.name;
    activeCharacterCreatedAt = save.createdAt;
    activeCoins = save.coins;

    player.applyAppearance(save.appearance);
    inventorySystem.loadState(save.inventory);
    hud.loadSkillsState(save.skills);
    questSystem.loadState(save.quests);

    // Sync equipment bonuses first, then restore exact persisted HP/STA/MP values
    combatSystem.syncEquipment(inventorySystem.equipment, player.vitals);
    player.vitals.hp = THREE.MathUtils.clamp(save.vitals.hp, 1, player.vitals.maxHp);
    player.vitals.stamina = THREE.MathUtils.clamp(save.vitals.stamina, 0, player.vitals.maxStamina);
    player.vitals.mana = THREE.MathUtils.clamp(save.vitals.mana, 0, player.vitals.maxMana);

    player.setMenuPreviewMode('none');
    player.setPositionAndYaw(save.position.x, save.position.y, save.position.z, save.facingYaw);

    hud.setCharacterInfo(activeCharacterName, activeCoins);
    hud.updateQuestTracker(questSystem.getTrackerView());
    pauseMenu.setCharacterName(activeCharacterName);
    hud.setHudVisible(true);

    sessionActive = true;
    saveActiveCharacter();
    syncControlLocks();

    hud.addLog(
      `Welcome back to ${worldLayout.meta.name}, ${activeCharacterName}!${
        initialLoad.fromDraft ? ' (Loaded saved Dev draft.)' : ''
      }`,
      'zone',
    );
    hud.addLog(
      `Combat: Left Click to swing (${combatSystem.getLoadout().attackWeapon.itemName}), hold RMB or [${keybindManager.getLabel('block')}] to block & timed-parry.`,
      'info',
    );
  };

  const enterWorldNewCharacter = (name: string, appearance: CharacterAppearance) => {
    sessionActive = false;
    activeCharacterId = makeCharacterId(name);
    activeCharacterName = name;
    activeCharacterCreatedAt = Date.now();
    activeCoins = 0;

    player.applyAppearance(appearance);
    inventorySystem.resetToDefault();
    hud.resetSkills();
    combatSystem.syncEquipment(inventorySystem.equipment, player.vitals);
    player.restoreAllVitals();

    // Pick a spread spawn point across the Idlewood Inn Great Room rug (from worldLayout.json)
    // with slight jitter so multiple characters spawning at once never stack on top of each other.
    const innInterior = worldLayout.interiors.inn_room_01;
    const spawnPool =
      innInterior?.spawnPoints && innInterior.spawnPoints.length > 0
        ? innInterior.spawnPoints
        : [
            innInterior?.spawnPoint ?? {
              x: -14.8,
              y: 0.05,
              z: -13.8,
              facing: 'south' as const,
            },
          ];
    const existingCount = listSavedCharacters().length;
    const chosen = spawnPool[existingCount % spawnPool.length];
    const jitterX = (Math.random() - 0.5) * 0.45;
    const jitterZ = (Math.random() - 0.5) * 0.45;
    const spawnX = Number((chosen.x + jitterX).toFixed(3));
    const spawnZ = Number((chosen.z + jitterZ).toFixed(3));
    const floorY = Math.max(chosen.y, getWalkableHeight(spawnX, spawnZ, worldLayout));

    player.setMenuPreviewMode('none');
    player.setPositionAndYaw(spawnX, floorY, spawnZ, facingToYaw(chosen.facing));

    hud.setCharacterInfo(activeCharacterName, activeCoins);
    pauseMenu.setCharacterName(activeCharacterName);
    hud.setHudVisible(true);

    sessionActive = true;
    questSystem.startNewCharacterQuests();
    hud.updateQuestTracker(questSystem.getTrackerView());
    saveActiveCharacter();
    syncControlLocks();

    hud.addLog(
      `Welcome to ${worldLayout.meta.name}, ${activeCharacterName}! You awaken in the Idlewood Inn Great Room.`,
      'zone',
    );
    hud.addLog(
      `Press [${keybindManager.getLabel('interact')}] to talk & open doors, [${keybindManager.getLabel('inventory')}] for Inventory, Left Click to swing, RMB or [${keybindManager.getLabel('block')}] to block.`,
      'info',
    );
  };

  // Dedicated isolated 3D Studio for Character Creation (completely separated from world scene)
  const characterStudio = new CharacterCreatorStudio(window.innerWidth / window.innerHeight);

  // ESC Pause Menu (Resume, Respawn at Inn, Logout / Switch Character)
  pauseMenu = new PauseMenuModal(app, {
    onResume: () => {
      syncControlLocks();
    },
    onRespawnAtInn: () => {
      if (!sessionActive) return;
      const innSp = worldLayout.interiors.inn_room_01?.spawnPoint ?? {
        x: -14.8,
        y: 0.05,
        z: -13.8,
        facing: 'south' as const,
      };
      const floorY = Math.max(innSp.y, getWalkableHeight(innSp.x, innSp.z, worldLayout));
      player.setPositionAndYaw(innSp.x, floorY, innSp.z, facingToYaw(innSp.facing));
      player.restoreAllVitals();
      saveActiveCharacter();
      hud.addLog('Returned safely to the Idlewood Inn Great Room. Vitals restored!', 'rest');
      syncControlLocks();
    },
    onLogout: () => {
      saveActiveCharacter();
      inventoryPanel.close();
      hud.setSkillsOpen(false);
      dialogueModal.close();
      if (worldEditor.isActive()) {
        worldEditor.setActive(false);
      }
      if (player.isFlyMode()) {
        player.setFlyMode(false);
        devPanel.setFlyMode(false);
      }
      sessionActive = false;
      activeCharacterId = null;
      lastZoneId = '';
      hud.setHudVisible(false);
      player.setMenuPreviewMode('title');
      mainMenu.open(listSavedCharacters());
      syncControlLocks();
    },
    onVisibilityChange: () => syncControlLocks(),
  });

  const savedCharacters = listSavedCharacters();
  player.setMenuPreviewMode('title');
  mainMenu = new MainMenuModal(app, savedCharacters, {
    onModeChange: (mode) => {
      player.setMenuPreviewMode(mode);
      syncControlLocks();
    },
    onAppearancePreview: (appearance) => {
      characterStudio.setAppearance(appearance);
      player.applyAppearance(appearance);
    },
    onRotatePreview: (deltaRad) => {
      characterStudio.rotateBy(deltaRad);
    },
    onSetPreviewYaw: (yawRad) => {
      characterStudio.setTargetYaw(yawRad);
    },
    onContinueCharacter: (save) => enterWorldFromSave(save),
    onCreateCharacter: (name, appearance) => enterWorldNewCharacter(name, appearance),
  });
  syncControlLocks();

  // Periodic auto-save (every 15s) and save on page unload
  const autoSaveTimer = window.setInterval(() => {
    saveActiveCharacter();
  }, 15_000);
  const onBeforeUnload = () => {
    saveActiveCharacter();
  };
  window.addEventListener('beforeunload', onBeforeUnload);

  // 8. Centralized keyboard shortcuts driven by keybindManager
  const onGlobalKeyDown = (e: KeyboardEvent) => {
    if (mainMenu.isOpen()) return;
    if (dialogueModal.isOpen()) return;
    if (devPanel.isListeningForKeybind()) return;
    if (hud.chatLog.isInputFocused()) return;
    if (e.repeat) return;

    if (e.code === 'Backquote' && devTools) {
      e.preventDefault();
      devTools.toggle();
      return;
    }

    if (devTools?.isOpen()) {
      if (e.code === 'Escape') {
        e.preventDefault();
        devTools.setOpen(false);
      }
      return;
    }

    if (e.code === 'Escape') {
      if (pauseMenu.isOpen()) {
        pauseMenu.close();
      } else if (worldEditor.isPlacing()) {
        worldEditor.cancelPlacement();
      } else if (inventoryPanel.isOpen()) {
        inventoryPanel.close();
      } else if (hud.isSkillsOpen()) {
        hud.setSkillsOpen(false);
      } else if (worldEditor.isActive() && worldEditor.hasSelection()) {
        worldEditor.clearSelection();
      } else if (worldEditor.isActive()) {
        worldEditor.setActive(false);
      } else if (sessionActive) {
        pauseMenu.show();
      }
      return;
    }

    if (pauseMenu.isOpen()) return;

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

    if (worldEditor.isActive() && !inventoryPanel.isOpen() && !hud.isSkillsOpen()) {
      if (e.code === 'Delete') {
        e.preventDefault();
        worldEditor.deleteSelected();
        return;
      }
      if (worldEditor.isPlacingModular()) {
        if (e.code === 'KeyR' || e.code === 'KeyE') {
          e.preventDefault();
          worldEditor.rotatePlacement(Math.PI / 2);
          return;
        }
        if (e.code === 'KeyQ') {
          e.preventDefault();
          worldEditor.rotatePlacement(-Math.PI / 2);
          return;
        }
        if (e.code === 'ArrowUp' || e.code === 'PageUp') {
          e.preventDefault();
          worldEditor.adjustModularHeight(1);
          return;
        }
        if (e.code === 'ArrowDown' || e.code === 'PageDown') {
          e.preventDefault();
          worldEditor.adjustModularHeight(-1);
          return;
        }
      }
      if (e.code === 'KeyR') {
        if (worldEditor.isPlacing()) {
          worldEditor.rotatePlacement(Math.PI / 12);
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

  // 9. Main animation loop
  const clock = new THREE.Clock();
  const sunOffset = new THREE.Vector3(42, 64, 32);
  let rafId = 0;

  const animate = () => {
    rafId = requestAnimationFrame(animate);

    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;

    // While inside Character Creation, render ONLY the isolated well-lit Character Studio scene
    if (mainMenu.isOpen() && mainMenu.getMode() === 'create') {
      characterStudio.update(dt, window.innerWidth / window.innerHeight);
      characterStudio.render(renderer);
      return;
    }

    player.update(
      dt,
      camera,
      overworld.colliders,
      overworld.cameraOccluders,
      combatSystem,
      overworld.enemies,
    );
    const combatAllowed =
      sessionActive &&
      !mainMenu.isOpen() &&
      !pauseMenu.isOpen() &&
      !dialogueModal.isOpen() &&
      !worldEditor.isActive() &&
      !player.isFlyMode() &&
      !(devTools?.isOpen() ?? false);
    const playerFacingYaw =
      typeof player.getFacingYaw === 'function'
        ? player.getFacingYaw()
        : player.rig.root.rotation.y;
    combatSystem.update(
      dt,
      elapsed,
      player.position,
      playerFacingYaw,
      player.vitals,
      overworld.enemies,
      worldLayout,
      camera,
      combatAllowed,
    );
    overworld.update(dt, elapsed, player.position);
    worldEditor.update(elapsed);
    devTools?.update(elapsed);

    sunLight.position.set(
      player.position.x + sunOffset.x,
      sunOffset.y,
      player.position.z + sunOffset.z,
    );
    sunLight.target.position.set(player.position.x, 0, player.position.z);

    if (sessionActive) {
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
        mainMenu.isOpen() ||
        pauseMenu.isOpen() ||
        dialogueModal.isOpen() ||
        (devTools?.isOpen() ?? false) ||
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
    }

    renderer.render(scene, camera);
  };

  animate();

  // Clean HMR disposal so stale module instances can never persist across Vite hot reloads
  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      disposed = true;
      saveActiveCharacter();
      window.clearInterval(autoSaveTimer);
      window.removeEventListener('beforeunload', onBeforeUnload);
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onGlobalKeyDown);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('resize', onResize);
      dialogueModal.dispose();
      pauseMenu.dispose();
      mainMenu.dispose();
      characterStudio.dispose();
      devTools?.dispose();
      devTools = null;
      unsubscribeEquipment();
      combatSystem.dispose();
      player.dispose();
      overworld.dispose();
      renderer.dispose();
      app.innerHTML = '';
    });
  }
}

main();
