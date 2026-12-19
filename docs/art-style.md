# Idlewood Visual Art Style Guide

This document is the canonical visual reference for all procedural Three.js geometry, CanvasTexture PBR materials, characters, and imported `.glb` decor assets in **Idlewood**.

---

## 1. Core Silhouette & Modeling Principles

Idlewood uses a **chunky, faceted low-poly medieval fantasy** aesthetic inspired by handcrafted timber-and-iron tavern props (`public/models/decor/stuff.glb`):

- **Chunky Faceted Rounds**: Cylindrical and circular forms (barrels, shields, tankards, chandeliers, posts, tree trunks) use **8–12 sides** so facets catch warm daylight cleanly without looking smooth or hyper-modern.
- **Thick Beveled Rims & Frames**: Door lintels, window sills, tabletops, barrel chimes, crates, and shield rims should feel thick, weighty, and readable from third-person distance—avoid paper-thin planes.
- **Oversized 3D Rivets & Bolts**: Metal straps, door hinges, barrel hoops, crate corners, and signpost brackets feature visible 3D faceted bolt heads/rivets along their bands rather than relying solely on painted dots.
- **Visible Plank Seams**: Doors, floors, barrels, crates, benches, and fences show bold vertical or horizontal plank grooves and dark grain seams.
- **Matte, Weathered Surface Finish**: Every surface uses mottled, weathered matte PBR textures (albedo + bump + roughness maps). **Zero shiny plastic, zero mirror-like chrome, zero flat untextured solid colors.**

---

## 2. Canonical Color Palette

| Material Role | Base Hex | Secondary / Accent Hex | Usage Notes |
|---|---|---|---|
| **Warm Oak Wood** | `#7E4C28` | `#5A3318` (grain, plank seams, deep bevels) | Timber beams, doors, plank floors, furniture, fences, barrel staves, tool/weapon handles |
| **Dark Rusted Iron** | `#4A3F38` | `#6E5544` (mottled rust patches) | Lantern cages, wall sconces, chandeliers, standing torches, forge tools, aged hinge plates |
| **Cool Forged Iron / Bands** | `#666970` | `#8A8D93` (rivet & edge highlights) | Barrel hoops, crate brackets, shield rims, strap hinges, anvil, sword/hatchet blades |
| **Burlap / Linen** | `#9E937C` | `#C9C0A8` (woven fill & light weft) | Grain sacks, bandages, aprons, bed linens, curtains, banners, tunic accents |
| **Beeswax** | `#D8C798` | `#EFE3BE` (warm melted top) | Tavern candles, chandelier/sconce tapers, interior lantern candles |

Supporting environmental tones (terrain, lime plaster `#E5D9C0`, golden thatch `#BA9546`, mossy quarry granite `#7D7C75`) are harmonized in warm, earthy daylight saturation so imported props and procedural architecture blend seamlessly.

---

## 3. PBR Material Targets

All procedural `MeshStandardMaterial` instances and imported `.glb` materials adhere to these roughness/metalness ranges:

| Surface Category | Roughness | Metalness | Notes |
|---|---|---|---|
| **Wood (Oak, Planks, Bark)** | `0.78 – 0.90` | `0.0` | Bold plank grooves in albedo & bump; subtle dark knots & grain variation |
| **Iron (Forged & Rusted)** | `0.55 – 0.75` | `0.65 – 0.80` | Mottled rust + hammered dimples; highlights on rivets (`#8A8D93`) stay weathered, never chrome |
| **Cloth, Burlap & Thatch** | `0.90 – 0.98` | `0.0` | Heavily textured matte weave or bundled straw courses; zero specular glare |
| **Stone & Lime Plaster** | `0.90 – 0.96` | `0.0 – 0.04` | Rough-hewn mortar seams and trowel grain |
| **Beeswax** | `0.78 – 0.85` | `0.0` | Soft matte wax sheen paired with warm amber flame glow |
| **Window Glass** | `0.12 – 0.20` | `0.05` | Translucent see-through `MeshPhysicalMaterial` (`opacity ~0.34`) inside recessed oak muntin frames |

---

## 4. Scale, Proportions & Decor `.glb` Integration

- **Player-Proportioned Architecture**: Measured directly from the player rig (`H ≈ 1.86 m`, capsule radius `R = 0.42 m`):
  - Doorways: `~1.48× H` tall (`~2.75 m`) × `~2.75×` player width (`~2.31 m`)
  - Interior ceilings: `~2.25× H` (`~4.19 m–4.54 m`) for comfortable third-person camera clearance
- **Decor Pipeline (`public/models/decor/`)**:
  - Loaded via `GLTFLoader` in `src/world/decorLoader.ts` and exposed directly in the Dev Menu **Build** tab.
  - Supports both multi-prop packs (`public/models/decor/stuff.glb`, exposing Wall Shield, Six-Candle Chandelier, Wall Sconce, Grain Sack, Wooden Tankard, and Tapped Barrel) and any standalone `.glb` files dropped into `public/models/decor/`.
  - **Normalization Rules**:
    1. Measure raw `THREE.Box3` of the loaded model/sub-node.
    2. Scale uniformly to its player-height-relative target height (e.g., Tankard `~0.12× H`, Grain Sack `~0.44× H`, Tapped Barrel `~0.68× H`, Chandelier `~0.75× H`).
    3. Center horizontally (`X` and `Z`) and shift vertically so `box.min.y === 0` (**zero floating** on terrain, Inn floors, tables, or bar counters).
    4. Enable `castShadow` and `receiveShadow`, and enforce matte PBR roughness floors (`>= 0.78` on non-metallic surfaces) so imported decor never appears glossy plastic.
    5. Persist placed decor in `worldLayout.json` (`props[]`) with `{ id, prefab, x, y?, z, rotationY, glbPath? }`.
