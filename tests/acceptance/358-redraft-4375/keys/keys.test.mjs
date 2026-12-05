import assert from 'node:assert/strict';
import test from 'node:test';
import { childPids, requireMacos } from '../runtime.mjs';
import { drive, fieldProblems, foldProblems, scrollProblems, visibleProblems } from './keys-driver.mjs';
import { INSERT_AT, REBUILDS, ROWS, rowText } from './keys-panel.mjs';

const TAG = '#358.d4ccff93';
const holds = (problems) => assert.deepEqual(problems, [], `\n${problems.slice(0, 20).join('\n')}`);

let right;
let planted;
const rightRun = () => { requireMacos(); return (right ??= drive('check')); };
const plantedRun = () => { requireMacos(); return (planted ??= drive('planted', INSERT_AT)); };

test(`${TAG} the panel runs in the app's own process, one rebuild per command, over ${ROWS} rows then ${ROWS + 1}`, async () => {
  const { ready, checkPid, steps, v } = await rightRun();
  assert.equal(ready.ready, true);
  assert.equal(ready.origin, 'agent_built');
  assert.equal(ready.matching, 'by_key');
  assert.equal(ready.host_pid ?? null, null, `a process ${ready.host_pid} other than the check runs the panel`);
  assert.equal(ready.check_pid, checkPid, 'the check names a process other than itself');
  assert.equal(steps.length, REBUILDS);
  for (const { n, reply } of steps) {
    assert.equal(reply.host_pid ?? null, null, `rebuild ${n} came from a process other than the check`);
    assert.equal(reply.row_count, n >= INSERT_AT ? ROWS + 1 : ROWS, `rebuild ${n}'s row count`);
  }
  assert.equal(v.after[v.insertIndex], v.inserted);
});

test(`${TAG} through ${REBUILDS} rebuilds and the row inserted above the visible ones at rebuild ${INSERT_AT}, the scroll stays anchored to the same row key`, async () => {
  const { steps, v } = await rightRun();
  holds(steps.flatMap((s) => scrollProblems(v, s)));
  const at50 = steps[INSERT_AT - 1];
  assert.equal(at50.reply.scroll.anchor_key, at50.before.anchor, 'the anchor key holds across the insert');
  assert.equal(at50.reply.scroll.offset_px, (at50.before.index + 1) * v.rowH, 'the offset grew by the inserted row');
  assert.ok(!at50.reply.visible.some((r) => r.key === v.inserted), 'the inserted row is above the visible ones');
});

test(`${TAG} focus, the value, the caret and a composition in flight at rebuild ${INSERT_AT} follow the field by key on every rebuild, and an open fold stays open`, async () => {
  const { steps, v } = await rightRun();
  holds(steps.flatMap((s) => [...fieldProblems(v, s), ...foldProblems(v, s)]));
  assert.notEqual(steps[INSERT_AT - 1].reply.composition, null, 'a composition was in flight at the insert');
  assert.ok(steps.at(-1).expected.value.length > 50, 'the field took typing throughout');
});

test(`${TAG} the check that follows keys reports a pass and exits 0`, async () => {
  const { report, exit } = await rightRun();
  assert.deepEqual({ verdict: report.verdict, failures: report.failures }, { verdict: 'PASS', failures: [] });
  assert.equal(exit, 0);
});

test(`${TAG} planted: a check matching by position agrees through rebuild ${INSERT_AT - 1}, then at ${INSERT_AT} shifts the scroll by a row, drops focus, and fails naming the row and the field`, async () => {
  const { ready, steps, report, exit, v } = await plantedRun();
  assert.equal(ready.matching, 'by_position');
  assert.equal(ready.host_pid ?? null, null);
  holds(steps.slice(0, INSERT_AT - 1).flatMap((s) => [...scrollProblems(v, s), ...fieldProblems(v, s), ...foldProblems(v, s)]));
  const { reply, before } = steps[INSERT_AT - 1];
  const shifted = v.before[before.index - 1];
  assert.equal(reply.scroll?.anchor_key, shifted, `the same place now holds the row one above ${before.anchor}`);
  assert.equal(reply.scroll?.offset_px, before.index * v.rowH, 'matching by position leaves the offset where it was');
  holds(visibleProblems(v, INSERT_AT, reply, before.index));
  assert.equal(reply.visible[0].text, rowText(v, shifted, INSERT_AT), 'this is the script\'s tree of the rebuild');
  assert.notEqual(reply.focus_key, v.field, 'focus left the field');
  assert.equal(report.verdict, 'FAIL');
  const failures = report.failures ?? [];
  assert.ok(failures.length > 0 && failures.every((f) => f.rebuild === INSERT_AT), `failures only at rebuild ${INSERT_AT}: ${JSON.stringify(failures).slice(0, 400)}`);
  assert.ok(failures.some((f) => f.kind === 'scroll' && f.element === before.anchor), `a scroll failure names ${before.anchor}: ${JSON.stringify(failures).slice(0, 400)}`);
  assert.ok(failures.some((f) => f.kind === 'focus' && f.element === v.field), `a focus failure names ${v.field}: ${JSON.stringify(failures).slice(0, 400)}`);
  assert.notEqual(exit, 0);
});

test(`${TAG} the check starts no second process for the panel`, async () => {
  requireMacos();
  const { spawn } = await import('node:child_process');
  const { appWithRuntime } = await import('../runtime.mjs');
  const { drawValues, writeKeysPanel } = await import('./keys-panel.mjs');
  const child = spawn(appWithRuntime(), ['panel-keys', '--panel', writeKeysPanel(drawValues())], { stdio: ['pipe', 'pipe', 'inherit'] });
  try {
    await new Promise((resolve, reject) => { child.stdout.once('data', resolve); child.once('close', () => reject(new Error('BLOCKED: panel-keys exited before it was ready'))); });
    assert.deepEqual(childPids(child.pid), [], 'panel-keys started a second process for the panel');
  } finally { child.kill('SIGKILL'); }
});
