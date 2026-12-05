import assert from 'node:assert/strict';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { BUSY, CORES, QUIET, SLOW, ask, dump, fixture, issueBody, markOf, marked, marksOf, merge, openWindow, recordsOf, rowOf, sandbox, statesOf, tableLog, windowEntry, writeIssue } from './helpers.mjs';

const PENDING = 9521, READY = 9522;
const UNPROVEN = { done: false, text: "The fixture's screen reads right in a narrow window" };
const box = sandbox(after);

async function play() {
  const repo = fixture(box, [PENDING, READY]);
  writeIssue(box, PENDING, issueBody(PENDING, UNPROVEN));
  writeIssue(box, READY, issueBody(READY));
  const m0 = await marked(box, repo);
  const pending = merge(repo, { branch: 'pending', from: m0, number: PENDING, files: { 'notes/pending.md': 'Its screen is still unproven.\n' } });
  const ready = merge(repo, { branch: 'ready', from: pending.commit, number: READY, files: { 'notes/ready.md': 'Its other criteria are proven.\n' } });
  const samples = join(box.dir, 'busy.samples');
  const busy = openWindow(box, repo, BUSY, { wait: 0.15, samples, name: 'the window on a busy machine' }); // deadline: past the five-second reading, so the request is decided by it
  await busy.ended;
  const left = { records: recordsOf(box), mark: markOf(box), samples: marksOf(samples), states: statesOf(box, [PENDING, READY]), log: tableLog(box) };
  const reopened = ask(box, repo, 'build', { name: 'after-the-busy-window', seconds: 0, wait: 0.1 }); // deadline: nothing is held, so it is granted at once
  await reopened.ended;
  const next = openWindow(box, repo, QUIET, { wait: 2, name: 'the next window, on a quiet machine' }); // deadline: nothing is held, so only the five-second reading
  await next.ended;
  return { m0, pending, ready, busy, left, reopened, next, records: recordsOf(box), states: statesOf(box, [PENDING, READY]) };
}
let played;
const scene = () => (played ??= play());

test('#1116 scope: a window whose timed request gets no grant because under half the cores are idle measures nothing, reopens, and leaves its commit open for the next window', SLOW, async () => {
  const s = await scene();
  assert.equal(s.busy.status, 3, `${s.busy.name}, with ${BUSY.idle} of ${CORES} cores idle though the load reads ${BUSY.load}, must get no grant and end 3\n${dump(box, s.busy)}`);
  assert.match(s.busy.output, /INCONCLUSIVE no grant/, `${s.busy.name} must say it got no grant\n${dump(box, s.busy)}`);
  assert.equal(windowEntry(s.left.log, 'window-open', s.busy), undefined, `${s.busy.name} opened\n${dump(box, s.busy)}`);
  assert.deepEqual(s.left.samples, [], `${s.busy.name} took samples`);
  assert.deepEqual(Object.keys(s.left.records), [], `${s.busy.name} left records: ${Object.keys(s.left.records).join(', ')}`);
  assert.equal(s.left.mark, s.m0, `${s.busy.name} moved the mark past commits it never measured`);
  assert.deepEqual(s.left.states, { [PENDING]: 'OPEN', [READY]: 'OPEN' }, `${s.busy.name} settled an issue it never measured`);
  const started = marksOf(s.reopened.marks).find(({ what }) => what === 'start');
  assert.ok(s.reopened.status === 0 && started, `${s.reopened.name}, asked once the busy window ended, never started; it ended ${s.reopened.status}\n${dump(box, s.reopened)}`);
  assert.equal(s.next.status, 0, `${s.next.name} must end 0\n${dump(box, s.next)}`);
  for (const merged of [s.pending, s.ready]) {
    assert.ok(rowOf(s.records[merged.commit])?.sides?.base, `${s.next.name} didn't measure ${merged.commit}, left open by the busy window: ${JSON.stringify(s.records[merged.commit] ?? null)}\n${dump(box, s.next)}`);
  }
});

test("#1116 scope: a pass closes the commit's issue only when its other criteria are already proven", SLOW, async () => {
  const s = await scene();
  assert.equal(s.next.status, 0, `${s.next.name} must end 0\n${dump(box, s.next)}`);
  for (const merged of [s.pending, s.ready]) {
    assert.equal(rowOf(s.records[merged.commit])?.state, 'PASS', `${merged.commit} changes no bench and must read PASS: ${JSON.stringify(s.records[merged.commit] ?? null)}\n${dump(box, s.next)}`);
  }
  assert.equal(s.states[PENDING], 'OPEN', `the window closed #${PENDING}, whose other criterion is not yet proven`);
  assert.equal(s.states[READY], 'CLOSED', `the window left open #${READY}, whose budget passed and whose other criteria are proven`);
});
