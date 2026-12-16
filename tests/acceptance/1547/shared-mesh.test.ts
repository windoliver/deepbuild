import { describe, expect, it } from 'vitest';
import {
  AC, SLOW, buildsOf, cleanRebuildOf, failureNaming, failuresIn, framesOf, kit, meshOf, moduleOf, onlyCase, patch, sceneDoc, setOp, useFolder, useShow,
  writeReplay,
} from './helpers.ts';

const show = useShow();
const evidence = useFolder();
const SEED = 1547;
const replayOf = (dir: string): string => writeReplay(dir, 'shared-mesh', SEED, sceneDoc(), [patch(1, [setOp('a', 'params/uv_scale', 0.5)])]);

describe(`${AC[6]} a uv_scale patch on one of two items sharing a mesh rebuilds that item alone and leaves the other's mesh`, () => {
  it(`${AC[6]} uv_scale 1 to 0.5 on a: b's mesh hash is unchanged and step 1 reports b's mesh reused, while a rebuilds once`, () => {
    const m = moduleOf(kit(show(), evidence(), { modules: ['scene3d'], parts: ['clean_rebuild'], replay: replayOf(evidence()) }), 'scene3d');
    const c = onlyCase(cleanRebuildOf(m), 'the replayed sequence');
    expect(c['verdict'], `every frame equals its clean rebuild: ${JSON.stringify(failuresIn(m)).slice(0, 1500)}`).toBe('PASS');
    const frames = framesOf(c, 'the replayed sequence');
    const first = frames.find((f) => f.step === 0);
    const patched = frames.find((f) => f.step === 1);
    expect(first, `a frame before any step: ${JSON.stringify(frames).slice(0, 1500)}`).toBeDefined();
    expect(patched, `a frame at step 1, the patch: ${JSON.stringify(frames).slice(0, 1500)}`).toBeDefined();
    expect(meshOf(first!, 'a'), 'a and b, with equal builder params, share one mesh at the start').toEqual(meshOf(first!, 'b'));
    expect(meshOf(patched!, 'b'), 'b\'s mesh hash is unchanged by the patch on a').toEqual(meshOf(first!, 'b'));
    expect(patched!.reused, 'step 1 reports b\'s mesh reused').toContain('b');
    expect(buildsOf(frames, 'a', 1), 'a rebuilds once after the patch').toBe(1);
    expect(buildsOf(frames, 'b', 1), 'b never rebuilds after the patch').toBe(0);
  }, SLOW);

  it(`${AC[6]} an in-place update that writes the new uv0 into the shared mesh (shared_mesh_written_in_place) fails the same sequence, naming a and b`, () => {
    const m = moduleOf(kit(show(), evidence(), { modules: ['scene3d'], parts: ['clean_rebuild'], replay: replayOf(evidence()) }, 'shared_mesh_written_in_place'), 'scene3d');
    expect(m.verdict, 'a shared mesh written in place fails the module').toBe('FAIL');
    failureNaming(failuresIn(m), 'mismatch', { seed: SEED }, ['a', 'b'], 'the replayed sequence under shared_mesh_written_in_place');
  }, SLOW);
});
