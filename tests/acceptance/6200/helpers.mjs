import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const JOB = join(CHECKOUT, 'scripts', 'main-watch.mjs');
export const LONG = { timeout: 1_800_000 }; // deadline: a tick that never ends fails the test instead of hanging the run
export const LANDINGS = 5;
export const GB = 1e9;
export const LIMIT = 100 * GB;
export const PIECE = 256 * 2 ** 20;
export const OVER_PIECES = 404;
export const UNDER_PIECES = 360;
export const HELD = 'debug/deps/libheld-0123456789abcdef.rmeta';
export const HELD_TEXT = 'a build file a process still has open\n';

const script = (path, content) => {
  writeFileSync(path, content);
  chmodSync(path, 0o755);
};
const lines = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []);

function apparentDu(probe) {
  const du = spawnSync('sh', ['-c', 'command -v du'], { encoding: 'utf8' }).stdout.trim();
  assert.ok(du, 'no du on PATH');
  const flag = spawnSync(du, ['--apparent-size', '-sk', probe], { encoding: 'utf8' }).status === 0 ? '--apparent-size' : '-A';
  assert.equal(spawnSync(du, [flag, '-sk', probe], { encoding: 'utf8' }).status, 0, `${du} reads no apparent size with ${flag}`);
  return `#!/bin/sh\nexec ${JSON.stringify(du)} ${flag} "$@"\n`;
}

const RECORD = (log, name, code) => `#!/bin/sh\nprintf '%s\\n' "${name} $*" >> ${JSON.stringify(log)}\necho "stand-in ${name}: not here" >&2\nexit ${code}\n`;

export function sandbox() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6200-')));
  const home = join(dir, 'home'), bin = join(dir, 'bin'), temp = join(dir, 'tmp');
  for (const folder of [home, bin, temp]) mkdirSync(folder);
  writeFileSync(join(home, '.gitconfig'), '[user]\n\tname = Fixture\n\temail = fixture@example.invalid\n[commit]\n\tgpgsign = false\n[init]\n\tdefaultBranch = main\n[core]\n\thooksPath = /dev/null\n');
  const calls = join(dir, 'calls.log');
  for (const name of ['gh', 'claude', 'codex', 'cargo', 'rustc', 'npm']) script(join(bin, name), RECORD(calls, name, 1));
  script(join(bin, 'du'), apparentDu(dir));
  script(join(bin, 'deep'), `#!/bin/sh\nprintf '%s\\n' "deep $*" >> ${JSON.stringify(calls)}\nif [ "$1" = lease ] && [ "$2" = -- ]; then shift 2; exec "$@"; fi\necho "stand-in deep: no $*" >&2\nexit 1\n`);
  const env = {
    ...process.env,
    HOME: home, TMPDIR: temp, XDG_CACHE_HOME: join(home, '.cache'), XDG_CONFIG_HOME: join(home, '.config'), XDG_DATA_HOME: join(home, '.local', 'share'), XDG_STATE_HOME: join(home, '.local', 'state'),
    PATH: `${bin}${delimiter}${process.env.PATH}`, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', TZ: 'UTC',
    T6200_NOTES: join(dir, 'notes.jsonl'),
  };
  for (const name of Object.keys(env)) {
    if (/^(DEEP_|CLAUDE|ANTHROPIC_|OPENAI_|CODEX_|GH_|GITHUB_|CARGO_|RUSTC|RUSTFLAGS|XDG_RUNTIME)/.test(name) || ['NODE_TEST_CONTEXT', 'NODE_OPTIONS', 'AI_AGENT', 'RUSTC_WRAPPER'].includes(name)) delete env[name];
  }
  const cargo = spawnSync('sh', ['-c', 'command -v cargo'], { env, encoding: 'utf8' }).stdout.trim();
  assert.equal(cargo, join(bin, 'cargo'), `the sandbox's cargo isn't its stand-in: ${cargo}`);
  const box = { dir, home, env, calls, children: [] };
  box.cleanup = () => {
    for (const child of box.children) if (child.exitCode === null && child.signalCode === null) try { process.kill(-child.pid, 'SIGKILL'); } catch {}
    rmSync(dir, { recursive: true, force: true });
  };
  return box;
}

export function launch(box, argv, { cwd = box.dir, stdin = 'ignore' } = {}) {
  const child = spawn(argv[0], argv.slice(1), { cwd, env: box.env, detached: true, stdio: [stdin, 'pipe', 'pipe'] });
  box.children.push(child);
  let stdout = '', stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; child.emit('out', stdout); });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  child.done = new Promise((resolve) => child.on('close', (status, signal) => resolve({ status, signal, stdout, stderr })));
  return child;
}

export function ended(child, ms) {
  const stop = setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch {} }, ms); // deadline: a run that never ends is stopped by its group's PID and read as it stands
  return child.done.finally(() => clearTimeout(stop));
}

export async function tick(box, fx) {
  const started = Date.now();
  const run = await ended(launch(box, [process.execPath, JOB, 'tick'], { cwd: fx.mac }), 900_000); // deadline: a tick that hangs is stopped, never waited for
  return { ...run, started, ended: Date.now() };
}

const NOTE_LANE = `import { appendFileSync, existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
const target = join(process.cwd(), 'target');
const walk = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)) : [relative(target, join(dir, entry.name))])) : []);
appendFileSync(process.env.T6200_NOTES, JSON.stringify({ lane: process.argv[2], cwd: process.cwd(), incremental: Object.hasOwn(process.env, 'CARGO_INCREMENTAL') ? process.env.CARGO_INCREMENTAL : null, files: walk(target), t: Date.now() }) + '\\n');
console.log('noted the ' + process.argv[2] + ' lane');
`;

const lanesShim = () => `export * from ${JSON.stringify(pathToFileURL(join(CHECKOUT, 'scripts', 'lanes.mjs')).href)};
export const checks = [
  { name: 'typecheck', commands: [[process.execPath, 'scripts/note-lane.mjs', 'typecheck']], fix: 'Not a lane the job runs.' },
  { name: 'unit', commands: [[process.execPath, 'scripts/note-lane.mjs', 'unit']], fix: 'Repair the behavior named by the failing test.' },
  { name: 'lint', commands: [[process.execPath, 'scripts/note-lane.mjs', 'lint']], fix: 'Repair the finding named above.' },
];
`;

const write = (cwd, files) => {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
};

export function watched(box) {
  const origin = join(box.dir, 'origin.git'), work = join(box.dir, 'work'), mac = join(box.dir, 'mac');
  const git = (cwd) => (...args) => execFileSync('git', args, { cwd, env: box.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git(box.dir)('init', '-q', '--bare', '-b', 'main', origin);
  mkdirSync(work);
  write(work, {
    'scripts/lanes.mjs': lanesShim(),
    'scripts/note-lane.mjs': NOTE_LANE,
    'scripts/known-failures.json': `${JSON.stringify({ failures: {}, lint: {}, timing: [], skips: [] }, null, 2)}\n`,
    '.gitignore': 'target/\nnode_modules/\n',
    'README.md': 'The repository the main watch watches in the acceptance tests of #6200.\n',
  });
  git(work)('init', '-q', '-b', 'main');
  git(work)('add', '-A');
  git(work)('commit', '-qm', 'r0: the watched repository');
  git(work)('remote', 'add', 'origin', origin);
  git(work)('push', '-q', 'origin', 'main');
  git(box.dir)('clone', '-q', origin, mac);
  return { origin, work, mac, git: git(work), landed: 0 };
}

export function land(fx, count = LANDINGS) {
  for (let k = 0; k < count; k++) {
    fx.landed += 1;
    write(fx.work, { [`landings/l${fx.landed}`]: `l${fx.landed}\n` });
    fx.git('add', '-A');
    fx.git('commit', '-qm', `Landing ${fx.landed}`);
  }
  fx.git('push', '-q', 'origin', 'main');
}

export const notes = (box) => lines(box.env.T6200_NOTES);
export const calls = (box) => (existsSync(box.calls) ? readFileSync(box.calls, 'utf8').split('\n').filter(Boolean) : []);

export function filesUnder(dir) {
  if (!existsSync(dir)) return [];
  const walk = (at) => readdirSync(at, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(join(at, entry.name)) : [relative(dir, join(at, entry.name))]));
  return walk(dir).sort();
}

export function sizes(box, dir) {
  const kib = Number(execFileSync('du', ['-sk', dir], { encoding: 'utf8', env: box.env }).trim().split(/\s+/)[0]);
  const apparent = filesUnder(dir).reduce((sum, path) => sum + statSync(join(dir, path)).size, 0);
  return { used: kib * 1024, apparent };
}

export function fill(box, target, pieces) {
  const old = [];
  const put = (path, content) => {
    mkdirSync(dirname(join(target, path)), { recursive: true });
    writeFileSync(join(target, path), content);
    old.push(path);
  };
  for (let k = 0; k < pieces; k++) {
    const hash = (0x10000000 + k).toString(16);
    const path = k % 2 ? `debug/incremental/crate${k}-${hash}/s-${hash}/query-cache.bin` : `debug/deps/libcrate${k}-${hash}.rlib`;
    mkdirSync(dirname(join(target, path)), { recursive: true });
    writeFileSync(join(target, path), '');
    truncateSync(join(target, path), PIECE);
    old.push(path);
  }
  put('release/deep-fixture', 'an old release binary\n');
  put('acceptance-1/debug/deps/libold-0000000000000001.rlib', 'an old acceptance build\n');
  put('.rustc_info.json', '{}\n');
  put('CACHEDIR.TAG', 'Signature: 8a477f597d28d172789f06886806bc55\n');
  put(HELD, HELD_TEXT);
  return { old: old.sort(), sizes: sizes(box, target) };
}

export async function hold(box, file) {
  const child = launch(box, [process.execPath, '-e', "const fs = require('node:fs'); const fd = fs.openSync(process.argv[1], 'r'); process.stdout.write('open ' + fd + '\\n'); process.stdin.resume();", file], { stdin: 'pipe' });
  await new Promise((resolve, reject) => {
    const stop = setTimeout(() => reject(Error(`the process holding ${file} never said it opened it`)), 60_000); // deadline: a holder that never opens fails the setup instead of hanging
    child.on('out', (text) => { if (text.includes('open ')) { clearTimeout(stop); resolve(); } });
    child.on('close', () => { clearTimeout(stop); reject(Error(`the process holding ${file} ended before it opened it`)); });
  });
  const fds = `/proc/${child.pid}/fd`;
  const open = existsSync(fds) ? readdirSync(fds).map((fd) => { try { return readlinkSync(join(fds, fd)); } catch { return ''; } }).join('\n') : spawnSync('lsof', ['-p', String(child.pid)], { encoding: 'utf8' }).stdout;
  assert.ok(open.includes(realpathSync(file)), `the holder ${child.pid} doesn't have ${file} open:\n${open}`);
  return child;
}

export const alive = (child) => {
  try {
    process.kill(child.pid, 0);
    return child.exitCode === null && child.signalCode === null;
  } catch {
    return false;
  }
};

export async function scene({ pieces, held = false }) {
  const box = sandbox();
  try {
    const fx = watched(box);
    const first = await tick(box, fx);
    const firstNotes = notes(box).filter(({ t }) => t >= first.started);
    const checkout = firstNotes[0]?.cwd;
    assert.ok(checkout && firstNotes.every(({ cwd }) => cwd === checkout), `the first tick, on a repository never run, ran no lane in one checkout\nnotes: ${JSON.stringify(firstNotes)}\n${dump(box, first)}`);
    const target = join(checkout, 'target');
    const filled = fill(box, target, pieces);
    const holder = held ? await hold(box, join(target, HELD)) : null;
    land(fx);
    const second = await tick(box, fx);
    const secondNotes = notes(box).filter(({ t }) => t >= second.started);
    const after = filesUnder(target);
    const heldAfter = existsSync(join(target, HELD)) ? readFileSync(join(target, HELD), 'utf8') : null;
    const holderAlive = holder ? alive(holder) : null;
    return { box, fx, first, firstNotes, checkout, target, ...filled, second, secondNotes, after, heldAfter, holderAlive };
  } catch (error) {
    box.cleanup();
    throw error;
  }
}

export const dump = (box, ...runs) => [
  `stand-in calls:\n${calls(box).join('\n')}`,
  ...runs.filter(Boolean).map((run) => `exit ${run.status}${run.signal ? ` (${run.signal})` : ''}\nstdout:\n${run.stdout.slice(-6000)}\nstderr:\n${run.stderr.slice(-3000)}`),
].join('\n');

export const lanesOf = (list) => list.map(({ lane }) => lane).sort();

export { assert };
