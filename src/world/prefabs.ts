import * as THREE from 'three';
import type { DecorPrefabId, PropPrefabId } from './types.ts';
import { getPbrMaterials } from './textures.ts';
import {
  createCampfireRing,
  createCrossroadsSignpost,
  createRock,
  createTree,
  enableShadows,
  flatMat,
  type HingedDoorSpec,
  type LocalBoxSpec,
} from './assets.ts';

export type ProceduralPrefabId = Exclude<PropPrefabId, DecorPrefabId>;

export interface PrefabCatalogEntry {
  id: ProceduralPrefabId;
  label: string;
  icon: string;
  category: 'Fencing' | 'Lighting' | 'Props' | 'Nature';
}

export const PREFAB_CATALOG: readonly PrefabCatalogEntry[] = [
  { id: 'fence_segment', label: 'Wooden Fence', icon: '🪵', category: 'Fencing' },
  { id: 'fence_gate', label: 'Fence Gate', icon: '🚪', category: 'Fencing' },
  { id: 'stone_wall', label: 'Stone Wall', icon: '🧱', category: 'Fencing' },
  { id: 'lantern_post', label: 'Lantern Post', icon: '🏮', category: 'Lighting' },
  { id: 'torch', label: 'Standing Torch', icon: '🔥', category: 'Lighting' },
  { id: 'campfire', label: 'Campfire', icon: '🏕', category: 'Lighting' },
  { id: 'wooden_crate', label: 'Wooden Crate', icon: '📦', category: 'Props' },
  { id: 'barrel', label: 'Oak Barrel', icon: '🛢', category: 'Props' },
  { id: 'hay_bale', label: 'Hay Bale', icon: '🌾', category: 'Props' },
  { id: 'bench', label: 'Timber Bench', icon: '🪑', category: 'Props' },
  { id: 'signpost', label: 'Signpost', icon: '🪧', category: 'Props' },
  { id: 'tree_regular', label: 'Meadow Tree', icon: '🌲', category: 'Nature' },
  { id: 'tree_oak', label: 'Oak Tree', icon: '🌳', category: 'Nature' },
  { id: 'boulder', label: 'Boulder / Rock', icon: '🪨', category: 'Nature' },
];

export interface BuiltPrefab {
  group: THREE.Group;
  colliderLocal?: LocalBoxSpec;
  circleRadius?: number;
  gateDoor?: HingedDoorSpec;
  flameMesh?: THREE.Mesh;
  flickerLight?: THREE.PointLight;
  interactLabel?: string;
}

function deterministicRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildPrefabMesh(prefab: ProceduralPrefabId, seed = 42): BuiltPrefab {
  const pbr = getPbrMaterials();
  const group = new THREE.Group();

  switch (prefab) {
    case 'fence_segment': {
      // 3.2m weathered split-rail / post-and-rail fence
      const len = 3.2;
      for (const px of [-len * 0.5, 0, len * 0.5]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.24, 0.18), pbr.timberDark);
        post.position.set(px, 0.62, 0);
        group.add(post);
      }
      for (const ry of [0.42, 0.92]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.12, 0.09), pbr.timberWeathered);
        rail.position.set(0, ry, 0);
        group.add(rail);
      }
      enableShadows(group);
      return {
        group,
        colliderLocal: { lx: 0, lz: 0, hx: len * 0.5, hz: 0.2 },
      };
    }

    case 'fence_gate': {
      // 3.2m warm oak posts with swinging wooden gate, forged iron strap hinges & oversized 3D rivets
      const span = 3.2;
      const leafW = span - 0.34;
      for (const px of [-span * 0.5, span * 0.5]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.4, 0.24), pbr.timberDark);
        post.position.set(px, 0.7, 0);
        group.add(post);
      }
      const pivot = new THREE.Group();
      pivot.position.set(-leafW * 0.5, 0, 0);
      for (const ry of [0.42, 0.92]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.14, 0.1), pbr.timberWeathered);
        rail.position.set(leafW * 0.5, ry, 0);
        pivot.add(rail);
      }
      const diag = new THREE.Mesh(new THREE.BoxGeometry(leafW * 0.96, 0.12, 0.09), pbr.timberDark);
      diag.position.set(leafW * 0.5, 0.67, 0);
      diag.rotation.z = 0.2;
      pivot.add(diag);
      for (const gx of [0.1, leafW - 0.1]) {
        const stile = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.08, 0.12), pbr.timberDark);
        stile.position.set(gx, 0.64, 0);
        pivot.add(stile);
      }
      const rivetGeo = new THREE.OctahedronGeometry(0.036, 0);
      for (const hy of [0.42, 0.92]) {
        const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.14), pbr.coolForgedIron);
        hinge.position.set(0.24, hy, 0);
        pivot.add(hinge);
        for (const rx of [0.12, 0.34]) {
          for (const rz of [-0.075, 0.075]) {
            const riv = new THREE.Mesh(rivetGeo, pbr.rivetIron);
            riv.position.set(rx, hy, rz);
            pivot.add(riv);
          }
        }
      }
      group.add(pivot);

      enableShadows(group);
      return {
        group,
        gateDoor: {
          idSuffix: 'gate',
          labelOpen: 'Open Wooden Gate',
          labelClose: 'Close Wooden Gate',
          pivot,
          openAngle: 1.55,
          isOpen: false,
          currentAngle: 0,
          interactLocal: new THREE.Vector3(0, 1.0, 0),
          colliderLocal: { lx: 0, lz: 0, hx: leafW * 0.5, hz: 0.22 },
        },
      };
    }

    case 'stone_wall': {
      const len = 3.2;
      const body = new THREE.Mesh(new THREE.BoxGeometry(len, 1.05, 0.58), pbr.roughStone);
      body.position.y = 0.525;
      group.add(body);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(len + 0.1, 0.16, 0.68), pbr.roughStoneDark);
      cap.position.y = 1.08;
      group.add(cap);
      enableShadows(group);
      return {
        group,
        colliderLocal: { lx: 0, lz: 0, hx: len * 0.5, hz: 0.36 },
      };
    }

    case 'lantern_post': {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.15, 0.22), pbr.timberDark);
      post.position.y = 1.575;
      group.add(post);
      // Riveted Dark Rusted Iron collar & scroll arm
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.28), pbr.darkRustedIron);
      collar.position.y = 2.95;
      group.add(collar);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.1, 0.1), pbr.darkRustedIron);
      arm.position.set(0.36, 2.98, 0);
      group.add(arm);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.08), pbr.darkRustedIron);
      brace.position.set(0.24, 2.76, 0);
      brace.rotation.z = 0.72;
      group.add(brace);
      // Octagonal Dark Rusted Iron lantern roof & pan holding a Beeswax candle (#D8C798)
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.22, 8), pbr.darkRustedIron);
      cap.position.set(0.68, 2.84, 0);
      group.add(cap);
      const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.08, 8), pbr.darkRustedIron);
      pan.position.set(0.68, 2.42, 0);
      group.add(pan);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.36, 0.035), pbr.darkRustedIron);
        bar.position.set(0.68 + Math.cos(a) * 0.17, 2.6, Math.sin(a) * 0.17);
        group.add(bar);
      }
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.18, 8), pbr.beeswax);
      candle.position.set(0.68, 2.54, 0);
      group.add(candle);
      const glow = new THREE.Mesh(
        new THREE.ConeGeometry(0.065, 0.14, 6),
        flatMat('#ffd478', { emissive: '#ffaa32', emissiveIntensity: 1.05 }),
      );
      glow.position.set(0.68, 2.68, 0);
      group.add(glow);
      const light = new THREE.PointLight('#ffbe66', 4.5, 11, 1.8);
      light.position.set(0.68, 2.6, 0);
      group.add(light);
      enableShadows(group);
      return {
        group,
        circleRadius: 0.28,
        flickerLight: light,
      };
    }

    case 'torch': {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 1.85, 8), pbr.timberDark);
      pole.position.y = 0.925;
      group.add(pole);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.12, 8), pbr.darkRustedIron);
      band.position.y = 1.68;
      group.add(band);
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.09, 0.26, 8), pbr.darkRustedIron);
      cup.position.y = 1.9;
      group.add(cup);
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.13, 0.36, 6),
        flatMat('#ff8a24', { emissive: '#ff5200', emissiveIntensity: 1.15 }),
      );
      flame.position.y = 2.16;
      group.add(flame);
      const light = new THREE.PointLight('#ff9b42', 4.0, 9.5, 1.8);
      light.position.set(0, 2.2, 0);
      group.add(light);
      enableShadows(group);
      return {
        group,
        circleRadius: 0.22,
        flameMesh: flame,
        flickerLight: light,
      };
    }

    case 'campfire': {
      const camp = createCampfireRing();
      group.add(camp.group);
      return {
        group,
        circleRadius: 0.85,
        flameMesh: camp.flame,
        flickerLight: camp.light,
        interactLabel: 'Cook Food',
      };
    }

    case 'wooden_crate': {
      // Chunky warm oak crate with thick beveled frame & Cool Forged Iron riveted corner bands
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.94, 0.94), pbr.oakDoorPlanks);
      box.position.y = 0.47;
      group.add(box);
      const trimTop = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.14, 1.02), pbr.timberDark);
      trimTop.position.y = 0.89;
      const trimBot = trimTop.clone();
      trimBot.position.y = 0.07;
      group.add(trimTop, trimBot);

      const rivetGeo = new THREE.OctahedronGeometry(0.032, 0);
      for (const sx of [-0.47, 0.47]) {
        for (const sz of [-0.47, 0.47]) {
          const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.98, 0.14), pbr.coolForgedIron);
          bracket.position.set(sx, 0.49, sz);
          group.add(bracket);
          for (const ry of [0.16, 0.82]) {
            const riv = new THREE.Mesh(rivetGeo, pbr.rivetIron);
            riv.position.set(sx * 1.12, ry, sz * 1.12);
            group.add(riv);
          }
        }
      }
      enableShadows(group);
      return {
        group,
        colliderLocal: { lx: 0, lz: 0, hx: 0.54, hz: 0.54 },
      };
    }

    case 'barrel': {
      // 10-sided chunky faceted Warm Oak barrel with beveled chimes, 2 Cool Forged Iron bands & 3D rivets
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.37, 0.98, 10), pbr.oakDoorPlanks);
      body.position.y = 0.49;
      group.add(body);

      // Thick beveled top & bottom wooden rims
      const topRim = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.045, 6, 10), pbr.timberDark);
      topRim.rotation.x = Math.PI / 2;
      topRim.position.y = 0.98;
      group.add(topRim);

      const rivetGeo = new THREE.OctahedronGeometry(0.034, 0);
      for (const by of [0.22, 0.76]) {
        const rad = by > 0.5 ? 0.422 : 0.405;
        const hoop = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.095, 10), pbr.coolForgedIron);
        hoop.position.y = by;
        group.add(hoop);

        // Oversized 3D iron rivets around each band
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const riv = new THREE.Mesh(rivetGeo, pbr.rivetIron);
          riv.position.set(Math.cos(a) * (rad + 0.015), by, Math.sin(a) * (rad + 0.015));
          group.add(riv);
        }
      }
      enableShadows(group);
      return {
        group,
        circleRadius: 0.46,
      };
    }

    case 'hay_bale': {
      const bale = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.82, 0.95), pbr.thatchRoof);
      bale.position.y = 0.41;
      group.add(bale);
      for (const bx of [-0.36, 0.36]) {
        const twine = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.85, 0.99), pbr.burlapLinen);
        twine.position.set(bx, 0.41, 0);
        group.add(twine);
      }
      enableShadows(group);
      return {
        group,
        colliderLocal: { lx: 0, lz: 0, hx: 0.76, hz: 0.52 },
      };
    }

    case 'bench': {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.58), pbr.timberWeathered);
      seat.position.y = 0.5;
      group.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.38, 0.1), pbr.timberWeathered);
      back.position.set(0, 0.84, -0.25);
      back.rotation.x = -0.14;
      group.add(back);
      for (const lx of [-0.82, 0.82]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.5), pbr.timberDark);
        leg.position.set(lx, 0.25, 0);
        group.add(leg);
      }
      enableShadows(group);
      return {
        group,
        colliderLocal: { lx: 0, lz: 0, hx: 1.08, hz: 0.34 },
      };
    }

    case 'signpost': {
      const sign = createCrossroadsSignpost();
      group.add(sign);
      return {
        group,
        circleRadius: 0.45,
        interactLabel: 'Read Signpost',
      };
    }

    case 'tree_regular': {
      const tree = createTree('regular', deterministicRng(seed));
      group.add(tree);
      return {
        group,
        circleRadius: 0.55,
      };
    }

    case 'tree_oak': {
      const tree = createTree('oak', deterministicRng(seed));
      group.add(tree);
      return {
        group,
        circleRadius: 0.78,
      };
    }

    case 'boulder': {
      const rock = createRock(1.25, deterministicRng(seed));
      rock.position.y = 0.52;
      group.add(rock);
      return {
        group,
        circleRadius: 1.1,
      };
    }
  }
}

const GHOST_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#6df5ff',
  emissive: '#1ab8cc',
  emissiveIntensity: 0.45,
  transparent: true,
  opacity: 0.52,
  roughness: 0.4,
  depthWrite: false,
});

/**
 * Creates a semi-transparent ghost preview mesh for the Dev Build placement cursor.
 */
export function buildPrefabGhost(prefab: ProceduralPrefabId): THREE.Group {
  const built = buildPrefabMesh(prefab, 7);
  built.group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.material = GHOST_MATERIAL;
      child.castShadow = false;
      child.receiveShadow = false;
    } else if (child instanceof THREE.Light) {
      child.visible = false;
    }
  });
  return built.group;
}
