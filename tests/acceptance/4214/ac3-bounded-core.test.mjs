import assert from 'node:assert/strict';
import test from 'node:test';
import { ASK, coreCount, DOCS, footprintBytes, idleSessionStartsAndEnds, LIVE, machineLoad, openCore, OTHER_READING, READING, readingAt, residentBytes, revisionsRead, sendOk, sessionId, showBinary, showMany, startingRecord, worldOf } from './core.mjs';
import { AC, FIRST_SHOWS, judgeBounded, SHOWS } from './judge.mjs';

const IDLE = 2001;
const MARK_IDLE = 2002;
const DREW = 3;

const changes = [
  ['the same world sent again', (s) => s],
  ['an idle session starts', (s) => ({ ...s, live: [...s.live, IDLE] })],
  ['an idle session ends', (s) => ({ ...s, live: s.live.filter((i) => i !== IDLE) })],
  ['a session that drew ends', (s) => ({ ...s, live: s.live.filter((i) => i !== DREW) })],
  ['a reading no document names changes', (s) => ({ ...s, record: { ...s.record, [OTHER_READING]: readingAt(2, 2000) } })],
  ['a reading one document binds takes a new value', (s) => ({ ...s, record: { ...s.record, [READING]: readingAt(13, 2000) } })],
  ['that reading takes its next value', (s) => ({ ...s, record: { ...s.record, [READING]: readingAt(14, 3000) } })],
  ['an ask one document names in its description is answered', (s) => ({ ...s, record: { ...s.record, [ASK]: { session: sessionId(0), state: 'done' } } })],
  ['a session that drew starts again', (s) => ({ ...s, live: [...s.live, DREW] })],
  ['a plug-in registers a check kind', (s) => ({ ...s, more: { installed: [{ slot: 'check.kind@1', fill: 'x.check', kit: { verdict: null } }] } })],
];

test(`AC3 ${AC[3]} after ${SHOWS} shows of four six-item documents, no line plays more calls than the core holds documents plus one, and the core's footprint is within 16 MiB of its footprint after ${FIRST_SHOWS}`, { timeout: 18 * 60_000 }, async (t) => {
  showBinary();
  const core = openCore();
  try {
    const load = { start: machineLoad() };
    let state = { live: LIVE, record: startingRecord(), more: {} };
    await sendOk(core, { world: worldOf(state) }, 'the starting world');
    const marks = [];
    const mark = async (shows) => {
      await idleSessionStartsAndEnds(core, MARK_IDLE, `after ${shows} shows`);
      marks.push({ shows, footprint: footprintBytes(core.pid), resident: residentBytes(core.pid) });
    };
    await showMany(core, SHOWS, { onShow: async (k) => { if (k === FIRST_SHOWS) await mark(k); } });
    await mark(SHOWS);
    for (const [what, change] of changes) {
      state = change(state);
      await sendOk(core, { world: worldOf(state) }, `the world line where ${what}`);
      await sendOk(core, revisionsRead(1), `the read after ${what}`);
    }
    load.end = machineLoad();
    const verdict = judgeBounded({ lines: core.lines, docs: DOCS.length, marks, load, cores: coreCount() });
    t.diagnostic(verdict.reading);
    if (verdict.blocked) throw Error(`BLOCKED: ${verdict.blocked}`);
    if (verdict.inconclusive) throw Error(`INCONCLUSIVE: ${verdict.inconclusive}`);
    assert.deepEqual(verdict.problems, [], `AC3 ${AC[3]}: ${verdict.problems.join('; ')}`);
  } finally {
    await core.close();
  }
});
