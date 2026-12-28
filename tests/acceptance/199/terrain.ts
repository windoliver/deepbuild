import { join } from 'node:path';
import { beforeAll, expect } from 'vitest';
import { LAND, SCAN_SPAN, writeHeightmap, writeScan } from './fixtures.ts';
import { local, type Tree, type V3 } from './formula.ts';
import { ITEM, SLOW, channels, plateItem, pointItem, sceneDoc, showpiece, type JsonObject } from './helpers.ts';
import { builtTree, openWorld, runJob, toolOf, type Built, type World } from './world.ts';

export const MIB = 1024 * 1024;
export const FLYOVER = { frames: 300, fps: 30, sampled: [15, 45, 75, 105, 135, 165, 195, 225, 255, 285], height: 2000, from: -20_000, to: 20_000, ahead: 6000, far: 150_000 };
export const secondsAt = (frame: number): string => `${(frame / FLYOVER.fps).toFixed(2)} s (frame ${frame})`;

export interface Land { w: World; tree: Built }
export function useBuilt(kind: 'heightmap' | 'points'): () => Land {
  let land: Land | undefined;
  let error = 'not built';
  beforeAll(async () => {
    try {
      const w = await openWorld();
      const tool = await toolOf(w, 'chunks.build', /./);
      const path = join(w.project, kind === 'heightmap' ? 'land.png' : 'scan.ply');
      if (kind === 'heightmap') await writeHeightmap(path);
      else writeScan(path);
      const params = kind === 'heightmap' ? { source: 'heightmap', range: LAND.range, spacing: LAND.spacing } : { source: 'points' };
      const what = kind === 'heightmap' ? 'chunks.build of the 64 km heightmap' : 'chunks.build of the 50M-point scan';
      land = { w, tree: builtTree(w, await runJob(w, 'chunks.build', tool, params, [{ name: kind, path }]), what) };
      error = '';
    } catch (e) { error = (e as Error).message; }
  }, SLOW);
  return () => { expect(error, `the ${kind} fixture builds into a chunk tree`).toBe(''); return land!; };
}

export function flyover(tree: Tree, sha: string, bytes: number): JsonObject {
  const o = tree.origin;
  const along = (field: 'position' | 'target', shift: number): { path: string; keys: { t: string; value: number }[]; interp: 'linear' } => ({
    path: `items/cam/params/${field}/2`, interp: 'linear',
    keys: [{ t: '0s', value: FLYOVER.from + shift - o[2] }, { t: '5s', value: FLYOVER.to + shift - o[2] }, { t: '10s', value: FLYOVER.from + shift - o[2] }],
  });
  return sceneDoc(`flyover-${bytes / MIB}mb`, {
    items: { [ITEM]: plateItem(sha) }, eye: local([0, FLYOVER.height, FLYOVER.from], o), target: local([0, 0, FLYOVER.from + FLYOVER.ahead], o), near: 10, far: FLYOVER.far,
    extra: { ...showpiece(bytes), ...channels([along('position', 0), along('target', FLYOVER.ahead)]) },
  });
}

export const LAND_VIEW = { eye: [-6000, 2500, -9000] as V3, target: [4000, 0, 6000] as V3, far: 150_000 };
export const landDoc = (tree: Tree, sha: string, id = 'land'): JsonObject =>
  sceneDoc(id, { items: { [ITEM]: plateItem(sha) }, eye: local(LAND_VIEW.eye, tree.origin), target: local(LAND_VIEW.target, tree.origin), near: 10, far: LAND_VIEW.far, extra: showpiece(512 * MIB) });

export const SCAN_VIEW = { eye: [SCAN_SPAN.x / 2, 500, -500] as V3, target: [SCAN_SPAN.x / 2, 0, SCAN_SPAN.z / 2] as V3, far: 5000 };
export const scanDoc = (tree: Tree, sha: string): JsonObject =>
  sceneDoc('scan', { items: { [ITEM]: pointItem(sha) }, eye: local(SCAN_VIEW.eye, tree.origin), target: local(SCAN_VIEW.target, tree.origin), far: SCAN_VIEW.far, extra: showpiece(512 * MIB) });
