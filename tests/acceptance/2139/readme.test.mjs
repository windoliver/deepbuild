import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const crate = join(import.meta.dirname, '..', '..', '..', 'crates', 'deep-motion');

function pathDependencies() {
  const manifest = readFileSync(join(crate, 'Cargo.toml'), 'utf8');
  const section = manifest.split(/^\[dependencies\]\s*$/m)[1].split(/^\[/m)[0];
  return [...section.matchAll(/^([A-Za-z0-9_-]+)\s*=\s*\{[^}]*\bpath\s*=/gm)].map((m) => m[1]);
}

function whatItMayImport() {
  const readme = readFileSync(join(crate, 'README.md'), 'utf8');
  const after = readme.split(/^## What it may import\s*$/m)[1];
  assert.ok(after !== undefined, 'the README has a What it may import section');
  return after.split(/^## /m)[0];
}

test('the README\'s What it may import paragraph names every path dependency in the manifest, deep-text among them', () => {
  const deps = pathDependencies();
  assert.ok(deps.includes('deep-text'), `the manifest's path dependencies read as ${deps.join(', ')}`);
  const card = whatItMayImport();
  const missing = deps.filter((name) => !card.includes(`\`${name}\``));
  assert.deepEqual(missing, []);
});
