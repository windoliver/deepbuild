import assert from 'node:assert/strict';
import test from 'node:test';
import { coreCount, idleSessionStartsAndEnds, machineLoad, openCore, revisionsRead, sendOk, showBinary, showMany, worldOf } from './core.mjs';
import { AC, judgeIdleEnd, KEPT_CALLS } from './judge.mjs';

const IDLE = 2000;
const WARM_READS = 5;

test(`AC1 ${AC[1]} with ${KEPT_CALLS} kept calls on four documents, the first read after an idle session's end answers within twice a warm read's time`, { timeout: 18 * 60_000 }, async (t) => {
  showBinary();
  const core = openCore();
  try {
    await sendOk(core, { world: worldOf() }, 'the starting world');
    await showMany(core, KEPT_CALLS);
    const load = { start: machineLoad() };
    const warm = [];
    for (let i = 0; i < WARM_READS; i += 1) warm.push((await sendOk(core, revisionsRead(1), `warm read ${i + 1}`)).ms);
    const cold = await idleSessionStartsAndEnds(core, IDLE, `after ${KEPT_CALLS} shows`);
    load.end = machineLoad();
    const verdict = judgeIdleEnd({ warm, cold, load, cores: coreCount() });
    t.diagnostic(verdict.reading);
    if (verdict.inconclusive) throw Error(`INCONCLUSIVE: ${verdict.inconclusive}`);
    assert.deepEqual(verdict.problems, [], `AC1 ${AC[1]}: ${verdict.problems.join('; ')}`);
  } finally {
    await core.close();
  }
});
