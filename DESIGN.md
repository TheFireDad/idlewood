# Idlewood — Master Design & Agent Start Document (`DESIGN.md`)

> Single source of truth for `agy` and local/headless dev runs. Read this alongside [`docs/art-style.md`](docs/art-style.md) and [`world/worldLayout.json`](world/worldLayout.json) before any world edit, building pass, bug fix, or feature build.

## 1. High Concept & Tech Stack
- **Title:** Idlewood
- **Genre:** 3D Medieval Fantasy Low-Poly RPG Overworld
- **Stack:** Three.js (`three`), Vite (`vite`), TypeScript (`tsc && vite build`), procedural `CanvasTexture` PBR materials, and `GLTFLoader` `.glb` decor assets.
- **Core Loop:** Explore the seamless walk-in medieval village of Idlewood, gather/craft across distinct zones (Inn, Blacksmith, Apothecary, Tailor, Leatherworker, Farmstead, Lake Dock, Western Grove, North Quarry, South Outskirts), manage equipment/backpack/chest inventory, and iterate live with the built-in Dev / World Editor (`F1`).

## 2. Single Source of Truth: `world/worldLayout.json`
- **All world placement is data-driven** from [`world/worldLayout.json`](world/worldLayout.json) (loaded via `src/world/layoutLoader.ts`, with optional in-browser `localStorage` draft overrides from the Dev / World Editor).
- **World Bounds:** `250 m × 250 m` meadows biome (`minX: -125`, `maxX: 125`, `minZ: -125`, `maxZ: 125`), player spawn at `{ x: 0, y: 0, z: 10, facing: "north" }`.
- **Schema Sections:**
  - `meta`: World name, biome, dimensions, bounds, spawn point.
  - `terrain`: `paths[]` (Catmull-Rom road ribbons with width & control points) and `lake` (Idlewood Lake + wooden dock).
  - `zones[]`: Named zones (`crossroads_hub`, `farm_and_pasture`, `fishermans_dock`, `meadow_grove`, `rocky_outcrop`, `hunting_meadow`) containing `landmarks[]`, `resources[]`, and `spawns[]`.
  - `interiors`: Walk-in/rented interior metadata (`inn_room_01` with bed & storage chest interactables).
  - `props[]`: Persisted placed props & `.glb` decor (`{ id, prefab, x, y?, z, rotationY, glbPath? }`).
- **Rule:** Never hardcode rogue landmark or prop coordinates in TypeScript when they belong in `world/worldLayout.json`. Never overwrite `world/worldLayout.json` without an explicit layout task.

## 3. Visual Art Style (`docs/art-style.md`)
All geometry, procedural PBR textures, characters, and imported `.glb` assets must strictly follow [`docs/art-style.md`](docs/art-style.md):
- **Chunky Faceted Low-Poly Medieval PBR:** 8–12 sided cylindrical forms, thick beveled rims/frames/lintels, oversized 3D faceted rivets & bolt heads on iron straps/hinges/hoops, visible plank seams.
- **Matte, Weathered Surface Finish:** Every surface uses mottled PBR maps (`map` + `bumpMap` + `roughnessMap`) from `src/world/textures.ts`. Zero shiny plastic, zero mirror chrome, zero flat untextured solid colors.
- **Canonical Palette:** Warm Oak Wood (`#7E4C28` / `#5A3318`), Dark Rusted Iron (`#4A3F38` / `#6E5544`), Cool Forged Iron (`#666970` / `#8A8D93`), Burlap/Linen (`#9E937C` / `#C9C0A8`), Beeswax (`#D8C798` / `#EFE3BE`), lime plaster (`#E5D9C0`), thatch (`#BA9546`), quarry granite (`#7D7C75`).
- **PBR Targets:** Wood roughness `0.78–0.90` (metalness `0.0`), Iron roughness `0.55–0.75` (metalness `0.65–0.80`), Cloth/Burlap/Thatch `0.90–0.98`, Stone/Plaster `0.90–0.96`.
- **`.glb` Decor Normalization (`src/world/decorLoader.ts`):** Measure `THREE.Box3`, scale uniformly to player-relative height, center X/Z, shift Y so `box.min.y === 0` (zero floating), enable cast/receive shadows, and enforce matte roughness floors (`>= 0.78` on non-metallic surfaces).

## 4. 2.0m × 2.0m Modular Building Grid & Proportions
- **Modular Grid Standard:** All new or refactored medieval building assemblies (walls, door frames, window bays, floor tiles, timber posts, roof spans, interior partitions) snap to a **`2.0 m × 2.0 m` horizontal modular grid** so walls, corners, trusses, colliders, and interior furnishings align cleanly with zero gaps or Z-fighting.
- **Player-Proportioned Metrics (`src/world/assets.ts`):**
  - Player rig height `H ≈ 1.86 m`, capsule radius `R = 0.42 m`.
  - Doorways: `~1.48× H` tall (`~2.75 m`) × `~2.75×` player width (`~2.31 m`), framed on module boundaries with thick oak lintels and hinged doors.
  - Interior ceilings: `~2.25× H` (`~4.19 m–4.54 m`) for unobstructed third-person camera clearance.
- **Seamless Walk-In Interiors:** Buildings support walk-in exploration with matched box colliders, hinged doors, recessed translucent window glass (`MeshPhysicalMaterial`), and grounded interior furniture/decor.

## 5. Controls & Core Gameplay Systems
- **Movement & Camera (`src/player/playerController.ts`, `src/systems/keybindManager.ts`):**
  - `WASD` move, `Shift` sprint, `Space` jump, `E` interact, `I` (or `Tab`) inventory, `K` skills panel, `Enter` focus chat, `F1` toggle Dev / World Editor.
  - All controls are rebindable via `keybindManager` (`idlewood_keybinds_v1` in `localStorage`).
- **Inventory (`src/systems/inventorySystem.ts`, `src/ui/inventoryPanel.ts`):** 11 equipment slots, 24 backpack slots, and 16 Inn storage chest slots with drag-and-drop.
- **Dev / World Editor (`src/editor/worldEditor.ts`, `src/ui/devPanel.ts`):**
  - `Edit` tab: Move (`G`) / Rotate (`R`) gizmo, No-Clip Fly Mode, Catmull-Rom road point split/extend/delete, `worldLayout.json` copy/download/reset.
  - `Build` tab: Ground-snapped placement for `.glb` decor (`public/models/decor/`) and procedural world prefabs (`src/world/prefabs.ts`).
  - `Hotkeys` tab: Live keybind remapping & reset.

## 6. Key Project Files
- `src/main.ts` — Renderer, daylight lighting rig, scene setup, game loop, HUD/Inventory/Editor wiring.
- `src/world/overworldBuilder.ts` — Builds the entire overworld strictly from `world/worldLayout.json`.
- `src/world/assets.ts` — Player rig, NPCs, creatures, modular landmark buildings, dock, resources.
- `src/world/textures.ts` — Procedural `CanvasTexture` PBR material library (`getPbrMaterials()`).
- `src/world/prefabs.ts` — Placeable world prefabs catalog & geometry builders.
- `src/world/decorLoader.ts` — `GLTFLoader` pipeline and `Box3` grounding for `public/models/decor/`.
- `src/world/terrain.ts` — Heightmap, Catmull-Rom road ribbons, lake water, zone lookup.
- `src/world/grassSystem.ts` — Instanced meadow grass field.
- `src/world/layoutLoader.ts` & `src/world/types.ts` — `world/worldLayout.json` loader, draft storage, and TypeScript schema.
- `src/player/playerController.ts` — Third-person camera, pointer lock, WASD/sprint/jump, capsule collision, fly mode.
- `src/editor/worldEditor.ts` — Interactive 3D world editor, raycast selection, gizmos, road & prop placement.
- `src/systems/` — `interactionSystem.ts`, `inventorySystem.ts`, `keybindManager.ts`, `types.ts`.
- `src/ui/` — `hud.ts`, `devPanel.ts`, `inventoryPanel.ts`, `chatLogPanel.ts`.

## 7. Agent Coding Guardrails & Verification
- **Build Verification Required:** Every code change MUST pass `npm run build` (`tsc && vite build`) cleanly with zero TypeScript or bundler errors.
- **Preserve Strict TypeScript Rules:** `tsconfig.json` enforces `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`, `erasableSyntaxOnly`, and `allowImportingTsExtensions` (keep `.ts` extensions on relative imports inside `src/`).
- **Dev-Only Isolation:** Keep Vite prompt/quota/upload middleware (`vite.config.ts`, `devPromptRouter.ts`, `devQuota.ts`) strictly behind `apply: 'serve'` and localhost-only checks so nothing leaks into production builds.
- **Safety:** Never break Vite HMR on port `5173`. After each change, briefly summarize what changed, confirm `npm run build` passed, and note how to verify in-game.
