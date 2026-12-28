import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { BASE, git, lockPackages, retiredPackages, retiredPatches, retiredVendorFolders, root } from './helpers.mjs';

const LOCK_LIMIT = 350;

test('#4382 AC1 Cargo.lock holds no gpui-*, wgpu@29, cocoa@0.25/0.26, objc2@0.5, cosmic-text, taffy@0.13 or resvg package', () => {
  const found = retiredPackages(lockPackages(readFileSync(join(root, 'Cargo.lock'), 'utf8')));
  assert.deepEqual(found, [], `Cargo.lock still holds ${found.join(', ')}`);
});

test('#4382 AC1 vendor/ holds no gpui-pre*, gpui-* or accesskit_macos fork and no resvg, and .cargo/config.toml patches none in', () => {
  assert.deepEqual(retiredVendorFolders(readdirSync(join(root, 'vendor'))), []);
  assert.deepEqual(retiredPatches(readFileSync(join(root, '.cargo', 'config.toml'), 'utf8')), []);
});

test('#4382 AC1 the root Cargo.lock holds fewer than 350 packages', () => {
  const count = lockPackages(readFileSync(join(root, 'Cargo.lock'), 'utf8')).length;
  assert.ok(count < LOCK_LIMIT, `Cargo.lock holds ${count} packages, not fewer than ${LOCK_LIMIT}`);
});

test('#4382 AC1 planted: the base commit\'s Cargo.lock, vendor/ and .cargo/config.toml are found holding the retired crates and forks', () => {
  const lock = lockPackages(git('show', `${BASE}:Cargo.lock`));
  const found = retiredPackages(lock);
  for (const name of ['gpui-kit@0.11.0', 'gpui-pre@0.3.14', 'gpui-pre-apple@0.3.14', 'gpui-fast@0.1.19', 'cocoa@0.25.0', 'objc2@0.5.3', 'cosmic-text@0.19.0', 'resvg@0.45.1', 'resvg@0.46.0']) {
    assert.ok(found.includes(name), `the base's Cargo.lock holds ${name}, yet the reader missed it: ${found.join(', ')}`);
  }
  assert.ok(!found.includes('objc2@0.6.5') && !found.includes('wgpu@30.0.1') && !found.some((name) => name.startsWith('taffy@0.14')), 'the reader counts objc2 0.6, wgpu 30 or taffy 0.14, which stay');
  assert.ok(lock.length >= LOCK_LIMIT, `the base's lock reads ${lock.length} packages`);
  const vendored = git('ls-tree', '--name-only', `${BASE}:vendor`).split('\n').filter(Boolean);
  assert.deepEqual(retiredVendorFolders(vendored).sort(), ['accesskit_macos', 'gpui-fast', 'gpui-fast-apple', 'gpui-fast-macos', 'gpui-pre', 'gpui-pre-apple', 'gpui-pre-macos', 'gpui-pre-windows', 'resvg']);
  assert.deepEqual(retiredPatches(git('show', `${BASE}:.cargo/config.toml`)).sort(), ['accesskit_macos', 'gpui-pre', 'gpui-pre-apple', 'gpui-pre-macos', 'gpui-pre-windows', 'resvg']);
});
