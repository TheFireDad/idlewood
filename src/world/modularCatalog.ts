export type ModularCategoryId = 'walls' | 'floors' | 'roofs' | 'doors_windows' | 'stairs' | 'props';

export interface ModularCategoryMeta {
  id: ModularCategoryId;
  label: string;
  icon: string;
}

export interface ModularAssetEntry {
  id: string;
  label: string;
  category: ModularCategoryId;
  assetPath: string;
  /** Measured Box3 dimensions [widthX, heightY, depthZ] in meters */
  size: readonly [number, number, number];
  /** Measured Box3 minimum corner [minX, minY, minZ] relative to native glTF pivot */
  min: readonly [number, number, number];
  /** Pivot origin summary (X/Y/Z: center | bottom | min | offset) */
  pivot: string;
}

/** Primary horizontal grid snap detected from Floor_* (2.0x2.0m) & Wall_* (2.0m wide) pieces. */
export const MODULAR_GRID_SIZE = 2.0;
/** Primary vertical story height detected from Wall_* (3.0m) & Stair_Interior_* (3.0m) pieces. */
export const MODULAR_STORY_HEIGHT = 3.0;

export const MODULAR_CATEGORIES: readonly ModularCategoryMeta[] = [
  { id: 'walls', label: 'Walls', icon: '🧱' },
  { id: 'floors', label: 'Floors', icon: '🪵' },
  { id: 'roofs', label: 'Roofs', icon: '🏠' },
  { id: 'doors_windows', label: 'Doors/Win', icon: '🚪' },
  { id: 'stairs', label: 'Stairs', icon: '🪜' },
  { id: 'props', label: 'Props', icon: '📦' },
];

/** Auto-scanned catalog of all .gltf/.glb modular pieces in public/models/modular/ */
export const MODULAR_CATALOG: readonly ModularAssetEntry[] = [
  {
    "id": "Balcony_Cross_Corner",
    "label": "Balcony Cross Corner",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Balcony_Cross_Corner.gltf",
    "size": [
      2.1,
      1.23,
      2.1
    ],
    "min": [
      -1,
      -0.11,
      -1.1
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Balcony_Cross_Straight",
    "label": "Balcony Cross Straight",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Balcony_Cross_Straight.gltf",
    "size": [
      2,
      1.23,
      0.21
    ],
    "min": [
      -1,
      -0.11,
      0.9
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Balcony_Simple_Corner",
    "label": "Balcony Simple Corner",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Balcony_Simple_Corner.gltf",
    "size": [
      2.1,
      1.23,
      2.1
    ],
    "min": [
      -1,
      -0.11,
      -1.1
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Balcony_Simple_Straight",
    "label": "Balcony Simple Straight",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Balcony_Simple_Straight.gltf",
    "size": [
      2,
      1.23,
      0.21
    ],
    "min": [
      -1,
      -0.11,
      0.9
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Corner_ExteriorWide_Brick",
    "label": "Corner Exterio ide Brick",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Corner_ExteriorWide_Brick.gltf",
    "size": [
      0.71,
      3.04,
      0.76
    ],
    "min": [
      -0.49,
      -0.02,
      -0.22
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "Corner_ExteriorWide_Wood",
    "label": "Corner Exterio ide Wood",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Corner_ExteriorWide_Wood.gltf",
    "size": [
      0.29,
      3,
      0.33
    ],
    "min": [
      -0.15,
      0,
      -0.17
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Corner_Exterior_Brick",
    "label": "Corner Exterior Brick",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Corner_Exterior_Brick.gltf",
    "size": [
      0.53,
      3.02,
      0.58
    ],
    "min": [
      -0.35,
      -0.01,
      -0.2
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "Corner_Exterior_TopDown",
    "label": "Corner Exterior To own",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Corner_Exterior_TopDown.gltf",
    "size": [
      0.09,
      2.47,
      0.09
    ],
    "min": [
      -0.09,
      0.65,
      0
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Corner_Exterior_TopOnly",
    "label": "Corner Exterior To nly",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Corner_Exterior_TopOnly.gltf",
    "size": [
      0.09,
      0.23,
      0.09
    ],
    "min": [
      -0.09,
      2.88,
      0
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Corner_Exterior_Wood",
    "label": "Corner Exterior Wood",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Corner_Exterior_Wood.gltf",
    "size": [
      0.21,
      3,
      0.24
    ],
    "min": [
      -0.11,
      0,
      -0.12
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Corner_Interior_Big",
    "label": "Corner Interior Big",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Corner_Interior_Big.gltf",
    "size": [
      0.33,
      3,
      0.37
    ],
    "min": [
      -0.01,
      0,
      -0.32
    ],
    "pivot": "min/bottom/offset"
  },
  {
    "id": "Corner_Interior_Small",
    "label": "Corner Interior Small",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Corner_Interior_Small.gltf",
    "size": [
      0.21,
      3,
      0.24
    ],
    "min": [
      0.19,
      0,
      -0.42
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "DoorFrame_Flat_Brick",
    "label": "Doo rame Flat Brick",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/DoorFrame_Flat_Brick.gltf",
    "size": [
      1.57,
      2.38,
      0.49
    ],
    "min": [
      -0.79,
      0,
      -0.3
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "DoorFrame_Flat_WoodDark",
    "label": "Doo rame Flat Woo ark",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/DoorFrame_Flat_WoodDark.gltf",
    "size": [
      1.57,
      2.31,
      0.39
    ],
    "min": [
      -0.79,
      -0.01,
      -0.24
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "DoorFrame_Round_Brick",
    "label": "Doo rame Round Brick",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/DoorFrame_Round_Brick.gltf",
    "size": [
      1.6,
      2.59,
      0.48
    ],
    "min": [
      -0.8,
      0,
      -0.3
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "DoorFrame_Round_WoodDark",
    "label": "Doo rame Round Woo ark",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/DoorFrame_Round_WoodDark.gltf",
    "size": [
      1.41,
      2.56,
      0.54
    ],
    "min": [
      -0.7,
      -0.01,
      -0.24
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Door_1_Flat",
    "label": "Door 1 Flat",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/Door_1_Flat.gltf",
    "size": [
      1.12,
      2.1,
      0.12
    ],
    "min": [
      -0.05,
      0.04,
      -0.06
    ],
    "pivot": "min/bottom/center"
  },
  {
    "id": "Door_1_Round",
    "label": "Door 1 Round",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/Door_1_Round.gltf",
    "size": [
      1.12,
      2.32,
      0.12
    ],
    "min": [
      -0.05,
      0.03,
      -0.06
    ],
    "pivot": "min/bottom/center"
  },
  {
    "id": "Door_2_Flat",
    "label": "Door 2 Flat",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/Door_2_Flat.gltf",
    "size": [
      1.11,
      2.1,
      0.26
    ],
    "min": [
      -0.04,
      0.04,
      -0.13
    ],
    "pivot": "min/bottom/center"
  },
  {
    "id": "Door_2_Round",
    "label": "Door 2 Round",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/Door_2_Round.gltf",
    "size": [
      1.12,
      2.33,
      0.26
    ],
    "min": [
      -0.04,
      0.03,
      -0.13
    ],
    "pivot": "min/bottom/center"
  },
  {
    "id": "Door_4_Flat",
    "label": "Door 4 Flat",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/Door_4_Flat.gltf",
    "size": [
      1.12,
      2.09,
      0.21
    ],
    "min": [
      -0.05,
      0.04,
      -0.12
    ],
    "pivot": "min/bottom/center"
  },
  {
    "id": "Door_4_Round",
    "label": "Door 4 Round",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/Door_4_Round.gltf",
    "size": [
      1.11,
      2.32,
      0.21
    ],
    "min": [
      -0.04,
      0.03,
      -0.12
    ],
    "pivot": "min/bottom/center"
  },
  {
    "id": "Door_8_Flat",
    "label": "Door 8 Flat",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/Door_8_Flat.gltf",
    "size": [
      1.12,
      2.1,
      0.2
    ],
    "min": [
      -0.05,
      0.04,
      -0.11
    ],
    "pivot": "min/bottom/center"
  },
  {
    "id": "Door_8_Round",
    "label": "Door 8 Round",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/Door_8_Round.gltf",
    "size": [
      1.15,
      2.32,
      0.2
    ],
    "min": [
      -0.06,
      0.03,
      -0.11
    ],
    "pivot": "min/bottom/center"
  },
  {
    "id": "Floor_Brick",
    "label": "Floor Brick",
    "category": "floors",
    "assetPath": "/models/modular/glTF/Floor_Brick.gltf",
    "size": [
      2,
      0.02,
      2
    ],
    "min": [
      -1,
      -0.01,
      -1
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Floor_RedBrick",
    "label": "Floor Re rick",
    "category": "floors",
    "assetPath": "/models/modular/glTF/Floor_RedBrick.gltf",
    "size": [
      2,
      0.02,
      2
    ],
    "min": [
      -1,
      -0.01,
      -1
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Floor_UnevenBrick",
    "label": "Floor Uneve rick",
    "category": "floors",
    "assetPath": "/models/modular/glTF/Floor_UnevenBrick.gltf",
    "size": [
      2,
      0.02,
      2
    ],
    "min": [
      -1,
      -0.01,
      -1
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Floor_WoodDark",
    "label": "Floor Woo ark",
    "category": "floors",
    "assetPath": "/models/modular/glTF/Floor_WoodDark.gltf",
    "size": [
      2,
      0.02,
      2
    ],
    "min": [
      -1,
      -0.01,
      -1
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Floor_WoodDark_Half1",
    "label": "Floor Woo ark Half1",
    "category": "floors",
    "assetPath": "/models/modular/glTF/Floor_WoodDark_Half1.gltf",
    "size": [
      1,
      0.02,
      2
    ],
    "min": [
      -1,
      -0.01,
      -1
    ],
    "pivot": "offset/bottom/center"
  },
  {
    "id": "Floor_WoodDark_Half2",
    "label": "Floor Woo ark Half2",
    "category": "floors",
    "assetPath": "/models/modular/glTF/Floor_WoodDark_Half2.gltf",
    "size": [
      1,
      0.02,
      2
    ],
    "min": [
      0,
      -0.01,
      -1
    ],
    "pivot": "min/bottom/center"
  },
  {
    "id": "Floor_WoodDark_Half3",
    "label": "Floor Woo ark Half3",
    "category": "floors",
    "assetPath": "/models/modular/glTF/Floor_WoodDark_Half3.gltf",
    "size": [
      2,
      0.02,
      1
    ],
    "min": [
      -1,
      -0.01,
      -1
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Floor_WoodDark_OverhangCorner",
    "label": "Floor Woo ark Overhan orner",
    "category": "floors",
    "assetPath": "/models/modular/glTF/Floor_WoodDark_OverhangCorner.gltf",
    "size": [
      1,
      0.02,
      1.76
    ],
    "min": [
      -1,
      -0.01,
      -0.76
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "Floor_WoodDark_OverhangCorner2",
    "label": "Floor Woo ark Overhan orner2",
    "category": "floors",
    "assetPath": "/models/modular/glTF/Floor_WoodDark_OverhangCorner2.gltf",
    "size": [
      0.96,
      0.02,
      1.75
    ],
    "min": [
      -1,
      -0.01,
      -0.75
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "Floor_WoodLight",
    "label": "Floor Woo ight",
    "category": "floors",
    "assetPath": "/models/modular/glTF/Floor_WoodLight.gltf",
    "size": [
      2,
      0.02,
      2
    ],
    "min": [
      -1,
      -0.01,
      -1
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Floor_WoodLight_OverhangCorner",
    "label": "Floor Woo ight Overhan orner",
    "category": "floors",
    "assetPath": "/models/modular/glTF/Floor_WoodLight_OverhangCorner.gltf",
    "size": [
      1,
      0.02,
      1.76
    ],
    "min": [
      -1,
      -0.01,
      -0.76
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "Floor_WoodLight_OverhangCorner2",
    "label": "Floor Woo ight Overhan orner2",
    "category": "floors",
    "assetPath": "/models/modular/glTF/Floor_WoodLight_OverhangCorner2.gltf",
    "size": [
      0.96,
      0.02,
      1.75
    ],
    "min": [
      -1,
      -0.01,
      -0.75
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "HoleCover_90Angle",
    "label": "Hol over 90Angle",
    "category": "walls",
    "assetPath": "/models/modular/glTF/HoleCover_90Angle.gltf",
    "size": [
      2.12,
      0.21,
      2.12
    ],
    "min": [
      -1,
      -0.11,
      -1.12
    ],
    "pivot": "center/center/center"
  },
  {
    "id": "HoleCover_90Half",
    "label": "Hol over 90Half",
    "category": "walls",
    "assetPath": "/models/modular/glTF/HoleCover_90Half.gltf",
    "size": [
      1.12,
      0.21,
      1.12
    ],
    "min": [
      0,
      -0.11,
      -1.12
    ],
    "pivot": "min/center/offset"
  },
  {
    "id": "HoleCover_90Stairs",
    "label": "Hol over 90Stairs",
    "category": "walls",
    "assetPath": "/models/modular/glTF/HoleCover_90Stairs.gltf",
    "size": [
      0.32,
      0.21,
      2.12
    ],
    "min": [
      0.8,
      -0.11,
      -1.12
    ],
    "pivot": "offset/center/center"
  },
  {
    "id": "HoleCover_Straight",
    "label": "Hol over Straight",
    "category": "walls",
    "assetPath": "/models/modular/glTF/HoleCover_Straight.gltf",
    "size": [
      2,
      0.21,
      0.24
    ],
    "min": [
      -1,
      -0.11,
      -1.12
    ],
    "pivot": "center/center/offset"
  },
  {
    "id": "HoleCover_StraightHalf",
    "label": "Hol over Straigh alf",
    "category": "walls",
    "assetPath": "/models/modular/glTF/HoleCover_StraightHalf.gltf",
    "size": [
      1,
      0.21,
      0.24
    ],
    "min": [
      -0.5,
      -0.11,
      -1.12
    ],
    "pivot": "center/center/offset"
  },
  {
    "id": "Overhang_Plaster_Corner",
    "label": "Overhang Plaster Corner",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Overhang_Plaster_Corner.gltf",
    "size": [
      3.1,
      3.12,
      3.1
    ],
    "min": [
      -2,
      0,
      -1.1
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "Overhang_Plaster_Corner_Front",
    "label": "Overhang Plaster Corner Front",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Overhang_Plaster_Corner_Front.gltf",
    "size": [
      3.12,
      3.14,
      3.12
    ],
    "min": [
      -2,
      -0.02,
      -1.12
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "Overhang_Plaster_Long",
    "label": "Overhang Plaster Long",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Overhang_Plaster_Long.gltf",
    "size": [
      2,
      3.03,
      2.2
    ],
    "min": [
      -1,
      0,
      -0.2
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Overhang_Plaster_Short",
    "label": "Overhang Plaster Short",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Overhang_Plaster_Short.gltf",
    "size": [
      2,
      3.12,
      1.32
    ],
    "min": [
      -1,
      0,
      -0.2
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Overhang_RoofIncline_Plaster",
    "label": "Overhang Roo ncline Plaster",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Overhang_RoofIncline_Plaster.gltf",
    "size": [
      2,
      0.27,
      1.43
    ],
    "min": [
      -1,
      -0.32,
      -1.02
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Overhang_RoofIncline_UnevenBricks",
    "label": "Overhang Roo ncline Uneve ricks",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Overhang_RoofIncline_UnevenBricks.gltf",
    "size": [
      2,
      0.27,
      1.43
    ],
    "min": [
      -1,
      -0.32,
      -1.02
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Overhang_Roof_Plaster",
    "label": "Overhang Roof Plaster",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Overhang_Roof_Plaster.gltf",
    "size": [
      2,
      0.27,
      2.02
    ],
    "min": [
      -1,
      -0.32,
      -1.02
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Overhang_Roof_UnevenBricks",
    "label": "Overhang Roof Uneve ricks",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Overhang_Roof_UnevenBricks.gltf",
    "size": [
      2,
      0.27,
      2.02
    ],
    "min": [
      -1,
      -0.32,
      -1.02
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Overhang_Side_Plaster_Long_L",
    "label": "Overhang Side Plaster Long L",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Overhang_Side_Plaster_Long_L.gltf",
    "size": [
      0.48,
      6.12,
      2.31
    ],
    "min": [
      -1.17,
      0,
      -0.31
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "Overhang_Side_Plaster_Long_R",
    "label": "Overhang Side Plaster Long R",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Overhang_Side_Plaster_Long_R.gltf",
    "size": [
      0.48,
      6.12,
      2.31
    ],
    "min": [
      0.69,
      0,
      -0.31
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "Overhang_Side_Plaster_Short_L",
    "label": "Overhang Side Plaster Short L",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Overhang_Side_Plaster_Short_L.gltf",
    "size": [
      0.48,
      6.12,
      1.44
    ],
    "min": [
      -1.17,
      0,
      -0.31
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "Overhang_Side_Plaster_Short_R",
    "label": "Overhang Side Plaster Short R",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Overhang_Side_Plaster_Short_R.gltf",
    "size": [
      0.48,
      6.12,
      1.44
    ],
    "min": [
      0.69,
      0,
      -0.31
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "Overhang_Side_UnevenBrick_Long_L",
    "label": "Overhang Side Uneve rick Long L",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Overhang_Side_UnevenBrick_Long_L.gltf",
    "size": [
      0.48,
      6.12,
      2.31
    ],
    "min": [
      -1.17,
      0,
      -0.31
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "Overhang_Side_UnevenBrick_Long_R",
    "label": "Overhang Side Uneve rick Long R",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Overhang_Side_UnevenBrick_Long_R.gltf",
    "size": [
      0.48,
      6.12,
      2.31
    ],
    "min": [
      0.69,
      0,
      -0.31
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "Overhang_Side_UnevenBrick_Short_L",
    "label": "Overhang Side Uneve rick Short L",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Overhang_Side_UnevenBrick_Short_L.gltf",
    "size": [
      0.48,
      6.12,
      1.44
    ],
    "min": [
      -1.17,
      0,
      -0.31
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "Overhang_Side_UnevenBrick_Short_R",
    "label": "Overhang Side Uneve rick Short R",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Overhang_Side_UnevenBrick_Short_R.gltf",
    "size": [
      0.48,
      6.12,
      1.44
    ],
    "min": [
      0.69,
      0,
      -0.31
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "Overhang_UnevenBrick_Corner",
    "label": "Overhang Uneve rick Corner",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Overhang_UnevenBrick_Corner.gltf",
    "size": [
      3.1,
      3.12,
      3.1
    ],
    "min": [
      -2,
      0,
      -1.1
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "Overhang_UnevenBrick_Corner_Front",
    "label": "Overhang Uneve rick Corner Front",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Overhang_UnevenBrick_Corner_Front.gltf",
    "size": [
      3.12,
      3.12,
      3.12
    ],
    "min": [
      -2,
      0,
      -1.12
    ],
    "pivot": "offset/bottom/offset"
  },
  {
    "id": "Overhang_UnevenBrick_Long",
    "label": "Overhang Uneve rick Long",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Overhang_UnevenBrick_Long.gltf",
    "size": [
      2,
      3.03,
      2.2
    ],
    "min": [
      -1,
      0,
      -0.2
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Overhang_UnevenBrick_Short",
    "label": "Overhang Uneve rick Short",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Overhang_UnevenBrick_Short.gltf",
    "size": [
      2,
      3.12,
      1.32
    ],
    "min": [
      -1,
      0,
      -0.2
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Prop_Brick1",
    "label": "Prop Brick1",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_Brick1.gltf",
    "size": [
      0.35,
      0.21,
      0.25
    ],
    "min": [
      -0.17,
      -0.11,
      -0.13
    ],
    "pivot": "center/center/center"
  },
  {
    "id": "Prop_Brick2",
    "label": "Prop Brick2",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_Brick2.gltf",
    "size": [
      0.4,
      0.24,
      0.22
    ],
    "min": [
      -0.19,
      -0.11,
      -0.11
    ],
    "pivot": "center/center/center"
  },
  {
    "id": "Prop_Brick3",
    "label": "Prop Brick3",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_Brick3.gltf",
    "size": [
      0.38,
      0.25,
      0.22
    ],
    "min": [
      -0.18,
      -0.11,
      -0.11
    ],
    "pivot": "center/center/center"
  },
  {
    "id": "Prop_Brick4",
    "label": "Prop Brick4",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_Brick4.gltf",
    "size": [
      0.26,
      0.25,
      0.22
    ],
    "min": [
      -0.13,
      -0.11,
      -0.11
    ],
    "pivot": "center/center/center"
  },
  {
    "id": "Prop_Chimney",
    "label": "Prop Chimney",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_Chimney.gltf",
    "size": [
      0.95,
      3.18,
      1
    ],
    "min": [
      -0.5,
      0,
      -0.5
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Prop_Chimney2",
    "label": "Prop Chimney2",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_Chimney2.gltf",
    "size": [
      0.95,
      3,
      0.99
    ],
    "min": [
      -0.5,
      0,
      -0.49
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Prop_Crate",
    "label": "Prop Crate",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_Crate.gltf",
    "size": [
      1.08,
      1.06,
      1.08
    ],
    "min": [
      -0.54,
      0,
      -0.54
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Prop_ExteriorBorder_Corner",
    "label": "Prop Exterio order Corner",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_ExteriorBorder_Corner.gltf",
    "size": [
      0.7,
      0.13,
      0.7
    ],
    "min": [
      -0.7,
      0,
      0
    ],
    "pivot": "offset/bottom/min"
  },
  {
    "id": "Prop_ExteriorBorder_Straight1",
    "label": "Prop Exterio order Straight1",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_ExteriorBorder_Straight1.gltf",
    "size": [
      2,
      0.13,
      0.7
    ],
    "min": [
      -1,
      0,
      0
    ],
    "pivot": "center/bottom/min"
  },
  {
    "id": "Prop_ExteriorBorder_Straight2",
    "label": "Prop Exterio order Straight2",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_ExteriorBorder_Straight2.gltf",
    "size": [
      2,
      0.13,
      0.7
    ],
    "min": [
      -1,
      0,
      0
    ],
    "pivot": "center/bottom/min"
  },
  {
    "id": "Prop_MetalFence_Ornament",
    "label": "Prop Meta ence Ornament",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_MetalFence_Ornament.gltf",
    "size": [
      1.95,
      2.85,
      0.16
    ],
    "min": [
      -0.97,
      0,
      -0.08
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Prop_MetalFence_Simple",
    "label": "Prop Meta ence Simple",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_MetalFence_Simple.gltf",
    "size": [
      1.95,
      2.87,
      0.16
    ],
    "min": [
      -0.97,
      0,
      -0.08
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Prop_Support",
    "label": "Prop Support",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_Support.gltf",
    "size": [
      0.2,
      1.71,
      2.04
    ],
    "min": [
      -0.1,
      1.21,
      -0.12
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Prop_Vine1",
    "label": "Prop Vine1",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_Vine1.gltf",
    "size": [
      1.54,
      2.6,
      0.22
    ],
    "min": [
      -0.78,
      -2.12,
      -0.04
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Prop_Vine2",
    "label": "Prop Vine2",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_Vine2.gltf",
    "size": [
      1.39,
      2.6,
      0.21
    ],
    "min": [
      -0.49,
      -2.12,
      -0.04
    ],
    "pivot": "offset/offset/center"
  },
  {
    "id": "Prop_Vine4",
    "label": "Prop Vine4",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_Vine4.gltf",
    "size": [
      1.02,
      1.59,
      0.15
    ],
    "min": [
      -0.72,
      -1.01,
      -0.03
    ],
    "pivot": "offset/offset/center"
  },
  {
    "id": "Prop_Vine5",
    "label": "Prop Vine5",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_Vine5.gltf",
    "size": [
      2.3,
      2.99,
      1.13
    ],
    "min": [
      -1.32,
      -1.95,
      -1.02
    ],
    "pivot": "offset/offset/offset"
  },
  {
    "id": "Prop_Vine6",
    "label": "Prop Vine6",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_Vine6.gltf",
    "size": [
      4.14,
      2.47,
      1.47
    ],
    "min": [
      -2.04,
      -1.07,
      -1.37
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Prop_Vine9",
    "label": "Prop Vine9",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_Vine9.gltf",
    "size": [
      4.14,
      1.47,
      1.47
    ],
    "min": [
      -2.04,
      -0.63,
      -0.75
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Prop_Wagon",
    "label": "Prop Wagon",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_Wagon.gltf",
    "size": [
      1.95,
      1.53,
      4.02
    ],
    "min": [
      -0.98,
      0,
      -3.15
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Prop_WoodenFence_Extension1",
    "label": "Prop Woode ence Extension1",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_WoodenFence_Extension1.gltf",
    "size": [
      2.05,
      0.84,
      0.11
    ],
    "min": [
      -1.01,
      -0.03,
      -0.06
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Prop_WoodenFence_Extension2",
    "label": "Prop Woode ence Extension2",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_WoodenFence_Extension2.gltf",
    "size": [
      2.03,
      0.84,
      0.11
    ],
    "min": [
      -0.99,
      -0.03,
      -0.06
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Prop_WoodenFence_Single",
    "label": "Prop Woode ence Single",
    "category": "props",
    "assetPath": "/models/modular/glTF/Prop_WoodenFence_Single.gltf",
    "size": [
      2.06,
      0.84,
      0.12
    ],
    "min": [
      -1.03,
      -0.03,
      -0.06
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Roof_2x4_RoundTile",
    "label": "Roof 2x4 Roun ile",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_2x4_RoundTile.gltf",
    "size": [
      3.29,
      2.67,
      4.23
    ],
    "min": [
      -1.65,
      -0.34,
      -2.12
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Roof_Dormer_RoundTile",
    "label": "Roof Dormer Roun ile",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Dormer_RoundTile.gltf",
    "size": [
      1.97,
      2.67,
      2.44
    ],
    "min": [
      -0.07,
      0.03,
      -1.22
    ],
    "pivot": "min/bottom/center"
  },
  {
    "id": "Roof_FrontSupports",
    "label": "Roof Fron upports",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_FrontSupports.gltf",
    "size": [
      5.49,
      0.23,
      0.65
    ],
    "min": [
      -2.74,
      -0.12,
      -0.03
    ],
    "pivot": "center/center/min"
  },
  {
    "id": "Roof_Front_Brick2",
    "label": "Roof Front Brick2",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Front_Brick2.gltf",
    "size": [
      2.61,
      1.77,
      0.75
    ],
    "min": [
      -1.33,
      -0.13,
      -0.33
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Roof_Front_Brick4",
    "label": "Roof Front Brick4",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Front_Brick4.gltf",
    "size": [
      4.4,
      3.07,
      1.13
    ],
    "min": [
      -2.18,
      -0.13,
      -0.33
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Roof_Front_Brick4_Half_L",
    "label": "Roof Front Brick4 Half L",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Front_Brick4_Half_L.gltf",
    "size": [
      2.41,
      3.2,
      0.49
    ],
    "min": [
      -2.28,
      -0.13,
      -0.33
    ],
    "pivot": "offset/offset/offset"
  },
  {
    "id": "Roof_Front_Brick4_Half_R",
    "label": "Roof Front Brick4 Half R",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Front_Brick4_Half_R.gltf",
    "size": [
      2.42,
      3.2,
      0.49
    ],
    "min": [
      -0.13,
      -0.13,
      -0.33
    ],
    "pivot": "offset/offset/offset"
  },
  {
    "id": "Roof_Front_Brick6",
    "label": "Roof Front Brick6",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Front_Brick6.gltf",
    "size": [
      6.69,
      4.52,
      1.13
    ],
    "min": [
      -3.35,
      -0.13,
      -0.33
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Roof_Front_Brick6_Half_L",
    "label": "Roof Front Brick6 Half L",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Front_Brick6_Half_L.gltf",
    "size": [
      3.41,
      4.52,
      0.49
    ],
    "min": [
      -3.36,
      -0.13,
      -0.33
    ],
    "pivot": "offset/offset/offset"
  },
  {
    "id": "Roof_Front_Brick6_Half_R",
    "label": "Roof Front Brick6 Half R",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Front_Brick6_Half_R.gltf",
    "size": [
      3.4,
      4.52,
      0.49
    ],
    "min": [
      -0.05,
      -0.13,
      -0.33
    ],
    "pivot": "min/offset/offset"
  },
  {
    "id": "Roof_Front_Brick8",
    "label": "Roof Front Brick8",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Front_Brick8.gltf",
    "size": [
      8.51,
      5.45,
      1.13
    ],
    "min": [
      -4.25,
      -0.13,
      -0.33
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Roof_Front_Brick8_Half_L",
    "label": "Roof Front Brick8 Half L",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Front_Brick8_Half_L.gltf",
    "size": [
      4.33,
      5.45,
      0.49
    ],
    "min": [
      -4.28,
      -0.13,
      -0.33
    ],
    "pivot": "offset/offset/offset"
  },
  {
    "id": "Roof_Front_Brick8_Half_R",
    "label": "Roof Front Brick8 Half R",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Front_Brick8_Half_R.gltf",
    "size": [
      4.35,
      5.45,
      0.49
    ],
    "min": [
      -0.05,
      -0.13,
      -0.33
    ],
    "pivot": "min/offset/offset"
  },
  {
    "id": "Roof_Log",
    "label": "Roof Log",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Log.gltf",
    "size": [
      1.15,
      1.39,
      10.7
    ],
    "min": [
      -0.59,
      3.85,
      -5.35
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Roof_Modular_RoundTiles",
    "label": "Roof Modular Roun iles",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Modular_RoundTiles.gltf",
    "size": [
      0.66,
      0.51,
      2.25
    ],
    "min": [
      -0.33,
      0.01,
      -1.21
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Roof_RoundTile_2x1",
    "label": "Roof Roun ile 2x1",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_RoundTile_2x1.gltf",
    "size": [
      3.3,
      2.66,
      1.95
    ],
    "min": [
      -1.65,
      -0.34,
      -0.47
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Roof_RoundTile_2x1_Long",
    "label": "Roof Roun ile 2x1 Long",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_RoundTile_2x1_Long.gltf",
    "size": [
      4.35,
      3.33,
      1.95
    ],
    "min": [
      -2.17,
      -1.01,
      -0.47
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Roof_RoundTiles_4x4",
    "label": "Roof Roun iles 4x4",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_RoundTiles_4x4.gltf",
    "size": [
      5.51,
      4.25,
      5.56
    ],
    "min": [
      -2.76,
      -0.52,
      -2.74
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Roof_RoundTiles_4x6",
    "label": "Roof Roun iles 4x6",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_RoundTiles_4x6.gltf",
    "size": [
      5.51,
      4.23,
      7.57
    ],
    "min": [
      -2.76,
      -0.52,
      -3.79
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Roof_RoundTiles_4x8",
    "label": "Roof Roun iles 4x8",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_RoundTiles_4x8.gltf",
    "size": [
      5.51,
      4.23,
      9.68
    ],
    "min": [
      -2.76,
      -0.52,
      -4.83
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Roof_RoundTiles_6x10",
    "label": "Roof Roun iles 6x10",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_RoundTiles_6x10.gltf",
    "size": [
      8.25,
      5.67,
      11.85
    ],
    "min": [
      -4.12,
      -0.78,
      -5.9
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Roof_RoundTiles_6x12",
    "label": "Roof Roun iles 6x12",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_RoundTiles_6x12.gltf",
    "size": [
      8.25,
      5.67,
      13.66
    ],
    "min": [
      -4.12,
      -0.78,
      -6.83
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Roof_RoundTiles_6x14",
    "label": "Roof Roun iles 6x14",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_RoundTiles_6x14.gltf",
    "size": [
      8.25,
      5.67,
      15.71
    ],
    "min": [
      -4.12,
      -0.78,
      -7.88
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Roof_RoundTiles_6x4",
    "label": "Roof Roun iles 6x4",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_RoundTiles_6x4.gltf",
    "size": [
      8.25,
      5.67,
      4.99
    ],
    "min": [
      -4.12,
      -0.78,
      -0.14
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Roof_RoundTiles_6x6",
    "label": "Roof Roun iles 6x6",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_RoundTiles_6x6.gltf",
    "size": [
      8.25,
      5.67,
      8.03
    ],
    "min": [
      -4.12,
      -0.78,
      -3.94
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Roof_RoundTiles_6x8",
    "label": "Roof Roun iles 6x8",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_RoundTiles_6x8.gltf",
    "size": [
      8.25,
      5.67,
      9.68
    ],
    "min": [
      -4.12,
      -0.78,
      -4.83
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Roof_RoundTiles_8x10",
    "label": "Roof Roun iles 8x10",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_RoundTiles_8x10.gltf",
    "size": [
      9.95,
      6.78,
      11.86
    ],
    "min": [
      -4.98,
      -0.78,
      -5.85
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Roof_RoundTiles_8x12",
    "label": "Roof Roun iles 8x12",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_RoundTiles_8x12.gltf",
    "size": [
      9.95,
      6.78,
      14.13
    ],
    "min": [
      -4.98,
      -0.78,
      -7.12
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Roof_RoundTiles_8x14",
    "label": "Roof Roun iles 8x14",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_RoundTiles_8x14.gltf",
    "size": [
      9.95,
      6.78,
      15.71
    ],
    "min": [
      -4.98,
      -0.78,
      -7.88
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Roof_RoundTiles_8x8",
    "label": "Roof Roun iles 8x8",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_RoundTiles_8x8.gltf",
    "size": [
      9.95,
      6.78,
      10.33
    ],
    "min": [
      -4.98,
      -0.78,
      -5.08
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Roof_Support2",
    "label": "Roof Support2",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Support2.gltf",
    "size": [
      0.2,
      0.74,
      0.77
    ],
    "min": [
      -0.1,
      -0.68,
      0
    ],
    "pivot": "center/offset/min"
  },
  {
    "id": "Roof_Tower_RoundTiles",
    "label": "Roof Tower Roun iles",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Tower_RoundTiles.gltf",
    "size": [
      5.65,
      7.36,
      5.43
    ],
    "min": [
      -2.83,
      -0.57,
      -2.71
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Roof_Wooden_2x1",
    "label": "Roof Wooden 2x1",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Wooden_2x1.gltf",
    "size": [
      2.26,
      1.25,
      1.56
    ],
    "min": [
      -1.13,
      -0.16,
      -0.04
    ],
    "pivot": "center/offset/min"
  },
  {
    "id": "Roof_Wooden_2x1_Center",
    "label": "Roof Wooden 2x1 Center",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Wooden_2x1_Center.gltf",
    "size": [
      2,
      1.21,
      1.5
    ],
    "min": [
      -1,
      -0.15,
      0
    ],
    "pivot": "center/offset/min"
  },
  {
    "id": "Roof_Wooden_2x1_Center_Mirror",
    "label": "Roof Wooden 2x1 Center Mirror",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Wooden_2x1_Center_Mirror.gltf",
    "size": [
      2,
      1.21,
      1.5
    ],
    "min": [
      -1,
      -0.15,
      -1.5
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Roof_Wooden_2x1_Corner",
    "label": "Roof Wooden 2x1 Corner",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Wooden_2x1_Corner.gltf",
    "size": [
      1.54,
      1.18,
      1.56
    ],
    "min": [
      -0.1,
      -0.17,
      -1.44
    ],
    "pivot": "offset/offset/offset"
  },
  {
    "id": "Roof_Wooden_2x1_L",
    "label": "Roof Wooden 2x1 L",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Wooden_2x1_L.gltf",
    "size": [
      2.13,
      1.25,
      1.56
    ],
    "min": [
      -1.13,
      -0.16,
      -0.04
    ],
    "pivot": "center/offset/min"
  },
  {
    "id": "Roof_Wooden_2x1_Middle",
    "label": "Roof Wooden 2x1 Middle",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Wooden_2x1_Middle.gltf",
    "size": [
      2,
      0.14,
      2
    ],
    "min": [
      -1,
      0.92,
      -1
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Roof_Wooden_2x1_R",
    "label": "Roof Wooden 2x1 R",
    "category": "roofs",
    "assetPath": "/models/modular/glTF/Roof_Wooden_2x1_R.gltf",
    "size": [
      2.13,
      1.25,
      1.56
    ],
    "min": [
      -1,
      -0.16,
      -0.04
    ],
    "pivot": "center/offset/min"
  },
  {
    "id": "Stair_Interior_Rails",
    "label": "Stair Interior Rails",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stair_Interior_Rails.gltf",
    "size": [
      1.72,
      3.93,
      4.56
    ],
    "min": [
      -0.86,
      0.02,
      -4.32
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Stair_Interior_Simple",
    "label": "Stair Interior Simple",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stair_Interior_Simple.gltf",
    "size": [
      1.68,
      3.03,
      4.62
    ],
    "min": [
      -0.83,
      -0.01,
      -4.58
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Stair_Interior_Solid",
    "label": "Stair Interior Solid",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stair_Interior_Solid.gltf",
    "size": [
      1.77,
      3.05,
      4.71
    ],
    "min": [
      -0.88,
      -0.02,
      -4.35
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Stair_Interior_SolidExtended",
    "label": "Stair Interior Soli xtended",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stair_Interior_SolidExtended.gltf",
    "size": [
      1.77,
      3.05,
      6.16
    ],
    "min": [
      -0.88,
      -0.02,
      -5.8
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Stairs_Exterior_NoFirstStep",
    "label": "Stairs Exterior N irs tep",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stairs_Exterior_NoFirstStep.gltf",
    "size": [
      2,
      1,
      2.08
    ],
    "min": [
      -1,
      0,
      -1.08
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Stairs_Exterior_Platform",
    "label": "Stairs Exterior Platform",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stairs_Exterior_Platform.gltf",
    "size": [
      2,
      1,
      2
    ],
    "min": [
      -1,
      0,
      -1
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Stairs_Exterior_Platform45",
    "label": "Stairs Exterior Platform45",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stairs_Exterior_Platform45.gltf",
    "size": [
      2,
      1,
      2
    ],
    "min": [
      -1,
      0,
      -1
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Stairs_Exterior_Platform45Clean",
    "label": "Stairs Exterior Platform45Clean",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stairs_Exterior_Platform45Clean.gltf",
    "size": [
      2,
      1,
      2
    ],
    "min": [
      -1,
      0,
      -1
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Stairs_Exterior_PlatformU",
    "label": "Stairs Exterior Platfor",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stairs_Exterior_PlatformU.gltf",
    "size": [
      2,
      1,
      2
    ],
    "min": [
      -1,
      0,
      -1
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Stairs_Exterior_SidePlatform",
    "label": "Stairs Exterior Sid latform",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stairs_Exterior_SidePlatform.gltf",
    "size": [
      2,
      1,
      2
    ],
    "min": [
      -1,
      0,
      -1
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Stairs_Exterior_Sides",
    "label": "Stairs Exterior Sides",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stairs_Exterior_Sides.gltf",
    "size": [
      2,
      1,
      2
    ],
    "min": [
      -1,
      0,
      -1
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Stairs_Exterior_Sides45",
    "label": "Stairs Exterior Sides45",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stairs_Exterior_Sides45.gltf",
    "size": [
      2,
      1,
      2
    ],
    "min": [
      -1,
      0,
      -1
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Stairs_Exterior_SidesU",
    "label": "Stairs Exterior Side",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stairs_Exterior_SidesU.gltf",
    "size": [
      2,
      1,
      2
    ],
    "min": [
      -1,
      0,
      -1
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Stairs_Exterior_SingleSide",
    "label": "Stairs Exterior Singl ide",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stairs_Exterior_SingleSide.gltf",
    "size": [
      0.2,
      1,
      2
    ],
    "min": [
      -1,
      0,
      -1
    ],
    "pivot": "offset/bottom/center"
  },
  {
    "id": "Stairs_Exterior_SingleSideThick",
    "label": "Stairs Exterior Singl id hick",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stairs_Exterior_SingleSideThick.gltf",
    "size": [
      0.4,
      1,
      2
    ],
    "min": [
      -0.2,
      0,
      -1
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Stairs_Exterior_Straight",
    "label": "Stairs Exterior Straight",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stairs_Exterior_Straight.gltf",
    "size": [
      2,
      1.2,
      2.08
    ],
    "min": [
      -1,
      -0.2,
      -1.08
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Stairs_Exterior_Straight_Center",
    "label": "Stairs Exterior Straight Center",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stairs_Exterior_Straight_Center.gltf",
    "size": [
      2,
      1.02,
      2.08
    ],
    "min": [
      -1,
      -0.2,
      -1.08
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Stairs_Exterior_Straight_L",
    "label": "Stairs Exterior Straight L",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stairs_Exterior_Straight_L.gltf",
    "size": [
      2,
      1.2,
      2.08
    ],
    "min": [
      -1,
      -0.2,
      -1.08
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Stairs_Exterior_Straight_R",
    "label": "Stairs Exterior Straight R",
    "category": "stairs",
    "assetPath": "/models/modular/glTF/Stairs_Exterior_Straight_R.gltf",
    "size": [
      2,
      1.2,
      2.08
    ],
    "min": [
      -1,
      -0.2,
      -1.08
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Wall_Arch",
    "label": "Wall Arch",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_Arch.gltf",
    "size": [
      2,
      3,
      0.06
    ],
    "min": [
      -1,
      0,
      0
    ],
    "pivot": "center/bottom/center"
  },
  {
    "id": "Wall_BottomCover",
    "label": "Wall Botto over",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_BottomCover.gltf",
    "size": [
      2,
      0.24,
      0.43
    ],
    "min": [
      -1,
      -0.12,
      -0.31
    ],
    "pivot": "center/center/offset"
  },
  {
    "id": "Wall_Plaster_Door_Flat",
    "label": "Wall Plaster Door Flat",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_Plaster_Door_Flat.gltf",
    "size": [
      2,
      3.12,
      0.41
    ],
    "min": [
      -1,
      0,
      -0.31
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Wall_Plaster_Door_Round",
    "label": "Wall Plaster Door Round",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_Plaster_Door_Round.gltf",
    "size": [
      2,
      3.12,
      0.41
    ],
    "min": [
      -1,
      0,
      -0.31
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Wall_Plaster_Door_RoundInset",
    "label": "Wall Plaster Door Roun nset",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_Plaster_Door_RoundInset.gltf",
    "size": [
      2,
      3.12,
      1.09
    ],
    "min": [
      -1,
      0,
      -1
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Wall_Plaster_Straight",
    "label": "Wall Plaster Straight",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_Plaster_Straight.gltf",
    "size": [
      2,
      3.12,
      0.41
    ],
    "min": [
      -1,
      0,
      -0.31
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Wall_Plaster_Straight_Base",
    "label": "Wall Plaster Straight Base",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_Plaster_Straight_Base.gltf",
    "size": [
      2,
      3.12,
      0.41
    ],
    "min": [
      -1,
      0,
      -0.31
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Wall_Plaster_Straight_L",
    "label": "Wall Plaster Straight L",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_Plaster_Straight_L.gltf",
    "size": [
      2,
      3.12,
      0.41
    ],
    "min": [
      -1,
      0,
      -0.31
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Wall_Plaster_Straight_R",
    "label": "Wall Plaster Straight R",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_Plaster_Straight_R.gltf",
    "size": [
      2,
      3.12,
      0.41
    ],
    "min": [
      -1,
      0,
      -0.31
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Wall_Plaster_Window_Thin_Round",
    "label": "Wall Plaster Window Thin Round",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_Plaster_Window_Thin_Round.gltf",
    "size": [
      2,
      3.12,
      0.41
    ],
    "min": [
      -1,
      0,
      -0.31
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Wall_Plaster_Window_Wide_Flat",
    "label": "Wall Plaster Window Wide Flat",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_Plaster_Window_Wide_Flat.gltf",
    "size": [
      2,
      3.12,
      0.41
    ],
    "min": [
      -1,
      0,
      -0.31
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Wall_Plaster_Window_Wide_Flat2",
    "label": "Wall Plaster Window Wide Flat2",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_Plaster_Window_Wide_Flat2.gltf",
    "size": [
      2,
      3.15,
      0.41
    ],
    "min": [
      -1,
      -0.02,
      -0.31
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Wall_Plaster_Window_Wide_Round",
    "label": "Wall Plaster Window Wide Round",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_Plaster_Window_Wide_Round.gltf",
    "size": [
      2,
      3.12,
      0.41
    ],
    "min": [
      -1,
      0,
      -0.31
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Wall_Plaster_WoodGrid",
    "label": "Wall Plaster Woo rid",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_Plaster_WoodGrid.gltf",
    "size": [
      2,
      3.12,
      0.41
    ],
    "min": [
      -1,
      0,
      -0.31
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Wall_UnevenBrick_Door_Flat",
    "label": "Wall Uneve rick Door Flat",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_UnevenBrick_Door_Flat.gltf",
    "size": [
      2,
      3.12,
      0.41
    ],
    "min": [
      -1,
      0,
      -0.31
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Wall_UnevenBrick_Door_Round",
    "label": "Wall Uneve rick Door Round",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_UnevenBrick_Door_Round.gltf",
    "size": [
      2,
      3.12,
      0.41
    ],
    "min": [
      -1,
      0,
      -0.31
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Wall_UnevenBrick_Straight",
    "label": "Wall Uneve rick Straight",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_UnevenBrick_Straight.gltf",
    "size": [
      2,
      3.12,
      0.41
    ],
    "min": [
      -1,
      0,
      -0.31
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Wall_UnevenBrick_Window_Thin_Round",
    "label": "Wall Uneve rick Window Thin Round",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_UnevenBrick_Window_Thin_Round.gltf",
    "size": [
      2,
      3.12,
      0.41
    ],
    "min": [
      -1,
      0,
      -0.31
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Wall_UnevenBrick_Window_Wide_Flat",
    "label": "Wall Uneve rick Window Wide Flat",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_UnevenBrick_Window_Wide_Flat.gltf",
    "size": [
      2,
      3.12,
      0.41
    ],
    "min": [
      -1,
      0,
      -0.31
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "Wall_UnevenBrick_Window_Wide_Round",
    "label": "Wall Uneve rick Window Wide Round",
    "category": "walls",
    "assetPath": "/models/modular/glTF/Wall_UnevenBrick_Window_Wide_Round.gltf",
    "size": [
      2,
      3.12,
      0.41
    ],
    "min": [
      -1,
      0,
      -0.31
    ],
    "pivot": "center/bottom/offset"
  },
  {
    "id": "WindowShutters_Thin_Flat_Closed",
    "label": "Windo hutters Thin Flat Closed",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/WindowShutters_Thin_Flat_Closed.gltf",
    "size": [
      0.85,
      1.42,
      0.14
    ],
    "min": [
      -0.42,
      1.09,
      0.17
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "WindowShutters_Thin_Flat_Open",
    "label": "Windo hutters Thin Flat Open",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/WindowShutters_Thin_Flat_Open.gltf",
    "size": [
      1.35,
      1.42,
      0.38
    ],
    "min": [
      -0.69,
      1.09,
      0.14
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "WindowShutters_Thin_Round_Closed",
    "label": "Windo hutters Thin Round Closed",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/WindowShutters_Thin_Round_Closed.gltf",
    "size": [
      0.87,
      1.52,
      0.14
    ],
    "min": [
      -0.43,
      1.09,
      0.15
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "WindowShutters_Thin_Round_Open",
    "label": "Windo hutters Thin Round Open",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/WindowShutters_Thin_Round_Open.gltf",
    "size": [
      1.61,
      1.52,
      0.38
    ],
    "min": [
      -0.82,
      1.09,
      0.06
    ],
    "pivot": "center/offset/min"
  },
  {
    "id": "WindowShutters_Wide_Flat_Closed",
    "label": "Windo hutters Wide Flat Closed",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/WindowShutters_Wide_Flat_Closed.gltf",
    "size": [
      1.35,
      1.42,
      0.14
    ],
    "min": [
      -0.67,
      1.09,
      0.15
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "WindowShutters_Wide_Flat_Open",
    "label": "Windo hutters Wide Flat Open",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/WindowShutters_Wide_Flat_Open.gltf",
    "size": [
      2.48,
      1.42,
      0.46
    ],
    "min": [
      -1.24,
      1.09,
      0.14
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "WindowShutters_Wide_Round_Closed",
    "label": "Windo hutters Wide Round Closed",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/WindowShutters_Wide_Round_Closed.gltf",
    "size": [
      1.35,
      1.65,
      0.14
    ],
    "min": [
      -0.67,
      1.09,
      0.15
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "WindowShutters_Wide_Round_Open",
    "label": "Windo hutters Wide Round Open",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/WindowShutters_Wide_Round_Open.gltf",
    "size": [
      2.3,
      1.65,
      0.47
    ],
    "min": [
      -1.2,
      1.09,
      0.09
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Window_Roof_Thin",
    "label": "Window Roof Thin",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/Window_Roof_Thin.gltf",
    "size": [
      0.85,
      1.18,
      1.18
    ],
    "min": [
      -0.39,
      1.34,
      -0.08
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Window_Roof_Wide",
    "label": "Window Roof Wide",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/Window_Roof_Wide.gltf",
    "size": [
      1.42,
      1.18,
      1.18
    ],
    "min": [
      -0.66,
      1.34,
      -0.08
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Window_Thin_Flat1",
    "label": "Window Thin Flat1",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/Window_Thin_Flat1.gltf",
    "size": [
      0.79,
      1.56,
      0.44
    ],
    "min": [
      -0.41,
      0.97,
      -0.27
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Window_Thin_Round1",
    "label": "Window Thin Round1",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/Window_Thin_Round1.gltf",
    "size": [
      0.89,
      1.6,
      0.34
    ],
    "min": [
      -0.44,
      1.02,
      -0.25
    ],
    "pivot": "center/offset/offset"
  },
  {
    "id": "Window_Wide_Flat1",
    "label": "Window Wide Flat1",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/Window_Wide_Flat1.gltf",
    "size": [
      1.61,
      1.58,
      0.68
    ],
    "min": [
      -0.8,
      0.94,
      -0.27
    ],
    "pivot": "center/offset/center"
  },
  {
    "id": "Window_Wide_Round1",
    "label": "Window Wide Round1",
    "category": "doors_windows",
    "assetPath": "/models/modular/glTF/Window_Wide_Round1.gltf",
    "size": [
      1.36,
      1.73,
      0.53
    ],
    "min": [
      -0.68,
      1.02,
      -0.25
    ],
    "pivot": "center/offset/center"
  }
];

export function findModularAssetByPath(assetPath: string): ModularAssetEntry | undefined {
  return MODULAR_CATALOG.find((e) => e.assetPath === assetPath);
}
