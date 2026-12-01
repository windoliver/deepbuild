import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const referenceMac = process.platform === 'darwin' && process.arch === 'arm64';
const linuxSymbols = (...math) => ['malloc', 'memcpy', 'sqrt', 'sqrtf', ...math].map((name) => `                 U ${name}@GLIBC_2.17`).join('\n');

function readingOf(t, symbols) {
  const folder = mkdtempSync(join(tmpdir(), 'physics-build-host-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const file = join(folder, 'undefined.txt');
  writeFileSync(file, `${symbols}\n`);
  return spawnSync(process.execPath, [join(root, 'scripts', 'physics-build.mjs'), '--undefined', file], { cwd: root, encoding: 'utf8' });
}

test('off the arm64 reference Mac a binary that imports no float remainder passes with the row named as not judged, and one that imports sinf still fails', { skip: referenceMac && 'this host is the arm64 reference Mac, where a row the binary does not import is stale (tests/acceptance/2434)' }, (t) => {
  const without = readingOf(t, linuxSymbols());
  assert.equal(without.status, 0, without.stdout + without.stderr);
  assert.match(without.stdout, /^PASS physics-build: .*NOT JUDGED on \S+ \S+, which is not the arm64 reference Mac: whether the row for float-remainder in scripts\/physics-imports\.json is stale$/m);
  const sine = readingOf(t, linuxSymbols('sinf'));
  assert.equal(sine.status, 1, sine.stdout + sine.stderr);
  assert.match(sine.stdout, /^FAIL sinf: /m);
  assert.doesNotMatch(sine.stdout, /stale|PASS/);
});
