import assert from 'node:assert/strict';
import test from 'node:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { footprint, proof, scratch, show } from '../569/helpers.mjs';
import { KEY, assertFolderHoldsOnly, assertKeptAsReported, assertReported, beforeRowOf, nodeFixScene, nodeTwinScene, proofEndedBySigtermOnceReported, reportLines, stateRows, vitestFixScene } from './helpers.mjs';

const AT_ASSERTION = 'failed on the merge base at its assertion';

test('#6309.bce1318b proof before on a vitest fix keeps the base and the change report.json and errors.jsonl in the named folder, each with the SHA-256 and size of its REPORT line', (t) => {
  const { scene, key } = vitestFixScene(t);
  const folder = scratch(t, 'deep-proof-6309-reports-');
  const result = proof(scene, ['before'], { [KEY]: folder });
  const context = show(result);
  assert.equal(result.status, 0, context);
  assert.ok(result.lines.includes(`PASS before: ${key}: ${AT_ASSERTION}`), context);
  const reports = reportLines(result.lines);
  assertReported(reports, 'base', ['report.json', 'errors.jsonl'], context);
  assertReported(reports, 'change', ['report.json', 'errors.jsonl'], context);
  assert.equal(reports.length, 4, context);
  assertKeptAsReported(folder, reports, context);
  assertFolderHoldsOnly(folder, reports, context);
});

test('#6309.e99910a8 proof before on a node --test fix keeps the base and the change report.jsonl as their REPORT lines say, and prints no twin REPORT line', (t) => {
  const { scene, key } = nodeFixScene(t);
  const folder = scratch(t, 'deep-proof-6309-reports-');
  const result = proof(scene, ['before'], { [KEY]: folder });
  const context = show(result);
  assert.equal(result.status, 0, context);
  assert.ok(result.lines.includes(`PASS before: ${key}: ${AT_ASSERTION}`), context);
  const reports = reportLines(result.lines);
  assertReported(reports, 'base', ['report.jsonl'], context);
  assertReported(reports, 'change', ['report.jsonl'], context);
  assert.equal(reports.length, 2, context);
  assertKeptAsReported(folder, reports, context);
  assertFolderHoldsOnly(folder, reports, context);
});

test('#6309.e99910a8 proof before on new code proven by a twin keeps the report.jsonl of the twin run under the side twin:<name>, as its REPORT line says', (t) => {
  const { scene, key, twin } = nodeTwinScene(t);
  const folder = scratch(t, 'deep-proof-6309-reports-');
  const result = proof(scene, ['before'], { [KEY]: folder });
  const context = show(result);
  assert.equal(result.status, 0, context);
  assert.ok(result.lines.includes(`PASS before: ${key}: failed on ${twin} at its assertion`), context);
  const reports = reportLines(result.lines);
  assertReported(reports, `twin:${twin}`, ['report.jsonl'], context);
  assertReported(reports, 'change', ['report.jsonl'], context);
  assert.deepEqual(reports.filter(({ side }) => !['base', 'change', `twin:${twin}`].includes(side)), [], context);
  assertKeptAsReported(folder, reports, context);
  assertFolderHoldsOnly(folder, reports, context);
});

test('#6309.50fc032b proof before with DEEP_PROOF_REPORTS unset prints no REPORT line, makes no folder in the repository, and gives the merge base rows and exit code', (t) => {
  const { scene, key } = nodeFixScene(t);
  const before = footprint(scene.cwd);
  const result = proof(scene, ['before'], { [KEY]: undefined });
  const context = show(result);
  assert.deepEqual(result.lines.filter((line) => line.startsWith('REPORT')), [], context);
  assert.deepEqual(stateRows(result), [`PASS before: ${key}: ${AT_ASSERTION}`], context);
  assert.equal(result.status, 0, context);
  assert.equal(footprint(scene.cwd), before, context);
});

test('#6309.b778fb25 proof before whose DEEP_PROOF_REPORTS folder cannot be written prints a BLOCKED line naming the folder, exits non-zero and still prints the before row', (t) => {
  const { scene, key } = nodeFixScene(t);
  const file = join(scratch(t, 'deep-proof-6309-reports-'), 'a-file');
  writeFileSync(file, 'no folder\n');
  const folder = join(file, 'reports');
  const result = proof(scene, ['before'], { [KEY]: folder });
  const context = show(result);
  assert.ok(result.lines.some((line) => line.startsWith('BLOCKED') && line.includes(folder)), context);
  assert.ok(typeof result.status === 'number' && result.status !== 0, context);
  assert.ok(beforeRowOf(result, key), context);
});

test('#6309.65d50096 proof before ended by SIGTERM once the base REPORT line is printed leaves the base report.jsonl in the folder, as that line says', { timeout: 600_000 }, async (t) => {
  const { scene } = nodeFixScene(t);
  const folder = scratch(t, 'deep-proof-6309-reports-');
  const result = await proofEndedBySigtermOnceReported(scene, folder, 'base', 'report.jsonl');
  const context = show(result);
  assert.equal(result.signalled, true, context);
  assert.ok(result.signal === 'SIGTERM' || result.status !== 0, context);
  const base = reportLines(result.lines).filter(({ side }) => side === 'base');
  assertReported(base, 'base', ['report.jsonl'], context);
  assertKeptAsReported(folder, base, context);
});
