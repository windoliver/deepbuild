import assert from 'node:assert/strict';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { QUIET, SLOW, WAIT_MS, bench, dump, fixture, ghCalls, issueBody, marked, marksOf, merge, openWindow, recordsOf, rowOf, sandbox, statesOf, tableLog, until, windowEntry, writeIssue } from './helpers.mjs';

const SLOWER = 9501, BESIDE = 9502, AFTER = 9503, DURING = 9504;
const THREE = [SLOWER, BESIDE, AFTER];
const box = sandbox(after);

async function play() {
  const repo = fixture(box, [...THREE, DURING]);
  for (const number of [...THREE, DURING]) writeIssue(box, number, issueBody(number));
  const m0 = await marked(box, repo);
  const slower = merge(repo, { branch: 'slower', from: m0, number: SLOWER, files: { 'bench.mjs': bench(2 * WAIT_MS) } });
  const beside = merge(repo, { branch: 'beside', from: m0, number: BESIDE, files: { 'notes/beside.md': 'Cut before the slower bench merged.\n' } });
  const later = merge(repo, { branch: 'after', from: slower.commit, number: AFTER, files: { 'notes/after.md': 'Cut after the slower bench merged.\n' } });
  const samples = join(box.dir, 'second.samples');
  const second = openWindow(box, repo, QUIET, { wait: 2, samples, name: 'the second window' }); // deadline: nothing is held, so only the five-second reading
  await until("the second window's first sample, or its end", () => marksOf(samples).length || second.done, 300_000); // deadline: its fetch and the first commit's copies
  const during = second.done ? null : { ...merge(repo, { branch: 'during', from: later.commit, number: DURING, files: { 'notes/during.md': 'Merged while a window ran.\n' } }), pushed: Date.now() };
  await second.ended;
  const then = { records: recordsOf(box), states: statesOf(box, [...THREE, DURING]), calls: ghCalls(box), log: tableLog(box) };
  const third = openWindow(box, repo, QUIET, { wait: 2, name: 'the third window' }); // deadline: nothing is held, so only the five-second reading
  await third.ended;
  return { commits: { slower, beside, later, during }, second, then, third, records: recordsOf(box), states: statesOf(box, [...THREE, DURING]) };
}
let played;
const scene = () => (played ??= play());

const named = (s) => ({ slower: s.commits.slower, beside: s.commits.beside, after: s.commits.later });

test('#1116.8e06730a three commits merged between windows get three records, each against its own merge base', SLOW, async () => {
  const s = await scene();
  assert.equal(s.second.status, 0, `${s.second.name} must measure the three commits and end 0\n${dump(box, s.second)}`);
  const three = named(s);
  assert.deepEqual(Object.keys(s.then.records).sort(), Object.values(three).map(({ commit }) => commit).sort(), `the window after three merges must leave one record for each of them\n${dump(box, s.second)}`);
  for (const [name, merged] of Object.entries(three)) {
    const record = s.then.records[merged.commit];
    assert.equal(record.commit, merged.commit, `the ${name} record names ${record.commit}, not its commit ${merged.commit}`);
    assert.equal(record.base, merged.base, `the ${name} commit ${merged.commit} was measured against ${record.base}, not its own merge base ${merged.base}`);
    const row = rowOf(record);
    assert.ok(row?.sides?.change && row?.sides?.base, `the ${name} record holds no measurement of the commit and its merge base: ${JSON.stringify(record)}`);
  }
});

test('#1116.dead61b9 a planted 2× regression in one of them leaves only that issue open, naming that commit', SLOW, async () => {
  const s = await scene();
  assert.equal(s.second.status, 0, `${s.second.name} must measure the three commits and end 0\n${dump(box, s.second)}`);
  const { slower, beside, after: later } = named(s);
  assert.equal(rowOf(s.then.records[slower.commit])?.state, 'FAIL', `the commit that doubles the bench's wait must read FAIL: ${JSON.stringify(s.then.records[slower.commit])}\n${dump(box, s.second)}`);
  for (const merged of [beside, later]) assert.equal(rowOf(s.then.records[merged.commit])?.state, 'PASS', `${merged.commit}, which changes no bench against its own merge base, must read PASS: ${JSON.stringify(s.then.records[merged.commit])}`);
  assert.deepEqual(Object.fromEntries(THREE.map((number) => [number, s.then.states[number]])), { [SLOWER]: 'OPEN', [BESIDE]: 'CLOSED', [AFTER]: 'CLOSED' }, `only #${SLOWER}, whose commit is the regression, stays open\n${JSON.stringify(s.then.calls)}`);
  const naming = s.then.calls.filter((args) => !['view', 'close'].includes(args[1]) && args.join('\n').includes(slower.commit));
  assert.ok(naming.some((args) => args.join('\n').includes(`#${SLOWER}`) || args[2] === String(SLOWER)), `nothing the window said of #${SLOWER} names the regressing commit ${slower.commit}: ${JSON.stringify(s.then.calls)}`);
  const blamed = s.then.calls.filter((args) => args[1] === 'create' && [beside, later].some(({ commit }) => args.join('\n').includes(commit.slice(0, 12))));
  assert.deepEqual(blamed, [], 'the window filed a regression against a commit that has none');
});

test('#1116.5aa02a5a a commit merged during a window is measured in the next one', SLOW, async () => {
  const s = await scene();
  const { during } = s.commits;
  assert.ok(during, `${s.second.name} ended before a commit could be merged during it\n${dump(box, s.second)}`);
  const close = windowEntry(s.then.log, 'window-close', s.second);
  assert.ok(close && during.pushed < Date.parse(close.at), `${during.commit} was not merged while ${s.second.name} was open\n${dump(box, s.second)}`);
  assert.equal(s.then.records[during.commit], undefined, `${s.second.name} measured ${during.commit}, merged after it began`);
  assert.equal(s.third.status, 0, `${s.third.name} must end 0\n${dump(box, s.third)}`);
  const record = s.records[during.commit];
  assert.ok(record, `${s.third.name} left no record for ${during.commit}, merged during the window before it\n${dump(box, s.third)}`);
  assert.equal(record.base, during.base, `${during.commit} was measured against ${record.base}, not its own merge base ${during.base}`);
  assert.ok(rowOf(record)?.sides?.change && rowOf(record)?.sides?.base, `the record of ${during.commit} holds no measurement: ${JSON.stringify(record)}`);
});
