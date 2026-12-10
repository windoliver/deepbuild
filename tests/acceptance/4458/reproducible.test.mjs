import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { addCheckout, build, builtModule, cargoHome, pathsEmbeddedIn, removeCheckout, root, TOOL } from './helpers.mjs';

const AC1 = '#4458.ac1';
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

test(`${AC1} two checkouts of one commit at paths of different lengths build byte-identical typeset.wasm and neither embeds its checkout path or Cargo's home`, { timeout: 90 * 60_000 }, () => {
  const first = addCheckout(0);
  const second = addCheckout(23);
  try {
    assert.notEqual(first.dir.length, second.dir.length);
    const built = [first, second].map((checkout) => {
      const target = realpathSync(mkdtempSync(join(tmpdir(), 'ts4458-target-')));
      const run = build(checkout.dir, target);
      assert.equal(run.status, 0, `${AC1}: node scripts/typeset-wasm.mjs in ${checkout.dir} exited ${run.status}: ${(run.error?.message ?? run.stderr).slice(-4000)}`);
      return { dir: checkout.dir, bytes: builtModule(checkout.dir) };
    });
    for (const { dir, bytes } of built) {
      const leaked = pathsEmbeddedIn(bytes, [dir, cargoHome()]);
      assert.deepEqual(leaked, [], `${AC1}: the module built in ${dir} embeds ${leaked.join(', ')}`);
    }
    assert.equal(sha256(built[0].bytes), sha256(built[1].bytes), `${AC1}: ${first.dir} builds sha256 ${sha256(built[0].bytes)} but ${second.dir} builds ${sha256(built[1].bytes)}`);
  } finally {
    removeCheckout(first.dir);
    removeCheckout(second.dir);
  }
});

test(`${AC1} the committed typeset.wasm embeds neither this checkout's path nor Cargo's home nor a registry path`, () => {
  const bytes = readFileSync(TOOL);
  const leaked = pathsEmbeddedIn(bytes, [root, cargoHome(), '/.cargo/registry', '/.cargo/git']);
  assert.deepEqual(leaked, [], `${AC1}: the committed typeset.wasm embeds ${leaked.join(', ')}`);
});
