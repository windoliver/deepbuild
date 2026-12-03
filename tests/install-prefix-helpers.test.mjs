import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const REPO = join(import.meta.dirname, '..');

function installed(t) {
  const prefix = realpathSync(mkdtempSync(join(tmpdir(), 'deep-install-helpers-')));
  t.after(() => rmSync(prefix, { recursive: true, force: true }));
  const laid = spawnSync(process.execPath, [join(REPO, 'scripts', 'install-prefix.mjs'), '--prefix', prefix], { cwd: REPO, encoding: 'utf8', timeout: 600_000 });
  assert.equal(laid.status, 0, laid.stderr);
  return join(prefix, 'lib', 'node_modules', 'deepbuild');
}

const run = (tree, script) => spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: tree, encoding: 'utf8', timeout: 120_000 });

test('the installed tree lists a test file with its own lister', (t) => {
  const tree = installed(t);
  const listed = run(tree, `const { listSource } = await import(${JSON.stringify(join(tree, 'packages/checks-command/dist/listing.js'))});
console.log(JSON.stringify((await listSource("import { test } from 'vitest';\\ntest('adds', () => {});\\n", 'a.test.ts', ' > ')).map((l) => l.test)));
process.exit(0);`);
  assert.equal(listed.status, 0, listed.stderr);
  assert.deepEqual(JSON.parse(listed.stdout), ['adds']);
});

test('the installed tree continues a digest with its own SHA-256 helper', (t) => {
  const tree = installed(t);
  const digested = run(tree, `const { continueDigest } = await import(${JSON.stringify(join(tree, 'packages/evidence/dist/continuation.js'))});
async function* bytes() { yield new TextEncoder().encode('abc'); }
console.log((await continueDigest(undefined, bytes())).sha256);
process.exit(0);`);
  assert.equal(digested.status, 0, digested.stderr);
  assert.equal(digested.stdout.trim(), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
