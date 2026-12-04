import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const AC1 = '#4370.9f40e638';
const LOCKFILE = fileURLToPath(new URL('../../../Cargo.lock', import.meta.url));
const MOST_PACKAGES = 980;
const SINGLE = ['vello_cpu', 'vello_common', 'glam', 'png', 'zune-jpeg', 'gif'];

const packagesOf = (text) => text.split(/^\[\[package\]\]$/m).slice(1).map((block) => ({
  name: block.match(/^name = "([^"]+)"$/m)?.[1],
  version: block.match(/^version = "([^"]+)"$/m)?.[1],
}));

function versionsOf(text, name) {
  return [...new Set(packagesOf(text).filter((entry) => entry.name === name).map((entry) => entry.version))];
}

function duplicatedCrates(text) {
  return SINGLE.map((name) => ({ name, versions: versionsOf(text, name) })).filter(({ versions }) => versions.length > 1);
}

const describe = (found) => found.map(({ name, versions }) => `${name} ${versions.join(', ')}`).join('; ');

function withOneVersionEach(text) {
  const [head, ...blocks] = text.split(/^\[\[package\]\]$/m);
  const kept = new Set();
  return [head, ...blocks.filter((block) => {
    const name = block.match(/^name = "([^"]+)"$/m)?.[1];
    if (!SINGLE.includes(name)) return true;
    if (kept.has(name)) return false;
    kept.add(name);
    return true;
  })].join('[[package]]');
}

const withSecondVersion = (text, name) => `${text.trimEnd()}\n\n[[package]]\nname = "${name}"\nversion = "0.0.0-planted"\nsource = "registry+https://github.com/rust-lang/crates.io-index"\n`;

test(`${AC1} root Cargo.lock holds at most 980 packages`, () => {
  const count = packagesOf(readFileSync(LOCKFILE, 'utf8')).length;
  assert.ok(count <= MOST_PACKAGES, `${AC1}: root Cargo.lock holds ${count} [[package]] entries; the issue allows at most ${MOST_PACKAGES}`);
});

test(`${AC1} root Cargo.lock holds one version each of vello_cpu, vello_common, glam, png, zune-jpeg and gif`, () => {
  const text = readFileSync(LOCKFILE, 'utf8');
  const missing = SINGLE.filter((name) => versionsOf(text, name).length === 0);
  const found = duplicatedCrates(text);
  assert.deepEqual(found, [], `${AC1}: root Cargo.lock holds more than one version of ${describe(found)}`);
  assert.deepEqual(missing, [], `${AC1}: root Cargo.lock holds no version of ${missing.join(', ')}`);
});

test(`${AC1} the duplicate check refuses root Cargo.lock with one version each and a second glam planted, naming only glam`, () => {
  const single = withOneVersionEach(readFileSync(LOCKFILE, 'utf8'));
  assert.deepEqual(duplicatedCrates(single), [], `${AC1}: the check reports ${describe(duplicatedCrates(single))} in a lockfile left with one version of each`);
  const found = duplicatedCrates(withSecondVersion(single, 'glam'));
  assert.deepEqual(found.map(({ name }) => name), ['glam'], `${AC1}: a second glam version in root Cargo.lock is reported as ${describe(found) || 'nothing'}`);
});
