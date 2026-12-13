import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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

function readingOfWindowsBuild(t, build, pdb = build) {
  const target = mkdtempSync(join(tmpdir(), 'physics-build-pe-'));
  t.after(() => rmSync(target, { recursive: true, force: true }));
  mkdirSync(join(target, 'debug'));
  const fixture = (file) => join(root, 'tests', 'fixtures', 'physics-pe', file);
  copyFileSync(fixture(`${build}.exe`), join(target, 'debug', process.platform === 'win32' ? 'deep-physics.exe' : 'deep-physics'));
  copyFileSync(fixture(`${pdb}.pdb`), join(target, 'debug', 'deep_physics.pdb'));
  return spawnSync(process.execPath, [join(root, 'scripts', 'physics-build.mjs')], { cwd: root, encoding: 'utf8', env: { ...process.env, CARGO_TARGET_DIR: target } });
}

test('a Windows build is read from its import table and its own PDB: sinf linked in from a static library fails naming it, the float remainder imported passes by its row, and another build\'s PDB is never read', (t) => {
  const linked = readingOfWindowsBuild(t, 'linked');
  assert.equal(linked.status, 1, linked.stdout + linked.stderr);
  assert.match(linked.stdout, /^FAIL sinf: \S+ imports sinf from the system's math library/m);
  assert.doesNotMatch(linked.stdout, /^FAIL float-remainder/m);
  const remainder = readingOfWindowsBuild(t, 'remainder');
  assert.equal(remainder.status, 0, remainder.stdout + remainder.stderr);
  assert.match(remainder.stdout, /^PASS physics-build: .* and float-remainder by its row$/m);
  const stale = readingOfWindowsBuild(t, 'remainder', 'linked');
  assert.equal(stale.status, 2, stale.stdout + stale.stderr);
  assert.match(stale.stdout, /^BLOCKED physics-build: \S+ can't be read for the math functions it imports/m);
});

test('off the arm64 reference Mac a binary that imports no float remainder passes with the row named as not judged, and one that imports sinf still fails', { skip: referenceMac && 'this host is the arm64 reference Mac, where a row the binary does not import is stale (tests/acceptance/2434)' }, (t) => {
  const without = readingOf(t, linuxSymbols());
  assert.equal(without.status, 0, without.stdout + without.stderr);
  assert.match(without.stdout, /^PASS physics-build: .*NOT JUDGED on \S+ \S+, which is not the arm64 reference Mac: whether the row for float-remainder in scripts\/physics-imports\.json is stale$/m);
  const sine = readingOf(t, linuxSymbols('sinf'));
  assert.equal(sine.status, 1, sine.stdout + sine.stderr);
  assert.match(sine.stdout, /^FAIL sinf: /m);
  assert.doesNotMatch(sine.stdout, /stale|PASS/);
});
