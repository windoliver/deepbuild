import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../', import.meta.url));
const LINT = join(REPO, 'scripts/module-lists-lint.mjs');

const lintHost = (t, host) => {
  const root = mkdtempSync(join(tmpdir(), 'deep-module-lists-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(join(REPO, 'crates/deep-module-catalog/src/lib.rs'), join(root, 'crates/deep-module-catalog/src/lib.rs'), { recursive: true });
  mkdirSync(join(root, 'crates/deep-host/src'), { recursive: true });
  writeFileSync(join(root, 'crates/deep-host/src/lib.rs'), host);
  return spawnSync(process.execPath, [LINT, '--root', root], { encoding: 'utf8' });
};

test('module-lists-lint fails a host function that builds two shipped modules itself', (t) => {
  const run = lintHost(t, 'fn sealed() -> Vec<Module> {\n    let mut out = vec![deep_canvas_marks::modules::text()];\n    out.push(deep_canvas_graph::module::module());\n    out\n}\n');
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stdout, /^FAIL module lists: crates\/deep-host\/src\/lib\.rs:1: fn sealed builds text, graph,/m);
});

test('module-lists-lint fails a list a function returns as a fixed-size array', (t) => {
  const run = lintHost(t, 'fn sealed() -> [Module; 2] {\n    [deep_canvas_marks::modules::text(), deep_canvas_marks::modules::look()]\n}\n');
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stdout, /^FAIL module lists: crates\/deep-host\/src\/lib\.rs:1: fn sealed builds text, look,/m);
});

test('module-lists-lint is BLOCKED by a catalog whose module arms it cannot read', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'deep-module-lists-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'crates/deep-module-catalog/src'), { recursive: true });
  writeFileSync(join(root, 'crates/deep-module-catalog/src/lib.rs'), 'pub fn modules() {}\n');
  const run = spawnSync(process.execPath, [LINT, '--root', root], { encoding: 'utf8' });
  assert.equal(run.status, 2, run.stdout);
  assert.match(run.stdout, /^BLOCKED module lists: /m);
});

test('module-lists-lint passes a host that takes its set from the catalog and wraps one module', (t) => {
  const run = lintHost(t, 'fn sealed() -> Vec<Module> {\n    deep_module_catalog::modules("full").unwrap()\n}\n\nfn wrapped() -> Module {\n    let mut m = deep_canvas_motion::module::module();\n    m.register = |r| (deep_canvas_motion::module::module().register)(r);\n    m\n}\n');
  assert.equal(run.status, 0, run.stdout);
  assert.match(run.stdout, /^PASS module lists: \d+ shipped modules/m);
});
