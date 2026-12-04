import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { build, root, TOOL } from './helpers.mjs';

const AC2 = '#4458.ac2';
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const target = realpathSync(mkdtempSync(join(tmpdir(), 'ts4458-check-target-')));

test(`${AC2} node scripts/typeset-wasm.mjs --check exits 0 when the committed typeset.wasm is what the build writes`, { timeout: 45 * 60_000 }, () => {
  const committed = readFileSync(TOOL);
  const run = build(root, target, ['--check']);
  assert.equal(run.status, 0, `${AC2}: --check exited ${run.status} with the committed module ${sha256(committed)}: ${(run.error?.message ?? run.stdout + run.stderr).slice(-4000)}`);
  assert.deepEqual(readFileSync(TOOL), committed, `${AC2}: --check changed the committed typeset.wasm`);
});

test(`${AC2} --check exits non-zero and names typeset.wasm and both sha256 when the committed module is a planted stale one`, { timeout: 45 * 60_000 }, () => {
  const committed = readFileSync(TOOL);
  const stale = Buffer.concat([committed, Buffer.from([0])]);
  try {
    writeFileSync(TOOL, stale);
    const run = build(root, target, ['--check']);
    const output = `${run.stdout}${run.stderr}`;
    assert.ok(run.status !== 0 && run.status !== null, `${AC2}: --check exited ${run.status} with a stale committed module`);
    assert.match(output, /typeset\.wasm/, `${AC2}: --check output does not name typeset.wasm: ${output.slice(-2000)}`);
    assert.ok(output.includes(sha256(stale)), `${AC2}: --check output does not print the stale module's sha256 ${sha256(stale)}: ${output.slice(-2000)}`);
    assert.ok(output.includes(sha256(committed)), `${AC2}: --check output does not print the built module's sha256 ${sha256(committed)}: ${output.slice(-2000)}`);
    assert.deepEqual(readFileSync(TOOL), stale, `${AC2}: --check overwrote the committed typeset.wasm`);
  } finally {
    writeFileSync(TOOL, committed);
  }
});
