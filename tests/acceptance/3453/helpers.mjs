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
export const BEL = '\u0007';
export const QUERY_BG = `${ESC}]11;?${BEL}`;
export const QUERY_FG = `${ESC}]10;?${BEL}`;
export const SIZE = [40, 10];
export const EMPTY = [SIZE[0] - 1, SIZE[1] - 1];
export const TRUE_COLOR = { fg: '#2c2c2c', bg: '#000000' };
const RECORD = join(REPO, 'tests', 'acceptance', '1498', 'fixtures', 'record.events.jsonl');
const LOOK = join(REPO, 'crates', 'deep-canvas-marks', 'looks', 'clean.json');
const FLICKS = 705_600_000;
const BIN = join(tmpdir(), `dd3453-bin-${userInfo().uid}`);

export const CRITERION = {
  ac1: "With the appearance set to dark, a replica of a session's terminal tab draws an empty cell on the dark look's terminal background and its default text in the dark ink. The merge base draws the light ground and fails this test, naming the cell",
  ac2: "In dark, a fixture program that sends `OSC 11 ; ?` reads back the background the tab draws, and `OSC 10 ; ?` its default text. The merge base answers the light look's and fails, naming the answer",
  ac3: "In light, the tab's cells and both answers are byte-equal to the merge base's",
  ac4: 'A cell a program colored in true color draws as sent in both appearances',
  ac5: 'With the tab open, a change from light to dark draws the dark colors on the next frame the tab draws, and a query after it answers the dark background. A planted host that keeps the colors it started with fails, naming the answer',
  ac6: "Shown to you: screenshots of a running session's terminal tab in light and in dark, taken by the check run from the app at the reference window, are attached to the PR and shown to you in the session. Whether they look right is one taste call, recorded; without it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it",
};
export const ID = Object.fromEntries(Object.entries(CRITERION).map(([k, text]) => [k, `#3453.${createHash('sha256').update(text.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8)}`]));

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

export const trueColorBytes = () => {
  const rgb = (h) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16)).join(';');
  return `${ESC}[38;2;${rgb(TRUE_COLOR.fg)}m${ESC}[48;2;${rgb(TRUE_COLOR.bg)}mXY${ESC}[0m`;
};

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
  const dir = join(tmpdir(), `dd3453-base-${base.slice(0, 12)}`);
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
  const dir = mkdtempSync(join('/tmp', `dd3453-${name}-`));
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

export function parseColorAnswer(text, code) {
  const m = new RegExp(`\\x1b\\]${code};rgb:([0-9a-fA-F]{2,4})/([0-9a-fA-F]{2,4})/([0-9a-fA-F]{2,4})(?:\\x07|\\x1b\\\\)`).exec(text);
  return m ? { bytes: m[0], color: `#${[m[1], m[2], m[3]].map((h) => h.slice(0, 2).toLowerCase()).join('')}` } : null;
}
export const shown = (text) => [...Buffer.from(text, 'latin1')].map((c) => (c >= 0x20 && c < 0x7f && c !== 0x5c ? String.fromCharCode(c) : `\\x${c.toString(16).padStart(2, '0')}`)).join('');

const QUERIES = { 11: ['OSC 11 ; ?', 'terminal background'], 10: ['OSC 10 ; ?', 'default text'] };
export function answerProblem(read, code, color, whose) {
  const [query, role] = QUERIES[code];
  const a = parseColorAnswer(read, code);
  if (!a) return `the answer to ${query}: none; the program read "${shown(read).slice(0, 160)}", wanting ${whose} ${role} ${color}`;
  return a.color === color ? null : `the answer to ${query}: "${shown(a.bytes)}" (${a.color}), not ${whose} ${role} ${color}`;
}
export const answerProblems = (read, want, whose) => [answerProblem(read, 11, want.bg, whose), answerProblem(read, 10, want.ink, whose)].filter(Boolean);

export function drawnCell(item, x, y) {
  const runs = item?.value?.runs?.[y];
  const ground = item?.value?.bg;
  if (!Array.isArray(runs) || typeof ground !== 'string') return null;
  const run = runs.find((r) => Array.isArray(r) && x >= r[0] && x < r[1]);
  return run ? { fg: String(run[2]).toLowerCase(), bg: String(run[3]).toLowerCase() } : { fg: null, bg: ground.toLowerCase() };
}

export function cellProblems(item, want, theme) {
  const out = [];
  const empty = drawnCell(item, EMPTY[0], EMPTY[1]);
  const text = drawnCell(item, 0, 0);
  const named = `(the Terminal tab's cells@1 item: ${JSON.stringify(item?.value ?? null).slice(0, 240)})`;
  if (!empty) out.push(`the empty cell (${EMPTY[0]}, ${EMPTY[1]}): the tab names no colors it drew it in ${named}`);
  else if (empty.bg !== want.bg) out.push(`the empty cell (${EMPTY[0]}, ${EMPTY[1]}): drawn on ${empty.bg}, not the ${theme} look's terminal background ${want.bg}`);
  if (!text) out.push(`the default text "h" at cell (0, 0): the tab names no colors it drew it in ${named}`);
  else if (text.fg !== want.ink) out.push(`the default text "h" at cell (0, 0): drawn in ${text.fg}, not the ${theme} ink ${want.ink}`);
  return out;
}

export class Replica {
  #child;
  #buffer = '';
  #waiting = [];
  #exited = false;
  #err = '';
  #t = 0;
  #input = '';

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
    const r = await this.must(`session ${SESSION}'s terminal, its program writing "${shown(output).slice(0, 80)}"`, { call: 'terminal', terminal: { session: SESSION, size: SIZE, output } });
    const input = r.terminal?.input;
    assert.equal(typeof input, 'string', `terminal answers terminal.input: ${JSON.stringify(r).slice(0, 300)}`);
    const fresh = input.slice(this.#input.length);
    this.#input = input;
    return fresh;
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

  async appearance(appearance) {
    await this.must(`the platform telling the window its appearance is now ${appearance}`, { call: 'window', window: { appearance } });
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

const PROGRAM = `
const fs = require('node:fs');
const [log, outHex] = process.argv.slice(2);
if (process.stdin.isTTY) process.stdin.setRawMode(true);
let all = Buffer.alloc(0);
fs.writeFileSync(log, '');
process.stdin.on('data', (b) => { all = Buffer.concat([all, b]); fs.writeFileSync(log, all.toString('hex')); });
process.stdin.resume();
const out = Buffer.from(outHex, 'hex');
let off = 0;
while (off < out.length) { try { off += fs.writeSync(1, out, off); } catch (e) { if (e.code !== 'EAGAIN') throw e; } }
const until = Date.now() + 5000;
const answered = () => /\\x1b\\]11;[^\\x07\\x1b]*(\\x07|\\x1b\\\\)/.test(all.toString('latin1')) && /\\x1b\\]10;[^\\x07\\x1b]*(\\x07|\\x1b\\\\)/.test(all.toString('latin1'));
const poll = setInterval(() => { if (answered() || Date.now() > until) { clearInterval(poll); fs.writeFileSync(log + '.done', '1'); } }, 10);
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

export async function askThroughServe(bin, setup, output) {
  const dir = scratch('serve');
  const home = join(dir, 'home');
  mkdirSync(home);
  const program = join(dir, 'asker.cjs');
  writeFileSync(program, PROGRAM);
  const log = join(dir, 'read.hex');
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
    const first = await call(setup);
    if (first?.ok !== true) assert.fail(`deep-show serve accepts the setup ${JSON.stringify(setup)}: ${JSON.stringify(first)} ${err.slice(-800)}`);
    const opened = await call({ call: 'terminal_open', terminal: 'T1', session: 'sess-3453', cols: SIZE[0], rows: SIZE[1], program: { argv: [process.execPath, program, log, Buffer.from(output, 'latin1').toString('hex')], env: { HOME: dir, PATH: '/usr/bin:/bin', TERM: 'xterm-256color', LANG: 'en_US.UTF-8' }, cwd: dir } });
    for (const p of [opened?.host, opened?.program]) if (p?.pid) known.add(p.pid);
    if (opened?.code !== undefined || !opened) assert.fail(`the session's terminal opens on serve: ${JSON.stringify(opened)} ${err.slice(-800)}`);
    const until = Date.now() + 60_000;
    while (!existsSync(`${log}.done`) && Date.now() < until) await sleep(50);
    const read = Buffer.from(readFileSync(log, 'utf8'), 'hex').toString('latin1');
    const empty = await call({ call: 'cell', terminal: 'T1', x: EMPTY[0], y: EMPTY[1] });
    const text = await call({ call: 'cell', terminal: 'T1', x: 0, y: 0 });
    return { read, empty, text };
  } finally {
    child.stdin.end();
    for (let i = 0; i < 100 && !ended; i++) await sleep(100);
    for (const pid of [...known, child.pid]) if (pid && alive(pid)) process.kill(pid, 'SIGKILL');
  }
}

const MS = FLICKS / 1000;
export function cellsThroughCanvas(bin, feed) {
  const dir = scratch('run');
  const home = join(dir, 'home');
  mkdirSync(home);
  const session = 'sess-3453';
  const scenario = {
    evidence: dir,
    sessions: { [session]: { thread: 'thread-3453', name: 'Claude Code: terminal colors', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3001, ppid: 1, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 }],
    clock: { lead: 2 * MS, check: MS / 2 },
    displays: [{ uuid: '37D8832A-2D66-02CA-B9F7-8F30A301B230', bounds: [0, 0, 1512, 982], scale: 2, refresh_hz: 120, next_vsync: FLICKS / 120, color_space: 'p3' }],
    window: [1512, 982],
    calls: [
      { call: 'terminal_open', at: 2 * MS, terminal: 't-session', session, cols: SIZE[0], rows: SIZE[1], feed: [{ at: 10 * MS, text: feed }] },
      { call: 'cells', at: 200 * MS, session, tab: 'terminal' },
    ],
  };
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', timeout: 300_000, maxBuffer: 64 << 20, env: { HOME: home, PATH: '/usr/bin:/bin', TERM: 'xterm-256color', LANG: 'en_US.UTF-8' } });
  assert.equal(run.status, 0, `deep-show run exits 0: ${`${run.stderr}`.slice(-800)}`);
  const answer = JSON.parse(run.stdout.split('\n')[0]);
  assert.equal(answer.ok, true, `deep-show run answers the scenario: ${JSON.stringify(answer).slice(0, 600)}`);
  const [opened, cells] = answer.replies;
  assert.equal(opened?.opened, true, `the session's terminal opens: ${JSON.stringify(opened)}`);
  const { bg, fg, cursor, text, runs, glyphs } = cells ?? {};
  return { bg, fg, cursor, text, runs, glyphs };
}

export const REFERENCE_MODELS = ['Mac15,7', 'Mac15,12'];
export function referenceMacProblem() {
  if (process.platform !== 'darwin') return `this is ${process.platform}, not macOS`;
  let model = '';
  try {
    model = execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).trim();
  } catch {}
  return REFERENCE_MODELS.includes(model) ? null : `not a reference Mac (${REFERENCE_MODELS.join(' or ')}): hw.model is ${model || 'unknown'}`;
}
