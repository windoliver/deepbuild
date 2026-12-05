import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const REPO = fileURLToPath(new URL('../../../', import.meta.url)).replace(/\/$/, '');
const FLOOR = '0.3.13';
const TREES = ['gpui-pre', 'gpui-pre-apple', 'gpui-pre-macos'];
const KIT = 'https://github.com/longbridge/gpui-kit';
const read = (root, path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : null);
const parts = (version) => version.split('.').map(Number);
function atLeast(version, floor) {
  const [a, b] = [parts(version), parts(floor)];
  for (let index = 0; index < 3; index += 1) if (a[index] !== b[index]) return a[index] > b[index];
  return true;
}
const treeVersion = (root, tree) => /^\[package\][^[]*?^version = "([^"]+)"/ms.exec(read(root, `vendor/${tree}/Cargo.toml`) ?? '')?.[1] ?? null;
function lockPackages(root) {
  return (read(root, 'Cargo.lock') ?? '').split('[[package]]').slice(1).map((block) => ({
    name: /^name = "([^"]+)"/m.exec(block)?.[1], version: /^version = "([^"]+)"/m.exec(block)?.[1], source: /^source = "([^"]+)"/m.exec(block)?.[1] ?? null,
  }));
}
function manifests(root) {
  const crates = existsSync(join(root, 'crates')) ? readdirSync(join(root, 'crates'), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map(({ name }) => `crates/${name}/Cargo.toml`) : [];
  return ['Cargo.toml', ...crates].filter((path) => existsSync(join(root, path)));
}

function judgePin(root = REPO) {
  const failures = [];
  const versions = Object.fromEntries(TREES.map((tree) => [tree, treeVersion(root, tree)]));
  for (const tree of TREES) {
    if (!versions[tree]) failures.push(`vendor/${tree}/Cargo.toml names no [package] version`);
    else if (!/^\d+\.\d+\.\d+$/.test(versions[tree])) failures.push(`vendor/${tree} is ${versions[tree]}, which is no release's version`);
    else if (!atLeast(versions[tree], FLOOR)) failures.push(`vendor/${tree} is ${versions[tree]}, before ${FLOOR}`);
  }
  const distinct = [...new Set(Object.values(versions).filter(Boolean))];
  if (distinct.length > 1) failures.push(`the three trees are not one release: ${TREES.map((tree) => `vendor/${tree} ${versions[tree] ?? 'unknown'}`).join(', ')}`);
  if (failures.length) return failures;
  const [release] = distinct;

  const lock = lockPackages(root);
  for (const tree of TREES) {
    const found = lock.filter(({ name }) => name === tree);
    if (found.length !== 1) failures.push(`Cargo.lock holds ${found.length} packages named ${tree} (${found.map(({ version, source }) => `${version} from ${source ?? 'a path'}`).join(', ') || 'none'}), not the one vendored tree`);
    else if (found[0].source) failures.push(`Cargo.lock resolves ${tree} from ${found[0].source}, not from vendor/${tree}`);
    else if (found[0].version !== release) failures.push(`Cargo.lock holds ${tree} ${found[0].version}, and vendor/${tree} is ${release}`);
  }

  const revs = new Map();
  const config = read(root, '.cargo/config.toml') ?? '';
  for (const path of manifests(root)) {
    const text = read(root, path);
    if (/^\s*\[patch[.\]]/m.test(text)) failures.push(`${path} holds a [patch] table; .cargo/config.toml holds the only patches`);
    let table = null;
    for (const line of text.split('\n')) {
      table = /^\s*\[(?:[\w.'"-]+\.)?(gpui-pre(?:-apple|-macos)?)\]\s*$/.exec(line)?.[1] ?? (/^\s*\[/.test(line) ? null : table);
      const inline = /^\s*(gpui-pre(?:-apple|-macos)?)\s*=\s*(?:"([^"]+)"|\{.*?\bversion\s*=\s*"([^"]+)")/.exec(line);
      const dotted = table && /^\s*version\s*=\s*"([^"]+)"/.exec(line);
      const [tree, asked] = inline ? [inline[1], inline[2] ?? inline[3]] : dotted ? [table, dotted[1]] : [];
      if (tree && asked.replace(/^[=^~\s]+/, '') !== release) failures.push(`${path} asks for ${tree} "${asked}", and vendor/${tree} is ${release}`);
    }
  }
  for (const path of [...manifests(root), '.cargo/config.toml']) {
    for (const [, url, rev] of (read(root, path) ?? '').matchAll(/git\s*=\s*"([^"]*gpui-kit[^"]*)"[^\n]*?\brev\s*=\s*"([0-9a-f]+)"/g)) {
      if (url !== KIT) failures.push(`${path} takes the toolkit from ${url}, a fork: gpui-kit comes from ${KIT}`);
      revs.set(rev, [...(revs.get(rev) ?? []), path]);
    }
  }
  if (!revs.size) failures.push(`no manifest names a commit of ${KIT}`);
  if (revs.size > 1) failures.push(`gpui-kit is pinned to ${revs.size} commits: ${[...revs].map(([rev, paths]) => `${rev.slice(0, 12)} in ${[...new Set(paths)].join(', ')}`).join('; ')}`);
  const [rev] = [...revs.keys()];
  for (const name of ['gpui-kit']) {
    const found = lock.filter((each) => each.name === name);
    const want = `git+${KIT}?rev=${rev}#${rev}`;
    if (found.length !== 1) failures.push(`Cargo.lock holds ${found.length} packages named ${name}`);
    else if (rev && found[0].source !== want) failures.push(`Cargo.lock resolves ${name} from ${found[0].source ?? 'a path'}, not from the commit the manifests name (${want})`);
  }
  for (const tree of TREES) {
    if (!RegExp(`^${tree}\\s*=\\s*\\{\\s*path\\s*=\\s*"vendor/${tree}"\\s*\\}`, 'm').test(config)) failures.push(`.cargo/config.toml doesn't put ${tree} on vendor/${tree}`);
  }
  return [...new Set(failures)];
}


function copyOfPinFiles() {
  const root = mkdtempSync(join(tmpdir(), 'deep-3502-r4375-'));
  const files = ['Cargo.lock', '.cargo/config.toml', ...manifests(REPO), ...TREES.map((tree) => `vendor/${tree}/Cargo.toml`)];
  for (const path of files) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    cpSync(join(REPO, path), join(root, path));
  }
  return root;
}
function withPlant(plant) {
  const root = copyOfPinFiles();
  try {
    plant(root);
    return judgePin(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
const edit = (root, path, change) => writeFileSync(join(root, path), change(readFileSync(join(root, path), 'utf8')));

test('AC1 #3502.46a47d8c vendor/gpui-pre, vendor/gpui-pre-apple and vendor/gpui-pre-macos are one release at or past 0.3.13, and Cargo.lock, the manifests, gpui-kit\'s one upstream commit and .cargo/config.toml agree with it', () => {
  assert.deepEqual(judgePin(REPO), []);
});

test('AC1 #3502.46a47d8c planted: a second gpui-kit commit, a forked gpui-kit and a tree left behind are each refused, naming it, while the unplanted copy passes', () => {
  assert.deepEqual(withPlant(() => {}), []);
  const second = withPlant((root) => {
    const path = manifests(root).find((each) => /git\s*=\s*"[^"]*gpui-kit[^"]*"[^\n]*?\brev\s*=/.test(read(root, each)));
    edit(root, path, (text) => text.replace(/(git\s*=\s*"[^"]*gpui-kit[^"]*"[^\n]*?\brev\s*=\s*")[0-9a-f]+/, `$1${'b'.repeat(40)}`));
  });
  assert.ok(second.some((line) => /gpui-kit is pinned to 2 commits/.test(line)), second.join('\n'));
  const fork = withPlant((root) => {
    const path = manifests(root).find((each) => /git\s*=\s*"https:\/\/github\.com\/longbridge\/gpui-kit"/.test(read(root, each)));
    edit(root, path, (text) => text.replace('https://github.com/longbridge/gpui-kit"', 'https://github.com/windoliver/gpui-kit"'));
  });
  assert.ok(fork.some((line) => /windoliver\/gpui-kit, a fork/.test(line)), fork.join('\n'));
  const behind = withPlant((root) => edit(root, 'vendor/gpui-pre-macos/Cargo.toml', (text) => text.replace(/^(\[package\][^[]*?^version = ")[^"]+/ms, '$10.3.9')));
  assert.ok(behind.some((line) => /vendor\/gpui-pre-macos is 0\.3\.9, before 0\.3\.13/.test(line)), behind.join('\n'));
});
