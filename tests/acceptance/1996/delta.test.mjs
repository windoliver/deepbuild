import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { STEP, escape, linesStarting, releaseCommands, rowsPlugin, runStep, scratch } from './helpers.mjs';

const HEAD = 'TOOL stub-rows 1.0.0 -> 2.0.0';

test('#1996.20a73f17 the release preflight has a step that reruns changed job tools under both versions', () => {
  const { lanes, shown } = releaseCommands();
  const step = lanes.find((l) => l.commands.some((c) => c[0] === STEP && c.includes('check')));
  assert.ok(step, `no release lane in scripts/lanes.mjs runs node ${STEP} check; release lanes: ${shown}`);
});

test('#1996.20a73f17 a stub tool whose versions 1 and 2 give the same bytes on its 3 fixtures passes with no break file, and the report says 0 of 3 changed', (t) => {
  const dir = scratch(t, 'same');
  const last = join(dir, 'last'), root = join(dir, 'root');
  rowsPlugin(last, '1.0.0');
  rowsPlugin(root, '2.0.0');
  const r = runStep(['check', '--root', root, '--last', last]);
  t.diagnostic(r.shown);
  assert.match(r.stdout, new RegExp(`^${escape(HEAD)} .*: 0 of 3 changed$`, 'm'), `the report names stub-rows 1.0.0 -> 2.0.0 with 0 of 3 changed:\n${r.shown}`);
  for (const fixture of ['fx-alpha', 'fx-beta', 'fx-gamma']) assert.match(r.stdout, new RegExp(`^\\s+${fixture} rows: equal bytes$`, 'm'), `the report gives ${fixture}'s rows as equal bytes:\n${r.shown}`);
  assert.equal(linesStarting(r.stdout, 'FAIL ').length, 0, `no FAIL line:\n${r.shown}`);
  assert.ok(linesStarting(r.stdout, 'PASS tool versions: stub-rows 1.0.0 -> 2.0.0').length === 1, `one PASS line for stub-rows 1.0.0 -> 2.0.0:\n${r.shown}`);
  assert.equal(r.status, 0, `the step passes:\n${r.shown}`);
});

test('#1996.20a73f17 a planted version 2 that flips one output byte fails without a break file, naming the tool, both versions and the fixture', (t) => {
  const dir = scratch(t, 'flip');
  const last = join(dir, 'last'), root = join(dir, 'root');
  rowsPlugin(last, '1.0.0');
  rowsPlugin(root, '2.0.0', true);
  const r = runStep(['check', '--root', root, '--last', last]);
  t.diagnostic(r.shown);
  assert.doesNotMatch(r.stdout, /0 of 3 changed/, `the flipped byte breaks "0 of 3 changed":\n${r.shown}`);
  assert.match(r.stdout, new RegExp(`^${escape(HEAD)} .*: 1 of 3 changed$`, 'm'), `the report says 1 of 3 changed:\n${r.shown}`);
  const fails = linesStarting(r.stdout, 'FAIL tool versions: stub-rows 1.0.0 -> 2.0.0: ');
  assert.ok(fails.some((l) => l.includes('fx-beta')), `a FAIL line names stub-rows, 1.0.0, 2.0.0 and the fixture fx-beta:\n${r.shown}`);
  assert.equal(linesStarting(r.stdout, 'PASS tool versions: stub-rows').length, 0, `no PASS line for stub-rows:\n${r.shown}`);
  assert.equal(r.status, 1, `the step fails:\n${r.shown}`);
});
