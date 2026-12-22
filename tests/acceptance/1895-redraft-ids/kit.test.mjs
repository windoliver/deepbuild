import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import test from 'node:test';
import { kitVerdict, LEDGER, ledgerDigests, runCanvasKit, tidy } from '../1895/helpers.mjs';

const committed = readFileSync(LEDGER, 'utf8');
let run;
let written;
try {
  run = runCanvasKit();
  written = readFileSync(LEDGER, 'utf8');
} finally {
  writeFileSync(LEDGER, committed);
}

test('#1895.17c1d596 the canvas kit passes', () => {
  const { passed, line } = kitVerdict(run);
  assert.ok(passed, `scripts/canvas-kit.mjs exited ${run.status}: ${line ?? 'no verdict line'}\n${tidy(run.stdout).slice(-3000)}\n${tidy(run.stderr).slice(-3000)}`);
});

test('1895 the committed kit ledger holds the digests the kit computes now', () => {
  if (!kitVerdict(run).passed) throw new Error('BLOCKED: the kit did not pass, so its digests are not read');
  assert.deepEqual(ledgerDigests(committed), ledgerDigests(written));
});

test('1895 planted case: a kit run that reads FAIL is not a pass', () => {
  assert.equal(kitVerdict({ status: 1, stdout: 'scene3d: FAIL {"part":"fixtures"}\ncanvas kit: FAIL over core, scene3d (seed 7)\n' }).passed, false);
  assert.equal(kitVerdict({ status: 0, stdout: 'canvas kit: FAIL over core (seed 7)\n' }).passed, false);
  assert.equal(kitVerdict({ status: 0, stdout: 'canvas kit: PASS over core, text, look (seed 7)\n' }).passed, true);
});
