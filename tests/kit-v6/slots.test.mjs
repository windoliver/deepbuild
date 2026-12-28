import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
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
  return stdout?.trim();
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

const sccache = join(homedir(), '.cargo/bin/sccache'), servers = [];
after(() => servers.forEach((env) => spawnSync(sccache, ['--stop-server'], { env })));
const PATH = [dirname(process.execPath), join(homedir(), '.cargo/bin'), '/usr/local/bin', '/usr/bin', '/bin'].join(':');
function laid(name, plan) {
  const run = new Run(name, { session: 'a test', issue: 1, steps: [], ...plan }, '0', '0'), folder = join(scratch, 'runs', name);
  const said1 = [];
  Object.assign(run, { folder, repo: join(folder, 'repo'), out: join(folder, 'out'), treesFolder: join(folder, 'trees'), told: (kind, text) => said1.push(`${kind} ${text}`), lines: said1 });
  mkdirSync(folder, { recursive: true });
  return run;
}
const unit = (run, ...alive) => {
  run.cgroup = join(run.folder, 'unit');
  mkdirSync(run.cgroup, { recursive: true });
  writeFileSync(join(run.cgroup, 'cgroup.procs'), [process.pid, ...alive].join('\n'));
};
function begin(name, { head = FIRST, commits = [], trees = {} } = {}) {
  const run = laid(name);
  run.made = true;
  unit(run);
  run.env = { HOME: homedir(), PATH, TMPDIR: tmpdir(), LANG: 'C.UTF-8' };
  run.trees = { head, main: FIRST, base: FIRST, ...trees, ...Object.fromEntries(commits.map((sha) => [sha, sha])) };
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

test('the head, the trial, main and the merge base have a folder each', async () => {
  const run = begin('named', { head: THIRD, trees: { main: SECOND, trial: FIRST } });
  for (const [at, value] of [['head', '2'], ['main', '2'], ['base', '1'], ['trial', '1']]) assert.equal(readFileSync(join(await entered(run, at), 'made/value.txt'), 'utf8'), value, `${at} holds its own commit`);
  assert.equal(new Set(['head', 'main', 'base', 'trial'].map((at) => run.folderAt(at))).size, 4, 'no two share a folder');
  end(run);
});

test('runs that start at the same moment each get a slot', async () => {
  const claim = `const { Run } = await import(${JSON.stringify(join(kit, 'run.mjs'))}); const { mkdirSync } = await import('node:fs'); while (Date.now() < Number(process.argv[1])); const got = []; for (let n = 0; n < 40; n++) { const run = new Run('claims', { session: 'a test', issue: 1, steps: [] }, '0', '0'); run.out = process.argv[2]; run.take?.(); got.push(run.slot); } console.log(JSON.stringify(got));`;
  const out = join(scratch, 'claims'), at = String(Date.now() + 2000);
  mkdirSync(out);
  const claimers = Array.from({ length: 6 }, () => spawn(process.execPath, ['--input-type=module', '-e', claim, at, out], { stdio: ['ignore', 'pipe', 'inherit'] }));
  const slots = (await Promise.all(claimers.map(async (claimer) => {
    let text = '';
    claimer.stdout.on('data', (data) => { text += data; });
    assert.deepEqual(await once(claimer, 'close'), [0, null], 'a claimer ends well');
    return JSON.parse(text);
  }))).flat();
  assert.equal(new Set(slots).size, 240, 'no slot was given twice');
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
  let free = 1;
  while (existsSync(join(slots, String(free)))) free++;
  const left = join(slots, String(free));
  mkdirSync(join(left, 'head'), { recursive: true });
  writeFileSync(join(left, 'head/built'), 'by a dead run');
  const next = begin('ten'), where = await entered(next);
  assert.ok(!where.startsWith(`${left}/`), 'the next run builds elsewhere');
  assert.deepEqual(readdirSync(left), ['head'], 'nothing was added to it');
  assert.equal(readFileSync(join(left, 'head/built'), 'utf8'), 'by a dead run', 'what it held is as it was');
  assert.equal(readFileSync(join(next.out, '_slot'), 'utf8'), dirname(where), 'each run writes down which slot it took');
});

const stays = async (run, where, why, next) => {
  assert.ok(existsSync(join(where, 'Cargo.toml')), 'the tree is where it was built');
  assert.match(run.lines.at(-1), new RegExp(`^END .*its trees still at \\S+/at/\\d+, which stays taken, since ${why}: head at `), 'its last line says where, and why');
  assert.notEqual(await entered(begin(next)), where, 'the next run builds elsewhere');
};

test('trees are not moved from under a step that still runs', async () => {
  const run = begin('eleven'), where = await entered(run);
  run.child = { pid: 0 };
  end(run);
  await stays(run, where, 'a step was still running', 'twelve');
});

test('trees are not moved from under a process a step left behind', async (t) => {
  const run = begin('left'), where = await entered(run), left = spawn('sleep', ['120'], { stdio: 'ignore' });
  t.after(() => left.kill());
  unit(run, left.pid);
  end(run);
  await stays(run, where, `process ${left.pid} of this run was still alive`, 'after-left');
  const unknown = begin('unknown'), there = await entered(unknown);
  unknown.cgroup = null;
  end(unknown);
  await stays(unknown, there, '.*', 'after-unknown');
});

test('a tree that git cannot move keeps its slot', async () => {
  const run = begin('locked'), where = await entered(run);
  said('git', ['worktree', 'lock', where], { cwd: run.repo });
  end(run);
  await stays(run, where, 'git could not move head \\(_setup.log\\)', 'after-locked');
});

test('a stopped run gives its slot back too', async () => {
  const run = begin('stopped'), where = await entered(run);
  run.halted = 'a stop from outside the run';
  end(run);
  assert.ok(existsSync(join(run.folder, 'trees/head/Cargo.toml')), 'its tree is in its own folder');
  assert.equal(await entered(begin('after-stopped')), where, 'the next run has its path');
});

const config = '.config/sccache/config';
const home = (name, text) => {
  const folder = join(scratch, name);
  mkdirSync(join(folder, dirname(config)), { recursive: true });
  if (text) writeFileSync(join(folder, config), text);
  return folder;
};

test('the cache has the folder and the limit that the config file gives it', async () => {
  const run = laid('limit', { diskGB: 1e9 });
  assert.match(await run.prepare(), /^free \d+G is under/, 'the run is refused once its environment is made');
  const HOME = home('limit-home', readFileSync(join(homedir(), config), 'utf8'));
  const { SCCACHE_DIRECT, SCCACHE_CACHE_SIZE, ...plain } = run.env;
  const [file, kits] = [plain, run.env].map((from, number) => {
    const env = { ...from, HOME, SCCACHE_SERVER_UDS: join(scratch, `limit-${number}.sock`), SCCACHE_IDLE_TIMEOUT: '120' };
    servers.push(env);
    said(sccache, ['--start-server'], { env, stdio: 'ignore' });
    return JSON.parse(said(sccache, ['--show-stats', '--stats-format', 'json'], { env }));
  });
  for (const { cache_location: folder } of [file, kits]) assert.ok(folder.includes(join(HOME, '.cache/sccache')), `a cache of the test's own, not ${folder}`);
  console.log(`limit by the config file ${file.max_cache_size}, in a step ${kits.max_cache_size}; in ${kits.cache_location}`);
  assert.equal(kits.max_cache_size, file.max_cache_size, 'a step has the limit of the config file');
  assert.equal(kits.cache_location, file.cache_location, 'a step has the folder of the config file');
  assert.equal(kits.use_preprocessor_cache_mode, false, 'the shortcut for C files is off');
});

test('a config file that sets more than the limit is refused, not hidden', async () => {
  const refusal = async (name, text) => {
    const own = home(name, text), copy = join(own, 'kit'), file = join(copy, 'run.mjs'), real = 'const HOME = userInfo().homedir;';
    cpSync(kit, copy, { recursive: true });
    const code = readFileSync(file, 'utf8');
    assert.equal(code.split(real).length, 2, 'the kit names its home once');
    writeFileSync(file, code.replace(real, () => `const HOME = ${JSON.stringify(own)};`));
    const kits = await import(file), run = new kits.Run(name, { session: 'a test', issue: 1, steps: [], diskGB: 1e9 }, '0', '0');
    assert.equal(run.folder, join(own, 'runs', name), 'the run is in a home of its own');
    mkdirSync(run.folder, { recursive: true });
    return run.prepare();
  };
  const hidden = /^~\/\.config\/sccache\/config is not just a cache limit/;
  assert.doesNotMatch(await refusal('just-a-limit', '# a note\n[cache.disk]\nsize = 5000000\n'), hidden, 'a limit alone is taken');
  assert.match(await refusal('a-folder-too', '[cache.disk]\ndir = "/elsewhere"\nsize = 5000000\n'), hidden, 'a folder beside the limit is refused');
  assert.match(await refusal('a-mode-too', '[cache.disk]\nsize = 5000000\nrw_mode = "READ_ONLY"\n'), hidden, 'a mode after the limit is refused');
  assert.match(await refusal('no-config'), hidden, 'no config file is refused');
});

test('a header that is found first now is not passed over for a cached object', async () => {
  const run = laid('header', { diskGB: 1e9 }), folder = join(scratch, 'c');
  assert.match(await run.prepare(), /^free \d+G is under/, 'the run is refused once its environment is made');
  const env = { ...run.env, SCCACHE_DIR: join(scratch, 'c-cache'), SCCACHE_SERVER_UDS: join(scratch, 'c.sock'), SCCACHE_IDLE_TIMEOUT: '120' };
  servers.push(env);
  for (const [path, text] of [['near/none.h', ''], ['far/value.h', '#define VALUE 1\n'], ['main.c', '#include <stdio.h>\n#include "value.h"\nint main(void) { printf("%d", VALUE); }\n']]) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
  const prints = () => {
    said(sccache, ['gcc', '-Inear', '-Ifar', '-c', 'main.c', '-o', 'main.o'], { cwd: folder, env });
    said('gcc', ['main.o', '-o', 'main'], { cwd: folder, env });
    return said(join(folder, 'main'), []);
  };
  assert.equal(prints(), '1', 'the only header is used');
  assert.equal(prints(), '1', 'and again');
  writeFileSync(join(folder, 'near/value.h'), '#define VALUE 2\n');
  assert.equal(prints(), '2', 'the header that is found first now is used');
});

const cache = join(scratch, 'cache');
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
