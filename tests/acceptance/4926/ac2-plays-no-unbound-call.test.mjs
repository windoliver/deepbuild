import assert from 'node:assert/strict';
import test from 'node:test';
import { AC, BOUND, keptCallsPlayed, playChanges, showBinary, SHOWS_PER_DOC, UNNAMED } from './evals.mjs';

test(`AC2 ${AC[2]} after a new value of a reading no document names, and after a new value of a reading one document binds, neither the world line nor the next call plays a kept call of a document that doesn't bind the reading`, { timeout: 20 * 60_000 }, async (t) => {
  showBinary();
  const run = await playChanges([UNNAMED, BOUND]);
  const seen = run.after.map(keptCallsPlayed);
  for (const s of seen) t.diagnostic(`after ${s.what}: the world line played ${JSON.stringify(s.world)}, the next call (an eval of ${s.nextDoc}) ${JSON.stringify(s.next)}`);
  const wrong = seen.filter((s) => s.others.length).map((s) => `after ${s.what}, the world line and the next call (an eval of ${s.nextDoc}) played ${s.others.length} kept call${s.others.length === 1 ? '' : 's'} of documents that don't bind it: ${JSON.stringify(s.others)}`);
  assert.deepEqual(wrong, [], `AC2 ${AC[2]} with ${SHOWS_PER_DOC} shows and an eval of each of four documents kept: ${wrong.join('; ')}`);
});
