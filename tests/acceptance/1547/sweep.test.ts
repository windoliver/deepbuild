import { describe, expect, it } from 'vitest';
import {
  AC, CURVE_POINTS, MOVED_POINTS, SLOW, buildsOf, cleanRebuildOf, failureNaming, failuresIn, framesOf, kit, meshOf, moduleOf, onlyCase, patch, sceneDoc,
  setOp, useFolder, useShow, writeReplay,
} from './helpers.ts';

const show = useShow();
const evidence = useFolder();
const SEED = 1547;
const replayOf = (dir: string): string => writeReplay(dir, 'moved-point', SEED, sceneDoc(CURVE_POINTS), [patch(1, [setOp('line', 'params/points', MOVED_POINTS)])]);

describe(`${AC[7]} moving one point of a curve rebuilds the item swept along it once, and no other`, () => {
  it(`${AC[7]} after line's point 1 moves, rail rebuilds once to the mesh a clean start from the moved curve builds, and a, b and cam never rebuild`, () => {
    const m = moduleOf(kit(show(), evidence(), { modules: ['scene3d'], parts: ['clean_rebuild'], replay: replayOf(evidence()) }), 'scene3d');
    const c = onlyCase(cleanRebuildOf(m), 'the replayed sequence');
    expect(c['verdict'], `every frame equals its clean rebuild: ${JSON.stringify(failuresIn(m)).slice(0, 1500)}`).toBe('PASS');
    const frames = framesOf(c, 'the replayed sequence');
    expect(buildsOf(frames, 'rail', 1), 'rail rebuilds once after the curve moves').toBe(1);
    for (const other of ['a', 'b', 'cam']) expect(buildsOf(frames, other, 1), `${other} never rebuilds after the curve moves`).toBe(0);
    const last = frames[frames.length - 1]!;
    const start = writeReplay(evidence(), 'moved-start', SEED, sceneDoc(MOVED_POINTS), []);
    const fresh = moduleOf(kit(show(), evidence(), { modules: ['scene3d'], parts: ['clean_rebuild'], replay: start }), 'scene3d');
    const freshFrames = framesOf(onlyCase(cleanRebuildOf(fresh), 'the moved curve from the start'), 'the moved curve from the start');
    expect(meshOf(last, 'rail'), 'rail\'s mesh after the move equals the one a clean start from the moved curve builds').toEqual(meshOf(freshFrames[0]!, 'rail'));
  }, SLOW);

  it(`${AC[7]} a sweep cache keyed on the curve's ID (sweep_keyed_on_curve_id) keeps the old mesh and fails, naming rail and step 1`, () => {
    const m = moduleOf(kit(show(), evidence(), { modules: ['scene3d'], parts: ['clean_rebuild'], replay: replayOf(evidence()) }, 'sweep_keyed_on_curve_id'), 'scene3d');
    expect(m.verdict, 'a stale sweep fails the module').toBe('FAIL');
    failureNaming(failuresIn(m), 'mismatch', { seed: SEED, step: 1, item: 'rail' }, [], 'the replayed sequence under sweep_keyed_on_curve_id');
  }, SLOW);
});
