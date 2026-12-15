import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SUITE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(SUITE, '..', '..', '..');
export const SESSION = '01DD1498FA0000000000000001';
export const ESC = '\u001b';
export const SIZE = [40, 10];
export const FIXTURE = `hello\r\n${ESC}[7mXY${ESC}[0m ${ESC}[1mB${ESC}[0m`;
export const ATTRIBUTE_ROW = 1;
export const INVERSE_CELLS = [[0, 1, 'X'], [1, 1, 'Y']];
export const BOLD_CELL = [3, 1, 'B'];
const RECORD = join(REPO, 'tests', 'acceptance', '1498', 'fixtures', 'record.events.jsonl');
const LOOK = join(REPO, 'crates', 'deep-canvas-marks', 'looks', 'clean.json');
const FLICKS = 705_600_000;
const BIN = join(tmpdir(), `dd5299-bin-${userInfo().uid}`);

export const CRITERION = {
  ac1: "In the replica's Terminal tab, a fixture program's `ESC[7mXY` draws X and Y with the look's terminal background as their ink and its default text as their ground, in light and in dark. The merge base draws them plain and fails, naming the cell",
  ac2: "The hub's `cells` reply through `serve` gives the same cells the same swapped colors. The merge base fails, naming the run",
  ac3: "A fixture program's `ESC[1mB` draws B bold, as the tab's `cells@1` record names it. The merge base draws it regular and fails, naming the cell",
  ac4: "Cells with no attribute keep the merge base's runs byte for byte, in light and in dark",
  ac5: 'A planted grid that ignores attributes fails the first criterion, naming the cell',
  ac6: "Shown to you: screenshots of a running session's Terminal tab with bold and inverse text, in light and in dark, taken by the check run from the app at the reference window, are attached to the PR and shown to you in the session. Whether they look right is one taste call, recorded; without it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it",
};
export const ID = Object.fromEntries(Object.entries(CRITERION).map(([k, text]) => [k, `${k.replace('ac', 'AC')} #5299.${createHash('sha256').update(text.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8)}`]));

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export function inconclusive(reason) {
  assert.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason) {
  assert.fail(`BLOCKED: ${reason}`);
}

export function lookColors(theme) {
  const look = JSON.parse(readFileSync(LOOK, 'utf8'));
  const roles = { ...look.roles, ...(look.themes?.[theme]?.roles ?? {}) };
  const hex = (role) => String(look.palette[roles[role]] ?? roles[role]).toLowerCase();
  return { bg: hex(roles.term_background ? 'term_background' : 'ground'), ink: hex('ink') };
}

export function runAt(runs, x, y) {
  const row = Array.isArray(runs) ? runs[y] : null;
  return Array.isArray(row) ? row.find((r) => Array.isArray(r) && x >= r[0] && x < r[1]) ?? null : null;
}

export function inverseProblems(runs, theme, whose) {
  const want = lookColors(theme);
  return INVERSE_CELLS.flatMap(([x, y, g]) => {
    const run = runAt(runs, x, y);
    if (!run) return [`cell (${x}, ${y}) "${g}": no run covers it in ${whose} (its runs: ${JSON.stringify(runs ?? null).slice(0, 200)})`];
    const [fg, bg] = [String(run[2]).toLowerCase(), String(run[3]).toLowerCase()];
    return fg === want.bg && bg === want.ink ? [] : [`cell (${x}, ${y}) "${g}", in the run ${JSON.stringify(run)} of ${whose}: drawn in ${fg} on ${bg}, not the ${theme} look's terminal background ${want.bg} as ink on its default text ${want.ink} as ground`];
  });
}

export function boldProblems(runs, whose) {
  const [x, y, g] = BOLD_CELL;
  const run = runAt(runs, x, y);
  if (!run) return [`cell (${x}, ${y}) "${g}": no run covers it in ${whose} (its runs: ${JSON.stringify(runs ?? null).slice(0, 200)})`];
  if (run.length !== 5 || run[4] !== 'bold') return [`cell (${x}, ${y}) "${g}": drawn regular, its run ${JSON.stringify(run)} in ${whose} is not [from, to, fg, bg, "bold"]`];
  if (run[0] !== x || run[1] !== x + 1) return [`cell (${x}, ${y}) "${g}": its bold run ${JSON.stringify(run)} in ${whose} also covers cells drawn regular`];
  return [];
}

const gitEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const git = (args, opts = {}) => execFileSync('git', args, { cwd: REPO, env: gitEnv(), maxBuffer: 1 << 30, ...opts });

function leasedBuild(cwd, args, target) {
  const env = { ...gitEnv(), CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', ...(target ? { CARGO_TARGET_DIR: target } : {}) };
  const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...args], { cwd, env, encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.status !== 0) blocked(`scripts/lease cargo ${args.join(' ')} in ${cwd === REPO ? 'this checkout' : cwd} did not build: ${`${r.stderr ?? ''}`.split('\n').filter((l) => !/Compiling|Blocking|Checking/.test(l)).join('\n').slice(-2500)}`);
}

const built = new Map();
function headBinary(name, args) {
  if (!built.has(name)) {
    leasedBuild(REPO, args);
    mkdirSync(BIN, { recursive: true });
    const out = join(BIN, name);
    copyFileSync(join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', name), out);
    built.set(name, out);
  }
  return built.get(name);
}
export const driveBinary = () => headBinary('deep-drive', ['build', '--locked', '-q', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants']);
export const showBinary = () => headBinary('deep-show', ['build', '--locked', '-q', '-p', 'deep-show', '--bin', 'deep-show']);

export function mergeBaseShowBinary() {
  const base = git(['merge-base', 'HEAD', 'origin/main'], { encoding: 'utf8' }).trim();
  const dir = join(tmpdir(), `dd5299-base-${base.slice(0, 12)}`);
  const tree = join(dir, 'tree');
  if (!existsSync(join(tree, 'Cargo.toml'))) {
    mkdirSync(tree, { recursive: true });
    const tar = join(dir, 'base.tar');
    git(['archive', '--format=tar', `--output=${tar}`, base]);
    execFileSync('tar', ['-xf', tar, '-C', tree]);
    rmSync(tar, { force: true });
    const sets = JSON.parse(readFileSync(join(tree, 'crates/deep-player/web/dist/sets.json'), 'utf8')).sets;
    for (const set of Object.values(sets)) {
      for (const part of [set.wasm, set.glue]) {
        mkdirSync(dirname(join(tree, part.path)), { recursive: true });
        writeFileSync(join(tree, part.path), git(['cat-file', 'blob', `${part.commit}:${part.path}`]));
      }
    }
  }
  leasedBuild(tree, ['build', '--locked', '-q', '-p', 'deep-show', '--bin', 'deep-show'], join(dir, 'target'));
  return { base, bin: join(dir, 'target', 'debug', 'deep-show') };
}

const folders = [];
export function scratch(name) {
  const dir = mkdtempSync(join('/tmp', `dd5299-${name}-`));
  folders.push(dir);
  return dir;
}
export function removeScratch() {
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
}
const cleanEnv = (extra) => {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('DEEP_') && !k.startsWith('GIT_')) env[k] = v;
  return { ...env, ...extra };
};

export class Replica {
  #child;
  #buffer = '';
  #waiting = [];
  #exited = false;
  #err = '';
  #t = 0;

  constructor(child) {
    this.#child = child;
    child.stdout.setEncoding('utf8').on('data', (d) => {
      this.#buffer += d;
      for (let i = this.#buffer.indexOf('\n'); i >= 0; i = this.#buffer.indexOf('\n')) {
        const line = this.#buffer.slice(0, i);
        this.#buffer = this.#buffer.slice(i + 1);
        let parsed;
        try {
          parsed = JSON.parse(line);
        } catch {
          parsed = { unparsed: line };
        }
        this.#waiting.shift()?.(parsed);
      }
    });
    child.stderr.setEncoding('utf8').on('data', (d) => {
      this.#err = (this.#err + d).slice(-4000);
    });
    child.on('exit', () => {
      this.#exited = true;
      for (const wake of this.#waiting.splice(0)) wake({ exited: true });
    });
  }

  static async launch(theme, plant) {
    if (process.platform !== 'darwin') inconclusive(`the replica renders on macOS only; this is ${process.platform}`);
    const bin = driveBinary();
    const dir = scratch('replica');
    const out = join(dir, 'out');
    const home = join(dir, 'home');
    mkdirSync(out);
    mkdirSync(home);
    const child = spawn(bin, ['--out', out], { cwd: REPO, env: cleanEnv({ HOME: home, TMPDIR: dir, ...(plant ? { DEEP_DRIVE_PLANT: plant } : {}) }), stdio: ['pipe', 'pipe', 'pipe'] });
    const r = new Replica(child);
    const ready = await r.#next(300_000);
    if (ready.ready !== true) {
      await r.stop();
      assert.fail(`deep-drive did not start${plant ? ` with DEEP_DRIVE_PLANT=${plant}` : ''}: ${JSON.stringify(ready).slice(0, 300)} ${r.#err.slice(-600)}`);
    }
    await r.must(`launching on the fixture record in ${theme}`, { call: 'launch', launch: { from: 'fixture', fixture: RECORD, theme } });
    return r;
  }

  #next(ms) {
    if (this.#exited) return Promise.resolve({ exited: true });
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ timedOut: ms }), ms);
      this.#waiting.push((line) => {
        clearTimeout(timer);
        resolve(line);
      });
    });
  }

  async must(what, args) {
    const reply = this.#next(300_000);
    this.#child.stdin.write(`${JSON.stringify(args)}\n`);
    const got = await reply;
    if (got.exited || got.timedOut || got.unparsed !== undefined) blocked(`deep-drive gave no JSON reply to ${what}: ${JSON.stringify(got).slice(0, 300)} ${this.#err.slice(-600)}`);
    if (typeof got.t === 'number') this.#t = got.t;
    if (got.ok !== true) assert.fail(`${what}: the replica answered ${JSON.stringify(got.error ?? got).slice(0, 700)} to ${JSON.stringify(args).slice(0, 300)}`);
    return got;
  }

  async write(output) {
    await this.must(`session ${SESSION}'s terminal, its program writing ${JSON.stringify(output)}`, { call: 'terminal', terminal: { session: SESSION, size: SIZE, output } });
  }

  async wait(ms) {
    await this.must(`waiting ${ms} ms of the replica's clock`, { call: 'wait_for', wait_for: { t: this.#t + Math.round((ms * FLICKS) / 1000) }, timeout: ms + 5_000 });
  }

  async grid() {
    const r = await this.must('see', { call: 'see' });
    const grids = (r.snapshot?.items ?? []).filter((i) => i?.value?.kind === 'cells@1');
    assert.ok(grids.length <= 1, `the frame drew one cells@1 item, not ${grids.length}`);
    return grids[0] ?? null;
  }

  async openTerminalTab() {
    const address = `session/${SESSION}`;
    const opened = await this.must(`opening ${address}`, { call: 'open', open: { address } });
    assert.equal(opened.address, address, `opening ${address} shows it: ${JSON.stringify(opened).slice(0, 300)}`);
    const button = await this.must("probing the session page's Terminal button", { call: 'probe', locator: { role: 'button', name: 'Terminal' } });
    await this.must("your click on the session page's Terminal button", { call: 'act', act: { kind: 'click', point: button.point, source: 'hid' } });
    for (let i = 0; i < 40; i++) {
      const g = await this.grid();
      if (g?.value?.text?.[0]?.trimEnd() === 'hello') return g;
      await this.wait(50);
    }
    assert.fail(`the Terminal tab never drew its row "hello" within 2 s of the replica's clock: ${JSON.stringify((await this.grid())?.value ?? null).slice(0, 300)}`);
  }

  async screenshot() {
    return this.must('a screenshot of the window', { call: 'screenshot', screenshot: { target: 'window' } });
  }

  async stop() {
    try {
      this.#child.stdin.end();
    } catch {}
    const deadline = Date.now() + 5_000;
    while (!this.#exited && Date.now() < deadline) await sleep(20);
    if (!this.#exited && this.#child.pid) {
      try {
        process.kill(this.#child.pid, 'SIGKILL');
      } catch {}
    }
  }
}

export async function withReplica(theme, body, plant) {
  const r = await Replica.launch(theme, plant);
  try {
    return await body(r);
  } finally {
    await r.stop();
  }
}

export async function tabRunsAfterFixture(theme, plant) {
  const item = await withReplica(theme, async (r) => {
    await r.write(FIXTURE);
    return r.openTerminalTab();
  }, plant);
  return item?.value?.runs;
}

const PROGRAM = `
const fs = require('node:fs');
const out = Buffer.from(process.argv[2], 'hex');
let off = 0;
while (off < out.length) { try { off += fs.writeSync(1, out, off); } catch (e) { if (e.code !== 'EAGAIN') throw e; } }
process.stdin.resume();
setInterval(() => {}, 1000);
`;

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export async function serveRepliesAfterFixture(bin, appearance) {
  const dir = scratch('serve');
  const home = join(dir, 'home');
  mkdirSync(home);
  const program = join(dir, 'writer.cjs');
  writeFileSync(program, PROGRAM);
  const child = spawn(bin, ['serve'], { cwd: REPO, env: { HOME: home, TMPDIR: dir, PATH: '/usr/bin:/bin', TERM: 'xterm-256color', LANG: 'en_US.UTF-8' }, stdio: ['pipe', 'pipe', 'pipe'] });
  const known = new Set();
  let buffer = '';
  let err = '';
  const waiting = [];
  let ended = false;
  child.stdout.setEncoding('utf8').on('data', (d) => {
    buffer += d;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const line = buffer.slice(0, i);
      buffer = buffer.slice(i + 1);
      waiting.shift()?.(line);
    }
  });
  child.stderr.setEncoding('utf8').on('data', (d) => {
    err = (err + d).slice(-4000);
  });
  child.on('exit', () => {
    ended = true;
    for (const wake of waiting.splice(0)) wake(null);
  });
  const call = (c, ms = 120_000) => new Promise((resolve) => {
    if (ended) return resolve(null);
    const timer = setTimeout(() => resolve(null), ms);
    waiting.push((line) => {
      clearTimeout(timer);
      resolve(line === null ? null : JSON.parse(line));
    });
    child.stdin.write(`${JSON.stringify(c)}\n`);
  });
  try {
    const first = await call({ appearance });
    if (first?.ok !== true) assert.fail(`deep-show serve accepts the setup {"appearance": "${appearance}"}: ${JSON.stringify(first)} ${err.slice(-800)}`);
    const opened = await call({ call: 'terminal_open', terminal: 'T1', session: 'sess-5299', cols: SIZE[0], rows: SIZE[1], program: { argv: [process.execPath, program, Buffer.from(FIXTURE, 'latin1').toString('hex')], env: { HOME: dir, PATH: '/usr/bin:/bin', TERM: 'xterm-256color', LANG: 'en_US.UTF-8' }, cwd: dir } });
    for (const p of [opened?.host, opened?.program]) if (p?.pid) known.add(p.pid);
    if (opened?.code !== undefined || !opened) assert.fail(`the session's terminal opens on serve: ${JSON.stringify(opened)} ${err.slice(-800)}`);
    const until = Date.now() + 60_000;
    let cells = null;
    while (Date.now() < until) {
      cells = await call({ call: 'cells', terminal: 'T1' });
      if (String(cells?.text?.[ATTRIBUTE_ROW] ?? '').startsWith('XY B')) break;
      await sleep(100);
    }
    assert.ok(String(cells?.text?.[ATTRIBUTE_ROW] ?? '').startsWith('XY B'), `serve's terminal shows the program's "XY B" within 60 s: ${JSON.stringify(cells?.text ?? cells).slice(0, 300)}`);
    const cell = await call({ call: 'cell', terminal: 'T1', x: INVERSE_CELLS[0][0], y: INVERSE_CELLS[0][1] });
    return { cells, cell };
  } finally {
    child.stdin.end();
    for (let i = 0; i < 100 && !ended; i++) await sleep(100);
    for (const pid of [...known, child.pid]) if (pid && alive(pid)) process.kill(pid, 'SIGKILL');
  }
}

const MS = FLICKS / 1000;
export function cellsThroughCanvas(bin, feed, appearance) {
  const dir = scratch('run');
  const home = join(dir, 'home');
  mkdirSync(home);
  const session = 'sess-5299';
  const scenario = {
    evidence: dir,
    sessions: { [session]: { thread: 'thread-5299', name: 'Claude Code: bold and inverse', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3001, ppid: 1, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 }],
    clock: { lead: 2 * MS, check: MS / 2 },
    displays: [{ uuid: '37D8832A-2D66-02CA-B9F7-8F30A301B230', bounds: [0, 0, 1512, 982], scale: 2, refresh_hz: 120, next_vsync: FLICKS / 120, color_space: 'p3' }],
    window: [1512, 982],
    calls: [
      { call: 'terminal_open', at: 2 * MS, terminal: 't-session', session, cols: SIZE[0], rows: SIZE[1], feed: [{ at: 10 * MS, text: feed }] },
      { call: 'cells', at: 200 * MS, session, tab: 'terminal', appearance },
    ],
  };
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', timeout: 300_000, maxBuffer: 64 << 20, env: { HOME: home, PATH: '/usr/bin:/bin', TERM: 'xterm-256color', LANG: 'en_US.UTF-8' } });
  assert.equal(run.status, 0, `deep-show run exits 0: ${`${run.stderr}`.slice(-800)}`);
  const answer = JSON.parse(run.stdout.split('\n')[0]);
  assert.equal(answer.ok, true, `deep-show run answers the scenario: ${JSON.stringify(answer).slice(0, 600)}`);
  const [opened, cells] = answer.replies;
  assert.equal(opened?.opened, true, `the session's terminal opens: ${JSON.stringify(opened)}`);
  return cells ?? {};
}

export const REFERENCE_MODELS = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];
export function referenceMacProblem() {
  if (process.platform !== 'darwin') return `this is ${process.platform}, not macOS`;
  let model = '';
  try {
    model = execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).trim();
  } catch {}
  return REFERENCE_MODELS.includes(model) ? null : `not a reference Mac (${REFERENCE_MODELS.join(', ')}): hw.model is ${model || 'unknown'}`;
}
