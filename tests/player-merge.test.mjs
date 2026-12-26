import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repo = fileURLToPath(new URL('../', import.meta.url));
const SETS = 'crates/deep-player/web/dist/sets.json';
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' };
delete env.GIT_CONFIG_PARAMETERS;

const BUILD = `import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const git = (...args) => spawnSync('git', args, { encoding: 'utf8' }).stdout.trim();
const shaders = Object.fromEntries(globSync('src/*.wgsl').sort().map((path) => [path, createHash('sha256').update(readFileSync(path)).digest('hex')]));
mkdirSync('crates/deep-player/web/dist', { recursive: true });
writeFileSync('crates/deep-player/web/dist/sets.json', JSON.stringify({ sets: { full: { shaders } } }, null, 2) + '\\n');
const index = { ...process.env, GIT_INDEX_FILE: '.git/player-index' };
const blob = git('hash-object', '-w', 'crates/deep-player/web/dist/sets.json');
spawnSync('git', ['update-index', '--add', '--cacheinfo', '100644,' + blob + ',sets.json'], { env: index });
const tree = spawnSync('git', ['write-tree'], { env: index, encoding: 'utf8' }).stdout.trim();
const bytes = git('commit-tree', tree, '-m', 'bytes');
const tip = git('rev-parse', '-q', '--verify', 'refs/player/full');
const next = tip ? git('commit-tree', tree, '-p', tip, '-p', bytes, '-m', 'on the one before') : bytes;
process.exit(spawnSync('git', ['update-ref', 'refs/player/full', next, ...(tip ? [tip] : [])]).status);
`;

const run = (cwd, cmd, ...args) => spawnSync(cmd, args, { cwd, env, encoding: 'utf8' });
const git = (cwd, ...args) => {
  const done = run(cwd, 'git', ...args);
  assert.equal(done.status, 0, `git ${args.join(' ')}: ${done.stderr}`);
  return done.stdout.trim();
};
const build = (cwd) => assert.equal(run(cwd, process.execPath, 'scripts/player-wasm.mjs').status, 0);
const merge = (cwd) => run(cwd, process.execPath, 'scripts/player-merge.mjs');
const write = (cwd, path, text) => (mkdirSync(dirname(join(cwd, path)), { recursive: true }), writeFileSync(join(cwd, path), text));
const named = (cwd) => Object.keys(JSON.parse(readFileSync(join(cwd, SETS), 'utf8')).sets.full.shaders);
const digests = (cwd) => JSON.parse(readFileSync(join(cwd, SETS), 'utf8')).sets.full.shaders;

function landing(t) {
  const dir = mkdtempSync(join(tmpdir(), 'player-merge-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const origin = join(dir, 'origin.git');
  git(dir, 'init', '-q', '--bare', '-b', 'main', origin);
  const seed = join(dir, 'seed');
  git(dir, 'init', '-q', '-b', 'main', seed);
  mkdirSync(join(seed, 'scripts'));
  copyFileSync(join(repo, 'scripts/player-merge.mjs'), join(seed, 'scripts/player-merge.mjs'));
  write(seed, 'scripts/player-wasm.mjs', BUILD);
  write(seed, 'src/a.wgsl', 'fn a() {}\n');
  write(seed, 'src/b.wgsl', 'fn b() {}\n');
  write(seed, 'notes.txt', 'base\n');
  write(seed, '.gitignore', 'dist/\n');
  build(seed);
  git(seed, 'add', '-A');
  git(seed, 'add', '-f', SETS);
  git(seed, 'commit', '-q', '-m', 'base');
  git(seed, 'push', '-q', origin, 'main', 'refs/player/full');
  const branch = (name, shader) => {
    const at = join(dir, name);
    git(dir, 'clone', '-q', origin, at);
    git(at, 'fetch', '-q', 'origin', '+refs/player/*:refs/player/*');
    git(at, 'checkout', '-q', '-b', name);
    write(at, shader, `fn ${name}() {}\n`);
    build(at);
    git(at, 'commit', '-q', '-am', name);
    return at;
  };
  const land = (at, name) => {
    git(at, 'push', '-q', 'origin', 'refs/player/full');
    git(at, 'push', '-q', 'origin', `${name}:main`);
  };
  return { branch, land };
}

test('a branch that built takes a main that built: dist from the merged tree, refs/player joined, the push a fast-forward', (t) => {
  const { branch, land } = landing(t);
  const one = branch('one', 'src/a.wgsl');
  const two = branch('two', 'src/b.wgsl');
  const twoBuilt = git(two, 'rev-parse', 'refs/player/full');
  const own = { one: digests(one), two: digests(two) };
  land(one, 'one');
  const done = merge(two);
  assert.equal(done.status, 0, done.stdout + done.stderr);
  assert.match(done.stdout, /^PASS player-merge: merged and built /m);
  assert.equal(done.stdout.trim().split('\n').at(-1), 'git push origin refs/player/full');
  assert.deepEqual(named(two), ['src/a.wgsl', 'src/b.wgsl']);
  const merged = digests(two);
  for (const [path, from] of [['src/a.wgsl', 'one'], ['src/b.wgsl', 'two']]) assert.equal(merged[path], own[from][path], `${path} as branch ${from} has it`);
  assert.equal(git(two, 'status', '--porcelain'), '');
  assert.equal(git(two, 'rev-list', '--parents', '-1', 'HEAD').split(' ').length, 3, 'HEAD is a merge commit');
  assert.equal(run(two, 'git', 'merge-base', '--is-ancestor', twoBuilt, 'refs/player/full').status, 0, 'the branch\'s own build stays on refs/player/full');
  land(two, 'two');
});

test('a conflict outside dist is left for a person, and a second run finishes the merge', (t) => {
  const { branch, land } = landing(t);
  const one = branch('one', 'src/a.wgsl');
  const two = branch('two', 'src/b.wgsl');
  write(one, 'notes.txt', 'one\n');
  git(one, 'commit', '-q', '-am', 'one notes');
  write(two, 'notes.txt', 'two\n');
  git(two, 'commit', '-q', '-am', 'two notes');
  land(one, 'one');
  const first = merge(two);
  assert.equal(first.status, 1, first.stdout + first.stderr);
  assert.match(first.stdout, /^FAIL player-merge: conflicts outside crates\/deep-player\/web\/dist, left for a person: notes\.txt\./m);
  write(two, 'notes.txt', 'both\n');
  git(two, 'add', 'notes.txt');
  assert.notEqual(run(two, 'git', 'commit', '-q', '--no-edit').status, 0, 'a commit by hand is refused while dist is unbuilt');
  const second = merge(two);
  assert.equal(second.status, 0, second.stdout + second.stderr);
  assert.deepEqual(named(two), ['src/a.wgsl', 'src/b.wgsl']);
  assert.equal(digests(two)['src/a.wgsl'], digests(one)['src/a.wgsl']);
  land(two, 'two');
});

test('a refused push of refs/player is joined by a second run, with no build', (t) => {
  const { branch, land } = landing(t);
  const one = branch('one', 'src/a.wgsl');
  const two = branch('two', 'src/b.wgsl');
  land(one, 'one');
  assert.equal(merge(two).status, 0);
  const three = branch('three', 'src/a.wgsl');
  git(three, 'push', '-q', 'origin', 'refs/player/full');
  assert.notEqual(run(two, 'git', 'push', '-q', 'origin', 'refs/player/full').status, 0, 'the push is refused');
  const head = git(two, 'rev-parse', 'HEAD');
  const again = merge(two);
  assert.equal(again.status, 0, again.stdout + again.stderr);
  assert.match(again.stdout, /^PASS player-merge: merged /m);
  assert.equal(git(two, 'rev-parse', 'HEAD'), head);
  land(two, 'two');
});
