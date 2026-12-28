import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const CHECKOUT = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const GRAPH = 'tests/acceptance/1895-redraft-kit/kit-graph.test.mjs';

test("a file its folder's lane file names slow runs under the hour's cap, and every other file under 20 minutes", async () => {
  const { fileCap, laneLists } = await import('../scripts/proof-runs.mjs');
  const { slow } = await import('../scripts/lanes.mjs');
  const lists = laneLists(CHECKOUT);
  assert.ok(lists.slow.includes(GRAPH), `${GRAPH} is slow by its folder's lane file`);
  assert.equal(fileCap(GRAPH, lists.slow), 60 * 60_000);
  const listedOnly = 'tests/acceptance/1113/before.test.mjs';
  assert.ok(slow.includes(listedOnly) && !lists.slow.includes(listedOnly), `${listedOnly} is slow on the lane lists, by no lane file`);
  assert.equal(fileCap(listedOnly, lists.slow), 20 * 60_000);
  assert.equal(fileCap('tests/acceptance/1895-redraft-kit/kit-loop.test.mjs', lists.slow), 20 * 60_000);
});
