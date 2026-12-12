import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { breakFile, linesStarting, plainPlugin, rowsPlugin, runStep, scratch } from './helpers.mjs';

function plainTrees(t, name, withBreak) {
  const dir = scratch(t, name);
  const last = join(dir, 'last'), root = join(dir, 'root');
  plainPlugin(last, '1.0.0', false);
  plainPlugin(root, '2.0.0', true);
  rowsPlugin(last, '1.0.0');
  rowsPlugin(root, '2.0.0');
  if (withBreak) breakFile(root, '1996-plain', { tool: 'stub-plain', from: '1.0.0', to: '2.0.0', bounds: [] });
  return runStep(['check', '--root', root, '--last', last]);
}

function inconclusive(r) {
  for (const fixture of ['fx-one', 'fx-two']) {
    const row = new RegExp(`^\\s+${fixture} text: unmeasured\\b.*$`, 'm').exec(r.stdout);
    assert.ok(row && row[0].includes('test.plain'), `the report gives ${fixture}'s text as unmeasured, naming the kind test.plain:\n${r.shown}`);
  }
  const lines = linesStarting(r.stdout, 'INCONCLUSIVE tool versions: stub-plain 1.0.0 -> 2.0.0: ');
  assert.ok(lines.some((l) => l.includes('test.plain')), `an INCONCLUSIVE line for stub-plain 1.0.0 -> 2.0.0 names the kind test.plain:\n${r.shown}`);
  assert.equal(linesStarting(r.stdout, 'PASS tool versions: stub-plain').length, 0, `no PASS line for stub-plain:\n${r.shown}`);
  assert.equal(linesStarting(r.stdout, 'PASS tool versions: stub-rows 1.0.0 -> 2.0.0').length, 1, `the unchanged measured tool beside it still passes:\n${r.shown}`);
  assert.equal(r.status, 3, `the step is INCONCLUSIVE (exit 3), never PASS:\n${r.shown}`);
}

test('#1996.c4da52aa a kind that registers no delta measure reports a changed output as unmeasured, and the step is INCONCLUSIVE for that tool, never PASS', (t) => {
  const r = plainTrees(t, 'unmeasured', false);
  t.diagnostic(r.shown);
  inconclusive(r);
});

test('#1996.c4da52aa an unmeasured change stays INCONCLUSIVE with a break file that names the tool and both versions, naming the kind', (t) => {
  const r = plainTrees(t, 'unmeasured-break', true);
  t.diagnostic(r.shown);
  inconclusive(r);
});
