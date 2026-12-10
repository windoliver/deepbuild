import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import {
  AC, AGENT, ROOMS, bake, failsNaming, framesOf, frameAt, hashOf, none, only, probeIn, readGrid, requireMetal, roomsDoc, runGpu, set, useDir, useGpu,
  view3dCall, withOps, writeJson, type GpuPlanted,
} from './helpers.ts';

const ID = AC[10];
const bin = useGpu();
const dir = useDir();
const GROW = [set('crate', 'params/size', [0.8, 1.6, 0.8])];
const MOVE_CAMERA = [set('cam', 'params/position', [0.5, 14, 3])];

describe(`${ID} the light bake and a stale grid`, () => {
  it(`${ID} a light bake fills every cell of the grid from its probe's inputs, the same bytes from the same inputs, and the view shades from it ready`, () => {
    requireMetal();
    const out = dir();
    const doc = writeJson(out, 'rooms', roomsDoc());
    const first = bake(bin(), out, doc, 'grid');
    const again = bake(bin(), out, doc, 'grid');
    const grid = readGrid(readFileSync(first.grid.path));
    const failures: string[] = [];
    if (again.inputs.key !== first.inputs.key) failures.push(`two reads of the same rooms give the inputs keys ${first.inputs.key} and ${again.inputs.key}`);
    if (again.grid.sha !== first.grid.sha) failures.push('two bakes of the same inputs give different grids');
    const want = [16, 6, 8];
    if (JSON.stringify(grid.cells) !== JSON.stringify(want)) failures.push(`the grid holds cells ${JSON.stringify(grid.cells)}, not ${JSON.stringify(want)} (8 × 3 × 4 m at 0.5 m)`);
    const per = grid.values.length / (grid.cells[0] * grid.cells[1] * grid.cells[2]);
    let empty = 0;
    for (let c = 0; c < grid.cells[0] * grid.cells[1] * grid.cells[2]; c++) {
      const v = grid.values.subarray(c * per, (c + 1) * per);
      if (!v.every(Number.isFinite)) failures.push(`cell ${c} holds a value that isn't finite`);
      const at = [c % grid.cells[0], Math.floor(c / grid.cells[0]) % grid.cells[1], Math.floor(c / (grid.cells[0] * grid.cells[1]))].map((i, k) => grid.lo[k]! + (i + 0.5) * ((grid.hi[k]! - grid.lo[k]!) / grid.cells[k]!));
      const inCrate = Math.abs(at[0]! + 3) < 0.4 && at[1]! < 0.8 && Math.abs(at[2]! + 1) < 0.4;
      if (at[0]! < -0.2 && !inCrate && v[0] === 0 && v[4] === 0 && v[8] === 0) empty++;
    }
    if (empty > 0) failures.push(`${empty} cells in the lit room hold no light: the bake is not whole`);
    const [reply] = runGpu(bin(), out, [view3dCall({ doc, size: ROOMS.size, probes: true, assets: { [first.grid.sha]: first.grid.path }, bakes: { 'bake.rooms': { inputs: first.inputs.key, grid: first.grid.sha } } })]);
    const row = probeIn(only(reply!, 'the baked rooms'), 'grid', 'the baked rooms');
    if (!row.ready || row.stale || row.key !== first.inputs.key) failures.push(`the view reads the grid ready ${row.ready}, stale ${row.stale}, keyed ${row.key}, not ready on ${first.inputs.key}`);
    none(failures, 'the bake');
  }, 1_800_000);

  function staleFailures(planted?: GpuPlanted): string[] {
    const out = dir();
    const base = roomsDoc();
    const doc = writeJson(out, 'rooms', base);
    const before = bake(bin(), out, doc, 'grid', planted);
    const grown = writeJson(out, 'grown', withOps(base, GROW));
    const bare = writeJson(out, 'bare-grown', withOps(roomsDoc({ probe: false }), [...MOVE_CAMERA, ...GROW]));
    const after = bake(bin(), out, grown, 'grid', planted);
    const assets = { [before.grid.sha]: before.grid.path, [after.grid.sha]: after.grid.path };
    const [moving, env, rebaked] = runGpu(bin(), out, [
      view3dCall({ doc, size: ROOMS.size, frames: 4, fps: 4, capture: 'every', probes: true, assets, bakes: { 'bake.rooms': { inputs: before.inputs.key, grid: before.grid.sha } },
        patches: [{ frame: 1, writer: AGENT, ops: MOVE_CAMERA }, { frame: 2, writer: AGENT, ops: GROW }] }),
      view3dCall({ doc: bare, size: ROOMS.size }),
      view3dCall({ doc: grown, size: ROOMS.size, probes: true, assets, bakes: { 'bake.rooms': { inputs: after.inputs.key, grid: after.grid.sha } } }),
    ], planted);
    const frames = framesOf(moving!, 'the rooms');
    const failures: string[] = [];
    if (after.inputs.key === before.inputs.key) failures.push('growing the crate, an included item, leaves the grid\'s inputs key as it was');
    for (const n of [0, 1]) {
      const r = probeIn(frameAt(frames, n, 'the rooms'), 'grid', 'the rooms');
      if (r.stale || !r.ready) failures.push(`frame ${n}, before the crate changes: the grid reads stale ${r.stale}, ready ${r.ready}`);
    }
    for (const n of [2, 3]) {
      const f = frameAt(frames, n, 'the rooms'); const r = probeIn(f, 'grid', 'the rooms');
      if (!r.stale || r.ready) failures.push(`frame ${n}, after the crate grows: the grid reads stale ${r.stale}, ready ${r.ready}, so the changed crate is not marked`);
      if (!f.settling) failures.push(`frame ${n}, with the grid stale: the frame doesn't report settling`);
      if (hashOf(f, 'the rooms') !== hashOf(only(env!, 'no probe'), 'no probe')) failures.push(`frame ${n}, with the grid stale: the frame doesn't show the environment in its place`);
    }
    const r = probeIn(only(rebaked!, 'rebaked'), 'grid', 'rebaked');
    if (!r.ready || r.stale) failures.push(`after the bake reruns the grid reads ready ${r.ready}, stale ${r.stale}`);
    return failures;
  }

  it(`${ID} growing an included item marks the grid stale and the frame settling until the bake reruns, and a key that omits content fails naming the change`, () => {
    requireMetal();
    none(staleFailures(), 'the stale grid');
    failsNaming(staleFailures('bake_key_omits_content'), ['the changed crate is not marked'], '--planted bake_key_omits_content');
  }, 3_600_000);
});
