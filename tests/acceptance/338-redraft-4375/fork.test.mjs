import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const UPSTREAM = 'https://github.com/longbridge/gpui-kit';
const RETIRED = ['gpui-shell', 'gpui-component'];

const lockOf = (text) => [...text.matchAll(/^\[\[package\]\]\nname = "([^"]+)"\nversion = "([^"]+)"\n(?:source = "([^"]+)"\n)?/gm)]
  .map(([, name, version, source]) => ({ name, version, source: source ?? null }));
const manifestsOf = (root) => ['Cargo.toml', ...readdirSync(join(root, 'crates'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory()).map((entry) => `crates/${entry.name}/Cargo.toml`)]
  .filter((path) => existsSync(join(root, path))).map((path) => ({ path, text: readFileSync(join(root, path), 'utf8') }));

function forkProblems(lock, manifests) {
  const problems = [];
  const kit = lock.filter(({ name }) => name === 'gpui-kit');
  if (kit.length !== 1) problems.push(`Cargo.lock holds ${kit.length} packages named gpui-kit, not one`);
  for (const { source } of kit) if (!(source ?? '').startsWith(`git+${UPSTREAM}?rev=`)) problems.push(`Cargo.lock's gpui-kit comes from ${JSON.stringify(source ?? 'this workspace')}, not upstream ${UPSTREAM} at a commit: a fork`);
  for (const { name, version } of lock.filter(({ name }) => RETIRED.includes(name))) problems.push(`Cargo.lock still holds ${name} ${version}`);
  for (const { path, text } of manifests) {
    if (/^\[patch\b/m.test(text)) problems.push(`${path} has a [patch] table, which replaces a dependency's source: a fork`);
    for (const [, name, body] of text.matchAll(/^(gpui(?:-kit)?)\s*=\s*\{([^}]*)\}/gm)) if (/\bpath\s*=/.test(body)) problems.push(`${path}: ${name} comes from a path, not upstream: a fork`);
  }
  return problems;
}

const realLock = () => lockOf(readFileSync(join(ROOT, 'Cargo.lock'), 'utf8'));
const KIT_LOCK = `[[package]]\nname = "gpui-kit"\nversion = "0.11.0"\nsource = "git+${UPSTREAM}?rev=${'a'.repeat(40)}#${'a'.repeat(40)}"\n`;
const MANIFEST = { path: 'crates/deep-app/Cargo.toml', text: `[dependencies]\ngpui-kit = { git = "${UPSTREAM}", rev = "${'a'.repeat(40)}" }\n` };

test('#338 scope: gpui-kit comes from upstream at a commit with no fork, and the retired panel toolkit crates are gone from Cargo.lock', () => {
  assert.deepEqual(forkProblems(realLock(), manifestsOf(ROOT)), []);
});

test('#338 scope planted: a forked gpui-kit, a path gpui-kit, a [patch] table and a left-over retired crate are each refused, naming it, while the clean plant passes', () => {
  assert.deepEqual(forkProblems(lockOf(KIT_LOCK), [MANIFEST]), []);
  const fork = forkProblems(lockOf(KIT_LOCK.replace(UPSTREAM, 'https://github.com/windoliver/gpui-kit')), [MANIFEST]);
  assert.match(fork.join('\n'), /gpui-kit comes from .*windoliver.*a fork/);
  const path = forkProblems(lockOf(KIT_LOCK), [{ path: MANIFEST.path, text: '[dependencies]\ngpui-kit = { path = "../../vendor/gpui-kit" }\n' }]);
  assert.match(path.join('\n'), /gpui-kit comes from a path/);
  const patch = forkProblems(lockOf(KIT_LOCK), [MANIFEST, { path: 'Cargo.toml', text: `[patch."${UPSTREAM}"]\ngpui-kit = { path = "vendor/gpui-kit" }\n` }]);
  assert.match(patch.join('\n'), /Cargo\.toml has a \[patch\] table/);
  const left = forkProblems(lockOf(`${KIT_LOCK}\n[[package]]\nname = "gpui-component"\nversion = "0.11.0"\nsource = "git+${UPSTREAM}?rev=${'a'.repeat(40)}#${'a'.repeat(40)}"\n`), [MANIFEST]);
  assert.deepEqual(left, ['Cargo.lock still holds gpui-component 0.11.0']);
});
