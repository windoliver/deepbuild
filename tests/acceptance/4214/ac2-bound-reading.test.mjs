import assert from 'node:assert/strict';
import test from 'node:test';
import { BOUND_DOC, coreCount, docId, machineLoad, openCore, READING, readingAt, revisionsRead, sendOk, showBinary, showMany, startingRecord, worldOf } from './core.mjs';
import { AC, judgeBoundReading, KEPT_CALLS } from './judge.mjs';

const SHOWS_TIMED = 20;

test(`AC2 ${AC[2]} with ${KEPT_CALLS} kept calls on four documents, after a new value of a reading one document binds, the next call plays no call of another document and answers within one show of that document`, { timeout: 18 * 60_000 }, async (t) => {
  showBinary();
  const core = openCore();
  try {
    await sendOk(core, { world: worldOf() }, 'the starting world');
    const shows = [];
    await showMany(core, KEPT_CALLS, { onShow: (_, n, sent) => { if (n === BOUND_DOC) shows.push(sent.ms); } });
    await sendOk(core, revisionsRead(BOUND_DOC), 'a warm read of the bound document');
    const load = { start: machineLoad() };
    const world = await sendOk(core, { world: worldOf({ record: { ...startingRecord(), [READING]: readingAt(13, 2000) } }) }, `the world with a new value of ${READING}`);
    const next = await sendOk(core, revisionsRead(BOUND_DOC), `the next call, a revisions read of ${docId(BOUND_DOC)}`);
    load.end = machineLoad();
    const verdict = judgeBoundReading({ shows: shows.slice(-SHOWS_TIMED), world, next, boundDoc: docId(BOUND_DOC), load, cores: coreCount() });
    t.diagnostic(verdict.reading);
    if (verdict.blocked) throw Error(`BLOCKED: ${verdict.blocked}`);
    if (verdict.inconclusive) throw Error(`INCONCLUSIVE: ${verdict.inconclusive}`);
    assert.deepEqual(verdict.problems, [], `AC2 ${AC[2]}: ${verdict.problems.join('; ')}`);
  } finally {
    await core.close();
  }
});
