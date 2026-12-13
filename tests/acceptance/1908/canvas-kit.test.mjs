import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { assertTheRunWasGranted, describeRun, root, runUnderBuildGrant } from './helpers.mjs';

const LEDGER = join(root, 'crates/deep-show/kit-ledger.json');

test('#1908.2296f9bd the canvas kit (node scripts/canvas-kit.mjs) passes on this checkout', { timeout: 3_600_000 }, (t) => { // deadline: the kit builds deep-show and runs every canvas module's parts; both end inside an hour on a loaded machine
  const ledger = readFileSync(LEDGER);
  t.after(() => writeFileSync(LEDGER, ledger));
  const run = runUnderBuildGrant([process.execPath, join(root, 'scripts/canvas-kit.mjs')], { unset: ['CARGO_TARGET_DIR'] });
  assertTheRunWasGranted(run);
  const verdict = run.stdout.match(/^canvas kit: (\S+) over (.*)$/m);
  assert.ok(verdict, `the canvas kit printed no verdict\n${describeRun(run)}`);
  const modules = run.stdout.split('\n').filter((line) => /^\S+: (?!PASS)\S+ /.test(line) && !line.startsWith('canvas kit:'));
  assert.equal(verdict[1], 'PASS', `the canvas kit's verdict is ${verdict[1]}, not PASS:\n  ${modules.join('\n  ')}\n${describeRun(run)}`);
  assert.equal(run.status, 0, `the canvas kit printed PASS but exited ${run.status}\n${describeRun(run)}`);
});
