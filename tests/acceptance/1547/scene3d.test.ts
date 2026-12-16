import { describe, expect, it } from 'vitest';
import {
  AC, SEEDS, SLOW, caseSeeds, cleanRebuildOf, depthOf, failureNaming, failuresIn, kit, moduleOf, num, onlyCase, patch, sceneDoc, setOp,
  shortSequences, str, useFolder, useShow, writeReplay,
} from './helpers.ts';

const show = useShow();
const evidence = useFolder();
const CALL = { modules: ['scene3d'], parts: ['clean_rebuild'], sequences: SEEDS };
const REPLAY_SEED = 1547;

describe(`${AC[5]} over 32 seeds every scene3d step equals its clean rebuild, and a mesh cache blind to uv0 fails at its step`, () => {
  it(`${AC[5]} scene3d's 32 sequences, each played to the depth the fuzz holds, equal their clean rebuild at every step and pass`, () => {
    const m = moduleOf(kit(show(), evidence(), CALL), 'scene3d');
    const p = cleanRebuildOf(m);
    expect([p.verdict, p.declared, p.ran], `clean_rebuild passes 32 sequences: ${JSON.stringify(failuresIn(m)).slice(0, 2000)}`).toEqual(['PASS', SEEDS, SEEDS]);
    expect(new Set(caseSeeds(p)).size, '32 sequences of 32 seeds').toBe(SEEDS);
    depthOf(m);
    const short = shortSequences(m);
    expect(short, short.join('\n')).toEqual([]);
  }, SLOW);

  it(`${AC[5]} a mesh cache keyed on positions and indices alone (mesh_key_positions_indices) fails the 32 sequences, and a replayed uv_scale patch at step 1 on item a, naming seed, step, item and uv0`, () => {
    const m = moduleOf(kit(show(), evidence(), CALL, 'mesh_key_positions_indices'), 'scene3d');
    expect(m.verdict, 'a mesh served with a stale uv0 fails the module').toBe('FAIL');
    const p = cleanRebuildOf(m);
    const f = failureNaming(failuresIn(m), 'mismatch', {}, ['uv0'], 'scene3d under mesh_key_positions_indices');
    expect(caseSeeds(p), 'the failure names a sequence\'s seed').toContain(num(f['seed'], 'mismatch.seed'));
    const step = num(f['step'], 'mismatch.step');
    expect(Number.isInteger(step) && step >= 1 && step <= depthOf(m), `the step ${step} is one the sequence played`).toBe(true);
    expect(str(f['item'], 'mismatch.item'), 'the failure names the item').not.toBe('');

    const file = writeReplay(evidence(), 'uv-scale', REPLAY_SEED, sceneDoc(), [patch(1, [setOp('a', 'params/uv_scale', 0.5)])]);
    const clean = moduleOf(kit(show(), evidence(), { modules: ['scene3d'], parts: ['clean_rebuild'], replay: file }), 'scene3d');
    expect(onlyCase(cleanRebuildOf(clean), 'the unplanted replay')['verdict'], `the replayed patch passes unplanted: ${JSON.stringify(failuresIn(clean)).slice(0, 1500)}`).toBe('PASS');
    const replayed = moduleOf(kit(show(), evidence(), { modules: ['scene3d'], parts: ['clean_rebuild'], replay: file }, 'mesh_key_positions_indices'), 'scene3d');
    expect(replayed.verdict, 'the replayed uv_scale patch fails under the planted cache').toBe('FAIL');
    failureNaming(failuresIn(replayed), 'mismatch', { seed: REPLAY_SEED, step: 1, item: 'a' }, ['uv0'], 'the replayed uv_scale patch under mesh_key_positions_indices');
  }, SLOW);
});
