import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { WRONG } from './wrong.mjs';

const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'kit-v6-')));
const kits = join(scratch, 'kits'), kit = join(kits, 'v6'), slots = join(kits, 'at');
cpSync(join(import.meta.dirname, 'kit'), kit, { recursive: true });
if (process.env.WRONG_KIT) {
  const [right, wrong] = WRONG[process.env.WRONG_KIT], file = join(kit, 'run.mjs'), code = readFileSync(file, 'utf8');
  if (code.split(right).length !== 2) throw Error(`the wrong version ${process.env.WRONG_KIT} does not fit the kit once`);
  writeFileSync(file, code.replace(right, () => wrong));
}
const { Run } = await import(join(kit, 'run.mjs'));

const said = (program, args, options = {}) => {
  const { status, stdout, stderr } = spawnSync(program, args, { encoding: 'utf8', ...options });
  assert.equal(status, 0, `${program} ${args.join(' ')}: ${stderr}`);
  return stdout.trim();
};
const source = join(scratch, 'source');
const lay = (files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(source, path)), { recursive: true });
    writeFileSync(join(source, path), text);
  }
};
const git = (...args) => said('git', ['-c', 'user.name=a test', '-c', 'user.email=test@example.invalid', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: source });
const commit = (files) => {
  lay(files);
  git('add', '-A');
  git('commit', '-q', '-m', 'a commit');
  return git('rev-parse', 'HEAD');
};
mkdirSync(source);
git('init', '-q');
const manifest = (name, more = '') => `[package]\nname = "${name}"\nversion = "0.1.0"\nedition = "2021"\n${more}`;
const FIRST = commit({
  '.gitignore': 'target\n',
  'Cargo.toml': manifest('says', '\n[dependencies]\nabove = { path = "above" }\n\n[workspace]\nmembers = ["above", "made"]\n'),
  'src/main.rs': 'fn main() { println!("{}", above::said()); }\n',
  'above/Cargo.toml': manifest('above', '\n[dependencies]\nmade = { path = "../made" }\n'),
  'above/src/lib.rs': 'pub fn said() -> String { format!("made {}", made::VALUE) }\n',
  'made/Cargo.toml': manifest('made'),
  'made/value.txt': '1',
  'made/build.rs': 'fn main() { println!("cargo:rerun-if-changed=value.txt"); let value = std::fs::read_to_string("value.txt").unwrap(); std::fs::write(std::path::Path::new(&std::env::var("OUT_DIR").unwrap()).join("value.rs"), format!("pub const VALUE: u32 = {};", value.trim())).unwrap(); }\n',
  'made/src/lib.rs': 'include!(concat!(env!("OUT_DIR"), "/value.rs"));\n',
});
const SECOND = commit({ 'made/value.txt': '2' }), THIRD = commit({ 'above/src/lib.rs': 'pub fn said() -> String { format!("then {}", made::VALUE) }\n' });

const PATH = [dirname(process.execPath), join(homedir(), '.cargo/bin'), '/usr/local/bin', '/usr/bin', '/bin'].join(':');
function begin(name, { head = FIRST, commits = [] } = {}) {
  const run = new Run(name, { session: 'a test', issue: 1, steps: [] }, '0', '0'), folder = join(scratch, 'runs', name);
  const said1 = [];
  Object.assign(run, { folder, repo: join(folder, 'repo'), out: join(folder, 'out'), treesFolder: join(folder, 'trees'), made: true, told: (kind, text) => said1.push(`${kind} ${text}`), lines: said1 });
  run.env = { HOME: homedir(), PATH, TMPDIR: tmpdir(), LANG: 'C.UTF-8' };
  run.trees = { head, main: FIRST, base: FIRST, ...Object.fromEntries(commits.map((sha) => [sha, sha])) };
  mkdirSync(run.out, { recursive: true });
  said('git', ['clone', '-q', '--no-checkout', source, run.repo]);
  run.take?.();
  return run;
}
const end = (run) => run.finish('PASS', '');
const entered = async (run, at = 'head') => {
  assert.equal(await run.enter(at), null, `${at} is checked out`);
  return run.folderAt(at);
};

test('a run builds its trees where an ended run built its own', async () => {
  const first = begin('one'), where = await entered(first);
  end(first);
  assert.equal(await entered(begin('two')), where, 'the second run has the path of the first');
});

test('two runs at once never build in one folder', async () => {
  const [a, b, c] = ['three', 'four', 'five'].map((name) => begin(name)), folders = [await entered(a), await entered(b), await entered(c)];
  assert.equal(new Set(folders).size, 3, 'each has a folder of its own');
  end(b);
  assert.equal(await entered(begin('six')), folders[1], 'the one that ended gives its folder to the next');
});

test('a tree at a commit is named by its place in the plan', async () => {
  const a = begin('seven', { head: THIRD, commits: [FIRST, SECOND] }), first = await entered(a, FIRST), second = await entered(a, SECOND);
  assert.notEqual(first, second, 'two commits have two trees');
  assert.equal(readFileSync(join(second, 'made/value.txt'), 'utf8'), '2', 'each tree holds its own commit');
  end(a);
  assert.equal(await entered(begin('eight', { head: THIRD, commits: [SECOND] }), SECOND), first, 'another commit in the same place has the same path');
});

test('an ended run keeps its trees in its own folder', async () => {
  const run = begin('nine', { head: THIRD, commits: [SECOND] }), used = [await entered(run), await entered(run, SECOND)];
  end(run);
  assert.ok(lstatSync(join(run.folder, 'trees')).isDirectory(), 'its trees are a folder there, not a link');
  assert.deepEqual(readdirSync(run.treesFolder).sort(), ['at-1', 'head'], 'both trees are there');
  assert.deepEqual(used.filter(existsSync), [], 'and nothing is left where they were built');
  const known = said('git', ['worktree', 'list', '--porcelain'], { cwd: run.repo });
  for (const tree of ['at-1', 'head']) assert.ok(known.includes(`worktree ${join(run.treesFolder, tree)}\n`), `git knows where ${tree} is now`);
  const last = run.lines.at(-1);
  assert.match(last, new RegExp(`^END exit 0; .*its trees beside it in trees: head at ${THIRD.slice(0, 10)} clean, at-1 at ${SECOND.slice(0, 10)} clean`), 'its last line says so');
});

test('a folder a dead run left is neither taken nor changed', async () => {
  mkdirSync(slots, { recursive: true });
  const free = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((number) => !existsSync(join(slots, String(number)))), left = join(slots, String(free));
  mkdirSync(join(left, 'head'), { recursive: true });
  writeFileSync(join(left, 'head/built'), 'by a dead run');
  const where = await entered(begin('ten'));
  assert.ok(!where.startsWith(`${left}/`), 'the next run builds elsewhere');
  assert.deepEqual(readdirSync(left), ['head'], 'nothing was added to it');
  assert.equal(readFileSync(join(left, 'head/built'), 'utf8'), 'by a dead run', 'what it held is as it was');
});

test('trees are not moved from under a step that still runs', async () => {
  const run = begin('eleven'), where = await entered(run);
  run.child = { pid: 0 };
  end(run);
  assert.ok(existsSync(join(where, 'Cargo.toml')), 'the tree is where the step has it');
  assert.match(run.lines.at(-1), /its trees still at \S+\/at\/\d+, which stays taken, since a step was still running: head at /, 'its last line says where, and why');
  assert.notEqual(await entered(begin('twelve')), where, 'the next run builds elsewhere');
});

const cache = join(scratch, 'cache'), sccache = join(homedir(), '.cargo/bin/sccache'), servers = [];
after(() => servers.forEach((env) => spawnSync(sccache, ['--stop-server'], { env })));
async function built(name, head) {
  const run = begin(name, { head }), cwd = await entered(run);
  const env = { ...run.env, RUSTC_WRAPPER: sccache, SCCACHE_DIR: cache, SCCACHE_SERVER_UDS: join(scratch, `${name}.sock`), SCCACHE_IDLE_TIMEOUT: '120', CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', CARGO_NET_OFFLINE: 'true', CARGO_BUILD_JOBS: '1' };
  servers.push(env);
  said('cargo', ['build', '-q'], { cwd, env });
  const prints = said(join(cwd, 'target/debug/says'), [], { cwd });
  const { stats } = JSON.parse(said(sccache, ['--show-stats', '--stats-format', 'json'], { env }));
  const sum = ({ counts }) => Object.values(counts).reduce((all, one) => all + one, 0);
  end(run);
  return { prints, hits: sum(stats.cache_hits), misses: sum(stats.cache_misses) };
}

test('what an ended run compiled is not compiled again, and what changed is', async () => {
  assert.deepEqual(await built('thirteen', FIRST), { prints: 'made 1', hits: 0, misses: 2 }, 'the first build compiles both libraries');
  assert.deepEqual(await built('fourteen', FIRST), { prints: 'made 1', hits: 2, misses: 0 }, 'the same source in the next run compiles neither');
  assert.deepEqual(await built('fifteen', SECOND), { prints: 'made 2', hits: 0, misses: 2 }, 'another value from the build script is compiled, with what uses it');
  assert.deepEqual(await built('sixteen', THIRD), { prints: 'then 2', hits: 1, misses: 1 }, 'a change above is compiled alone');
});
