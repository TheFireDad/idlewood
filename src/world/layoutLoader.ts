import rawLayout from '../../world/worldLayout.json';
import type { WorldLayout } from './types.ts';

const DRAFT_STORAGE_KEY = 'idlewood_world_layout_draft_v2';

function cloneLayout(data: WorldLayout): WorldLayout {
  return JSON.parse(JSON.stringify(data)) as WorldLayout;
}

/**
 * Immutable baseline loaded strictly from world/worldLayout.json.
 */
export function getFileWorldLayout(): WorldLayout {
  return cloneLayout(rawLayout as WorldLayout);
}

/**
 * Loads the active world layout (checking localStorage draft first,
 * falling back strictly to world/worldLayout.json).
 */
export function loadActiveWorldLayout(): { layout: WorldLayout; fromDraft: boolean } {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorldLayout>;
      if (parsed && parsed.meta && parsed.terrain && Array.isArray(parsed.zones) && parsed.interiors) {
        return { layout: parsed as WorldLayout, fromDraft: true };
      }
    }
  } catch {
    // Ignore corrupted draft
  }
  return { layout: getFileWorldLayout(), fromDraft: false };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Serializes the live layout back into clean worldLayout.json schema formatting.
 */
export function serializeWorldLayout(layout: WorldLayout): string {
  const clean = cloneLayout(layout);

  // Round coordinates cleanly for tidy JSON diffs
  for (const path of clean.terrain.paths) {
    path.width = round2(path.width);
    for (const pt of path.points) {
      pt.x = round2(pt.x);
      pt.z = round2(pt.z);
    }
  }

  clean.terrain.lake.dock.x = round2(clean.terrain.lake.dock.x);
  clean.terrain.lake.dock.z = round2(clean.terrain.lake.dock.z);
  clean.terrain.lake.dock.rotationY = round2(clean.terrain.lake.dock.rotationY);

  for (const zone of clean.zones) {
    if (zone.landmarks) {
      for (const lm of zone.landmarks) {
        lm.x = round2(lm.x);
        lm.z = round2(lm.z);
        if (lm.rotationY !== undefined) {
          lm.rotationY = round2(lm.rotationY);
        }
      }
    }
    if (zone.resources) {
      for (const res of zone.resources) {
        if (res.x !== undefined) res.x = round2(res.x);
        if (res.z !== undefined) res.z = round2(res.z);
        if (res.rotationY !== undefined) res.rotationY = round2(res.rotationY);
      }
    }
  }

  if (clean.props) {
    for (const p of clean.props) {
      p.x = round2(p.x);
      if (p.y !== undefined) p.y = round2(p.y);
      p.z = round2(p.z);
      p.rotationY = round2(p.rotationY);
    }
  }

  if (clean.modularPieces) {
    for (const mp of clean.modularPieces) {
      mp.position.x = round2(mp.position.x);
      mp.position.y = round2(mp.position.y);
      mp.position.z = round2(mp.position.z);
      mp.rotation.x = round2(mp.rotation.x);
      mp.rotation.y = round2(mp.rotation.y);
      mp.rotation.z = round2(mp.rotation.z);
      mp.scale.x = round2(mp.scale.x);
      mp.scale.y = round2(mp.scale.y);
      mp.scale.z = round2(mp.scale.z);
    }
  }

  return JSON.stringify(clean, null, 2);
}

export function saveWorldLayoutDraft(layout: WorldLayout): void {
  try {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, serializeWorldLayout(layout));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearWorldLayoutDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Simple deterministic PRNG (Mulberry32) so zone-scattered resources and
 * creatures always spawn consistently from worldLayout.json.
 */
export function createSeededRng(seedStr: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
