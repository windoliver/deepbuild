import { beforeAll, describe, expect, it } from 'vitest';
import { CHEST_TRIANGLES, TOOLS, brief, chestGlb, cornersOf, frameFaults, openWorld, proof, runJob, stored, storedMesh, writeInput, type World } from './helpers.ts';

const UNWRAP_PARAMS = { uv: 'uv1', texel_density: 256, resolution: 1024, padding: 32 };

describe('Proof of #1780: geometry.tangents passes on the treasure chest\'s tangents output', () => {
  let w: World;
  beforeAll(async () => { w = await openWorld(['unwrap', 'engine']); }, 600_000);

  it('the chest unwrapped as #1914 unwraps it, then given MikkTSpace tangents on uv1, is done, and every corner is unit, orthogonal to its normal and signed as its face\'s UV area', async () => {
    const unwrap = await runJob(w, 'unwrap', TOOLS.unwrap, UNWRAP_PARAMS, writeInput(w, 'chest', chestGlb()));
    expect(unwrap.status, brief(unwrap)).toBe('done');
    const tangents = await runJob(w, 'tangents', TOOLS.tangents, { uv: 'uv1' }, writeInput(w, 'chest-unwrapped', await stored(w, unwrap, 'mesh')));
    proof('proof-chest.json', { unwrap: unwrap.outputs, tangents: { outputs: tangents.outputs, receipt: tangents.receipt } });
    expect(tangents.status, brief(tangents)).toBe('done');
    const corners = cornersOf(await storedMesh(w, tangents), 'TEXCOORD_1');
    expect(corners.length).toBe(3 * CHEST_TRIANGLES);
    expect(frameFaults(corners)).toEqual([]);
  }, 900_000);
});
