import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { scratch } from './scratch.mjs';

const REPO = fileURLToPath(new URL('../', import.meta.url));
const LINT = join(REPO, 'scripts/module-lists-lint.mjs');
const CATALOG = 'crates/deep-module-catalog/src/lib.rs';

const lint = (t, files) => spawnSync(process.execPath, [LINT, '--root', scratch(t, 'deep-module-lists-', files)], { encoding: 'utf8' });
const lintHost = (t, host) => lint(t, { [CATALOG]: readFileSync(join(REPO, CATALOG)), 'crates/deep-host/src/lib.rs': host });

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
  const run = lint(t, { [CATALOG]: 'pub fn modules() {}\n' });
  assert.equal(run.status, 2, run.stdout);
  assert.match(run.stdout, /^BLOCKED module lists: /m);
});

test('module-lists-lint passes a host that takes its set from the catalog and wraps one module', (t) => {
  const run = lintHost(t, 'fn sealed() -> Vec<Module> {\n    deep_module_catalog::modules("full").unwrap()\n}\n\nfn wrapped() -> Module {\n    let mut m = deep_canvas_motion::module::module();\n    m.register = |r| (deep_canvas_motion::module::module().register)(r);\n    m\n}\n');
  assert.equal(run.status, 0, run.stdout);
  assert.match(run.stdout, /^PASS module lists: \d+ shipped modules/m);
});
