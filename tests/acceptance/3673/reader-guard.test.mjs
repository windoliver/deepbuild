import assert from 'node:assert/strict';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { CAP, REPO, node, shown, tempDir } from './helpers.mjs';

const GUARD = join(REPO, 'scripts/record-reader-guard.mjs');

test('#3673.da3999d3 node scripts/record-reader-guard.mjs exits 0 on the checkout', { timeout: CAP }, async () => {
  const ran = await node([GUARD]);
  assert.doesNotMatch(ran.stdout, /^FAIL record reader\b/m, `the guard fails on the checkout\n${shown(ran)}`);
  assert.match(ran.stdout, /^PASS record reader\b/m, shown(ran));
  assert.equal(ran.code, 0, shown(ran));
});

test('#3673.198485dc a second file in crates/deep-app/src that names events.read fails the record reader guard, naming the file', { timeout: CAP }, async () => {
  const root = tempDir('guard');
  const source = join(root, 'crates/deep-app/src');
  mkdirSync(source, { recursive: true });
  cpSync(join(REPO, 'crates/deep-app/src'), source, { recursive: true });
  const control = await node([GUARD, '--root', root]);
  assert.equal(control.code, 0, `the guard fails on an unchanged copy of crates/deep-app/src, so the plant below proves nothing\n${shown(control)}`);
  writeFileSync(join(source, 'second_reader.rs'), 'pub fn read(hub: &crate::Hub) {\n    hub.call("events.read", ());\n}\n');
  const planted = await node([GUARD, '--root', root]);
  assert.match(planted.stdout, /^FAIL record reader: crates\/deep-app\/src\/second_reader\.rs: .*events\.read/m, `a second reader naming events.read passed the guard\n${shown(planted)}`);
  assert.equal(planted.code, 1, shown(planted));
});
