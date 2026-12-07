import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { root } from './runtime.mjs';

const BASE = '5aee255928bfdc3877e68fb932d04ccb0f208dc9';

function lockPackages(text) {
  return text.split('[[package]]').slice(1).map((block) => ({
    name: block.match(/^name = "([^"]+)"/m)?.[1],
    version: block.match(/^version = "([^"]+)"/m)?.[1],
  }));
}

function retiredPackages(packages) {
  return packages.filter(({ name, version }) => name === 'gpui-shell' || name === 'gpui-component' || name.startsWith('quickjs-jit')
    || name.startsWith('rquickjs') || name.startsWith('llrt_') || (name === 'cranelift-codegen' && version === '0.116.1'))
    .map(({ name, version }) => `${name}@${version}`);
}

function retiredVendorFolders(names) {
  return names.filter((name) => /^(?:quickjs-jit|rquickjs|llrt_|gpui-shell|gpui-component)/.test(name));
}

test('#4375.3f5a0861 Cargo.lock holds no gpui-shell, gpui-component, quickjs-jit-*, rquickjs, llrt_* or cranelift-codegen@0.116.1', () => {
  const found = retiredPackages(lockPackages(readFileSync(join(root, 'Cargo.lock'), 'utf8')));
  assert.deepEqual(found, [], `Cargo.lock still holds ${found.join(', ')}`);
});

test('#4375.3f5a0861 vendor/ holds no quickjs-jit-runtime, quickjs-jit-stdlib or other retired crate', () => {
  const found = retiredVendorFolders(readdirSync(join(root, 'vendor')));
  assert.deepEqual(found, [], `vendor/ still holds ${found.join(', ')}`);
});

test('#4375.3f5a0861 planted: the base commit\'s Cargo.lock and vendor/ are found holding the retired crates', () => {
  const lock = execFileSync('git', ['show', `${BASE}:Cargo.lock`], { cwd: root, encoding: 'utf8', maxBuffer: 1024 ** 3 });
  const found = retiredPackages(lockPackages(lock));
  for (const name of ['gpui-shell@0.11.0', 'gpui-component@0.11.0', 'quickjs-jit-runtime@0.14.1', 'quickjs-jit-stdlib@0.14.1', 'cranelift-codegen@0.116.1']) {
    assert.ok(found.includes(name), `the base's Cargo.lock holds ${name}, yet the reader missed it: ${found.join(', ')}`);
  }
  assert.ok(!found.includes('cranelift-codegen@0.136.5'), 'the reader counts the Cranelift sandbox@1 keeps, which the criterion doesn\'t name');
  const vendored = execFileSync('git', ['ls-tree', '--name-only', `${BASE}:vendor`], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  assert.deepEqual(retiredVendorFolders(vendored).sort(), ['quickjs-jit-runtime', 'quickjs-jit-stdlib']);
});
