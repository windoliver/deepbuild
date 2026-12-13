import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CHECK, LIST, MAC, REPO, built, copyCheckout, git, metadata, names, ours, remove, run, runCheck } from './helpers.mjs';

const MANIFEST = 'crates/deep-canvas-marks/Cargo.toml';
const OUT_OF_SCOPE = new Set(['naga', 'sha2']);
const HELD_ONCE = 'taffy';

const semver = (v) => v.split(/[.+-]/).slice(0, 3).map(Number);
const older = (a, b) => { const x = semver(a); const y = semver(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };

function requireCheck(id) {
  assert.ok(existsSync(join(REPO, CHECK)), `${id}: the check ${CHECK} (README: the check) does not exist`);
  assert.ok(existsSync(join(REPO, LIST)), `${id}: the check's list ${LIST} (README: the list) does not exist`);
}

function readList(root) {
  const list = JSON.parse(readFileSync(join(root, LIST), 'utf8'));
  assert.ok(Array.isArray(list) || (list && typeof list === 'object'), `INCONCLUSIVE: ${LIST} is neither a list of crate names nor an object keyed by crate name (README: the list)`);
  return list;
}
const entries = (list) => (Array.isArray(list) ? list.filter((e) => typeof e === 'string') : Object.keys(list));
function withEntry(list, name) {
  if (Array.isArray(list)) return [...list, name];
  const first = Object.values(list)[0];
  return { ...list, [name]: first === undefined ? `planted by tests/acceptance/4817` : structuredClone(first) };
}
function withoutEntry(list, name) {
  if (Array.isArray(list)) return list.filter((e) => e !== name);
  const { [name]: _, ...rest } = list;
  return rest;
}
const writeList = (root, list) => writeFileSync(join(root, LIST), `${JSON.stringify(list, null, 2)}\n`);

let copy = '';
let first = '';
function checkout() {
  if (copy) return copy;
  copy = copyCheckout('deep-4817-check-');
  first = git(copy, 'rev-parse', 'HEAD').trim();
  return copy;
}
after(() => remove(copy));

function scenario(base, head) {
  const root = checkout();
  git(root, 'checkout', '-q', '-f', '--detach', first);
  git(root, 'clean', '-fdq');
  base(root);
  git(root, 'add', '-A');
  if (git(root, 'status', '--porcelain').trim()) git(root, 'commit', '-q', '--no-verify', '-m', 'the merge base this case sets');
  git(root, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  head(root);
  return runCheck(root);
}
const nothing = () => {};

function honestCopyPasses() {
  const honest = scenario(nothing, nothing);
  assert.ok(honest.status === 0 && honest.fails.length === 0, `INCONCLUSIVE: ${CHECK} fails the unplanted copy of this checkout, so a planted case can't be read: ${JSON.stringify(honest.findings)} ${honest.stderr}`);
}

function plantable(root) {
  const meta = metadata(root);
  const isOurs = ours(meta);
  const byId = new Map(meta.packages.map((p) => [p.id, p]));
  const askers = new Map();
  for (const node of meta.resolve.nodes) for (const dep of node.deps) {
    if (!askers.has(dep.pkg)) askers.set(dep.pkg, []);
    askers.get(dep.pkg).push(byId.get(node.id));
  }
  const listed = new Set(entries(readList(root)));
  const versions = new Map();
  for (const p of built(meta)) {
    if (!versions.has(p.name)) versions.set(p.name, []);
    versions.get(p.name).push(p);
  }
  return [...versions].filter(([name, held]) => held.length === 2 && !OUT_OF_SCOPE.has(name) && !listed.has(name) && !held.some((p) => (askers.get(p.id) ?? []).some(isOurs)))
    .map(([name, held]) => { const [a, b] = held.map((p) => p.version).sort((x, y) => (older(x, y) ? -1 : 1)); return { name, older: a, newer: b }; })
    .sort((x, y) => x.name.localeCompare(y.name));
}

function plantManifest(root, crate) {
  const path = join(root, MANIFEST);
  const text = readFileSync(path, 'utf8');
  assert.match(text, /^\[dependencies\]$/m, `INCONCLUSIVE: ${MANIFEST} has no [dependencies] table to plant in`);
  writeFileSync(path, text.replace(/^\[dependencies\]$/m, `[dependencies]\nplanted-older-copy = { package = "${crate.name}", version = "=${crate.older}", default-features = false }`));
  const refreshed = run('cargo', ['metadata', '--offline', '--format-version', '1', '--filter-platform', MAC], root, { timeout: 300_000 }); // deadline: cargo metadata reads manifests only; a stuck package-cache lock must not hang the file
  if (refreshed.status !== 0) return false;
  const meta = JSON.parse(refreshed.stdout);
  const held = built(meta).filter((p) => p.name === crate.name).map((p) => p.version).sort();
  return held.length === 2 && held.includes(crate.older) && held.includes(crate.newer);
}

describe('#4817.68b33721 the check fails a planted manifest of ours asking for an older version of a crate the build holds, and passes the tree', () => {
  it('#4817.68b33721 the check passes this tree: it exits 0 with a PASS crate-copies line and no FAIL line', () => {
    requireCheck('#4817.68b33721');
    const check = runCheck(REPO);
    assert.deepEqual(check.fails, [], `#4817.68b33721: ${CHECK} prints no FAIL line on this tree`);
    assert.ok(check.findings.some((f) => f.startsWith('PASS ')), `#4817.68b33721: ${CHECK} prints a PASS crate-copies line on this tree; it printed ${JSON.stringify(check.findings)} ${check.stderr}`);
    assert.equal(check.status, 0, `#4817.68b33721: ${CHECK} exits 0 on this tree`);
  });

  it('#4817.68b33721 with crates/deep-canvas-marks/Cargo.toml planted to ask for the older version of a crate the build holds twice for outside crates only, the check fails naming the crate, both versions and the manifest', () => {
    requireCheck('#4817.68b33721');
    honestCopyPasses();
    const candidates = plantable(checkout());
    assert.ok(candidates.length > 0, 'INCONCLUSIVE: the build holds no crate in two copies that only outside crates ask for, so none can be planted');
    let crate;
    let check;
    for (const candidate of candidates) {
      let planted = false;
      check = scenario(nothing, (root) => { planted = plantManifest(root, candidate); });
      if (planted) { crate = candidate; break; }
    }
    assert.ok(crate, `INCONCLUSIVE: no planted manifest resolved offline with two copies of any of ${candidates.map((c) => c.name).join(', ')}`);
    const naming = check.fails.filter((f) => names(f, crate.name));
    assert.notEqual(check.status, 0, `#4817.68b33721: ${CHECK} exits non-zero with ${MANIFEST} asking for ${crate.name} ${crate.older}; it printed ${JSON.stringify(check.findings)}`);
    assert.ok(naming.length > 0, `#4817.68b33721: a FAIL crate-copies line names ${crate.name}; it printed ${JSON.stringify(check.findings)}`);
    assert.ok(naming.some((f) => f.includes(crate.older) && f.includes(crate.newer) && f.includes(MANIFEST)), `#4817.68b33721: a FAIL line naming ${crate.name} names both versions ${crate.older} and ${crate.newer} and the manifest ${MANIFEST}: ${JSON.stringify(naming)}`);
  });
});

describe('#4817.6ff9f11e the check fails a list entry the build no longer holds twice, and an entry the merge base\'s list lacks', () => {
  it('#4817.6ff9f11e with taffy, which the build holds once, on the list at the merge base and in the tree, the check fails naming taffy', () => {
    requireCheck('#4817.6ff9f11e');
    honestCopyPasses();
    const held = built(metadata(checkout())).filter((p) => p.name === HELD_ONCE);
    assert.equal(held.length, 1, `INCONCLUSIVE: the build holds ${HELD_ONCE} at ${held.length} versions, not one, so it can't be the planted entry`);
    const check = scenario((root) => writeList(root, withEntry(readList(root), HELD_ONCE)), nothing);
    assert.notEqual(check.status, 0, `#4817.6ff9f11e: ${CHECK} exits non-zero with ${HELD_ONCE} on its list; it printed ${JSON.stringify(check.findings)}`);
    assert.ok(check.fails.some((f) => names(f, HELD_ONCE)), `#4817.6ff9f11e: a FAIL crate-copies line names ${HELD_ONCE}; it printed ${JSON.stringify(check.findings)}`);
  });

  it('#4817.6ff9f11e with an entry the tree needs taken off the merge base\'s list, the check fails the tree\'s list naming that entry', () => {
    requireCheck('#4817.6ff9f11e');
    honestCopyPasses();
    const listed = entries(readList(checkout())).sort();
    assert.ok(listed.length > 0, `INCONCLUSIVE: ${LIST} is empty, so no entry can be missing from the merge base's list`);
    const entry = listed[0];
    const check = scenario((root) => writeList(root, withoutEntry(readList(root), entry)), (root) => git(root, 'checkout', '-q', first, '--', LIST));
    assert.notEqual(check.status, 0, `#4817.6ff9f11e: ${CHECK} exits non-zero when its list holds ${entry} and the merge base's list lacks it; it printed ${JSON.stringify(check.findings)}`);
    assert.ok(check.fails.some((f) => names(f, entry)), `#4817.6ff9f11e: a FAIL crate-copies line names ${entry}; it printed ${JSON.stringify(check.findings)}`);
  });
});
