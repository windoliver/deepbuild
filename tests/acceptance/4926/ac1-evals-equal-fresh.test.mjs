import assert from 'node:assert/strict';
import test from 'node:test';
import { AC, BOUND, freshEvalDifferences, playChanges, showBinary, SHOWS_PER_DOC, UNNAMED } from './evals.mjs';

for (const change of [UNNAMED, BOUND]) {
  test(`AC1 ${AC[1]} after ${change.what}, the eval of each of four documents equals that of a fresh hub that played the same kept calls in the new world, epoch and frame_ms aside`, { timeout: 20 * 60_000 }, async (t) => {
    showBinary();
    const run = await playChanges([change]);
    const picked = run.after.flatMap((a) => a.evals.map((e) => e.call));
    const seen = await freshEvalDifferences(run, picked);
    t.diagnostic(`${SHOWS_PER_DOC} shows and one eval of each document, then ${change.what}, then an eval of each; ${seen.compared} evals compared against ${seen.scenarios} fresh hub${seen.scenarios === 1 ? '' : 's'}`);
    assert.ok(seen.difference === null, `AC1 ${AC[1]}: after ${change.what}, ${seen.difference?.text}`);
  });
}
