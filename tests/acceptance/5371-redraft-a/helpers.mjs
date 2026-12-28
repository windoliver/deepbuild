import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

export const SUITE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(SUITE, '..', '..', '..');
export const SESSION = '01DD1498FA0000000000000001';
export const ESC = '\u001b';
export const SIZE = [40, 10];
export const FONTS = join(REPO, 'crates', 'deep-text', 'fonts');
export const MONO_FACES = { Regular: 'JetBrainsMono-Regular.ttf', Medium: 'JetBrainsMono-Medium.ttf', Bold: 'JetBrainsMono-Bold.ttf' };
const RECORD = join(REPO, 'tests', 'acceptance', '1498', 'fixtures', 'record.events.jsonl');
const FLICKS = 705_600_000;
const BIN = join(tmpdir(), `dd5371a-bin-${userInfo().uid}`);

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export function inconclusive(reason) {
  assert.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason) {
  assert.fail(`BLOCKED: ${reason}`);
}

const gitEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const git = (args, opts = {}) => execFileSync('git', args, { cwd: REPO, env: gitEnv(), maxBuffer: 1 << 30, ...opts });

function leasedBuild(cwd, args, target) {
  const env = { ...gitEnv(), CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', ...(target ? { CARGO_TARGET_DIR: target } : {}) };
  const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...args], { cwd, env, encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.status !== 0) blocked(`scripts/lease cargo ${args.join(' ')} in ${cwd === REPO ? 'this checkout' : cwd} did not build: ${`${r.stderr ?? ''}`.split('\n').filter((l) => !/Compiling|Blocking|Checking/.test(l)).join('\n').slice(-2500)}`);
}

const DRIVE_BUILD = ['build', '--locked', '-q', '-p', 'deep-replica', '--bin', 'deep-drive'];
let headDrive = null;
export function driveBinary() {
  if (!headDrive) {
    leasedBuild(REPO, DRIVE_BUILD);
    mkdirSync(BIN, { recursive: true });
    headDrive = join(BIN, 'deep-drive');
    copyFileSync(join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-drive'), headDrive);
  }
  return headDrive;
}

export function mergeBaseDriveBinary() {
  const base = git(['merge-base', 'HEAD', 'origin/main'], { encoding: 'utf8' }).trim();
  const dir = join(tmpdir(), `dd5371a-base-${base.slice(0, 12)}`);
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
  leasedBuild(tree, DRIVE_BUILD, join(dir, 'target'));
  return { base, bin: join(dir, 'target', 'debug', 'deep-drive') };
}

const folders = [];
function scratch(name) {
  const dir = mkdtempSync(join('/tmp', `dd5371a-${name}-`));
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

function boundedWait(promise, ms, timedOut) {
  let timer;
  const deadline = new Promise((resolve) => {
    timer = setTimeout(() => resolve(timedOut), ms); // deadline: turns a replica that never answers into a failure
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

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

  static async launch(theme, bin) {
    if (process.platform !== 'darwin') inconclusive(`the replica renders on macOS only; this is ${process.platform}`);
    const dir = scratch('replica');
    const out = join(dir, 'out');
    const home = join(dir, 'home');
    mkdirSync(out);
    mkdirSync(home);
    const child = spawn(bin, ['--out', out], { cwd: REPO, env: cleanEnv({ HOME: home, TMPDIR: dir }), stdio: ['pipe', 'pipe', 'pipe'] });
    const r = new Replica(child);
    const ready = await r.#next();
    if (ready.ready !== true) {
      await r.stop();
      blocked(`deep-drive ${bin} did not start: ${JSON.stringify(ready).slice(0, 300)} ${r.#err.slice(-600)}`);
    }
    await r.must(`launching on the fixture record in ${theme}`, { call: 'launch', launch: { from: 'fixture', fixture: RECORD, theme } });
    return r;
  }

  #next() {
    if (this.#exited) return Promise.resolve({ exited: true });
    const line = new Promise((resolve) => this.#waiting.push(resolve));
    return boundedWait(line, 300_000, { timedOut: 300_000 });
  }

  async must(what, args) {
    const reply = this.#next();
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

  async advanceClock(ms) {
    await this.must(`advancing the replica's clock ${ms} ms`, { call: 'wait_for', wait_for: { t: this.#t + Math.round((ms * FLICKS) / 1000) }, timeout: ms + 5_000 });
  }

  async see() {
    return (await this.must('see', { call: 'see' })).snapshot ?? {};
  }

  async openTerminalTab() {
    const address = `session/${SESSION}`;
    const opened = await this.must(`opening ${address}`, { call: 'open', open: { address } });
    assert.equal(opened.address, address, `opening ${address} shows it: ${JSON.stringify(opened).slice(0, 300)}`);
    const button = await this.must("probing the session page's Terminal button", { call: 'probe', locator: { role: 'button', name: 'Terminal' } });
    await this.must("your click on the session page's Terminal button", { call: 'act', act: { kind: 'click', point: button.point, source: 'hid' } });
    for (let frame = 0; frame < 40; frame++) {
      const snapshot = await this.see();
      const grid = (snapshot.items ?? []).find((i) => i?.value?.kind === 'cells@1');
      const hello = (snapshot.runs ?? []).find((run) => String(run.text).trimEnd() === 'hello');
      if (grid?.value?.text?.[0]?.trimEnd() === 'hello' && hello) return { grid: grid.value, hello };
      await this.advanceClock(50);
    }
    assert.fail("the Terminal tab never drew its row \"hello\" within 2 s of the replica's clock");
  }

  async screenshot() {
    return this.must('a screenshot of the window', { call: 'screenshot', screenshot: { target: 'window' } });
  }

  async stop() {
    if (this.#exited) return;
    const exited = once(this.#child, 'exit');
    try {
      this.#child.stdin.end();
    } catch {}
    const ended = await boundedWait(exited.then(() => true), 5_000, false);
    if (!ended && this.#child.pid) {
      try {
        process.kill(this.#child.pid, 'SIGKILL');
      } catch {}
    }
  }
}

export async function withReplica(theme, body, bin = driveBinary()) {
  const r = await Replica.launch(theme, bin);
  try {
    return await body(r);
  } finally {
    await r.stop();
  }
}

export async function drawnTerminal(theme, feed, bin) {
  return withReplica(theme, async (r) => {
    await r.write(feed);
    const { grid, hello } = await r.openTerminalTab();
    const shot = await r.screenshot();
    return { grid, hello, shot, image: decodePng(readFileSync(shot.path)) };
  }, bin);
}

export function decodePng(bytes) {
  assert.equal(bytes.subarray(1, 4).toString('latin1'), 'PNG', 'the screenshot is a PNG');
  let at = 8;
  let w = 0;
  let h = 0;
  let channels = 0;
  const data = [];
  while (at < bytes.length) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.subarray(at + 4, at + 8).toString('latin1');
    const body = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      w = body.readUInt32BE(0);
      h = body.readUInt32BE(4);
      const [depth, color, , , interlace] = body.subarray(8, 13);
      if (depth !== 8 || interlace !== 0 || ![2, 6].includes(color)) blocked(`the screenshot is an 8-bit, non-interlaced RGB or RGBA PNG, not depth ${depth} color ${color} interlace ${interlace}`);
      channels = color === 6 ? 4 : 3;
    } else if (type === 'IDAT') data.push(body);
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = w * channels;
  const out = Buffer.alloc(w * h * 4);
  const prev = Buffer.alloc(stride);
  const line = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i];
      const a = i >= channels ? line[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      line[i] = (x + [0, a, b, (a + b) >> 1, paeth][filter]) & 0xff;
    }
    for (let x = 0; x < w; x++) {
      for (let k = 0; k < 3; k++) out[(y * w + x) * 4 + k] = line[x * channels + k];
      out[(y * w + x) * 4 + 3] = channels === 4 ? line[x * channels + 3] : 255;
    }
    line.copy(prev);
  }
  return { w, h, px: out };
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16));

export function colorsOfCell(grid, x, y) {
  const run = (grid.runs?.[y] ?? []).find((r) => Array.isArray(r) && x >= r[0] && x < r[1]);
  assert.ok(run, `the Terminal tab's cells@1 item has a run covering cell (${x}, ${y}): ${JSON.stringify(grid.runs?.[y] ?? null).slice(0, 300)}`);
  return { ink: rgb(run[2]), ground: rgb(run[3]) };
}

function coverageOf(image, ink, ground) {
  const span = ink.reduce((s, v, k) => s + Math.abs(v - ground[k]), 0);
  return (x, y) => {
    const at = (y * image.w + x) * 4;
    const d = ground.reduce((s, g, k) => s + Math.abs(image.px[at + k] - g), 0);
    return Math.min(1, d / span);
  };
}

export function inkRowsBelow(image, hello, { ink, ground }) {
  const [hx, hy, , hh] = hello.bounds;
  const x0 = Math.max(0, hx - hh);
  const x1 = Math.min(image.w, hx + 30 * hh);
  const y1 = Math.min(image.h, hy + 12 * hh);
  const cover = coverageOf(image, ink, ground);
  const rows = [];
  let open = null;
  for (let y = hy + hh + 2; y < y1; y++) {
    let inked = false;
    for (let x = x0; x < x1 && !inked; x++) inked = cover(x, y) > 0.2;
    if (inked && !open) open = { y0: y };
    if (!inked && open) {
      rows.push({ ...open, y1: y });
      open = null;
    }
  }
  if (open) rows.push({ ...open, y1 });
  return rows.map((row) => {
    const column = (x) => {
      let sum = 0;
      let max = 0;
      for (let y = row.y0 - 1; y <= row.y1; y++) {
        const c = cover(x, y);
        sum += c;
        max = Math.max(max, c);
      }
      return { sum, max };
    };
    const glyphs = [];
    let start = null;
    for (let x = x0; x <= x1; x++) {
      const inked = x < x1 && column(x).max > 0.2;
      if (inked && start === null) start = x;
      if (!inked && start !== null) {
        glyphs.push(inkBetween(column, start - 1, x + 1));
        start = null;
      }
    }
    return { ...row, column, glyphs };
  });
}

export function inkBetween(column, from, to) {
  let ink = 0;
  let moment = 0;
  for (let x = Math.floor(from); x < Math.ceil(to); x++) {
    const { sum } = column(x);
    ink += sum;
    moment += sum * (x + 0.5);
  }
  return { from, to, ink, centroid: ink ? moment / ink : NaN };
}

export function readFont(file) {
  const bytes = readFileSync(file);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tables = {};
  for (let i = 0; i < v.getUint16(4); i++) {
    const at = 12 + 16 * i;
    tables[bytes.subarray(at, at + 4).toString('latin1')] = v.getUint32(at + 8);
  }
  const head = tables.head;
  const unitsPerEm = v.getUint16(head + 18);
  const longLoca = v.getInt16(head + 50) === 1;
  const metrics = v.getUint16(tables.hhea + 34);
  const glyphOf = (codepoint) => {
    const cmap = tables.cmap;
    for (let i = 0; i < v.getUint16(cmap + 2); i++) {
      const [platform, encoding] = [v.getUint16(cmap + 4 + 8 * i), v.getUint16(cmap + 6 + 8 * i)];
      const sub = cmap + v.getUint32(cmap + 8 + 8 * i);
      if (!(platform === 3 && encoding === 1) && platform !== 0) continue;
      if (v.getUint16(sub) === 4) {
        const segs = v.getUint16(sub + 6) / 2;
        const ends = sub + 14;
        const starts = ends + 2 * segs + 2;
        const deltas = starts + 2 * segs;
        const offsets = deltas + 2 * segs;
        for (let s = 0; s < segs; s++) {
          if (codepoint > v.getUint16(ends + 2 * s) || codepoint < v.getUint16(starts + 2 * s)) continue;
          const offset = v.getUint16(offsets + 2 * s);
          if (offset === 0) return (codepoint + v.getInt16(deltas + 2 * s)) & 0xffff;
          const g = v.getUint16(offsets + 2 * s + offset + 2 * (codepoint - v.getUint16(starts + 2 * s)));
          return g === 0 ? 0 : (g + v.getInt16(deltas + 2 * s)) & 0xffff;
        }
      }
      if (v.getUint16(sub) === 12) {
        for (let g = 0; g < v.getUint32(sub + 12); g++) {
          const at = sub + 16 + 12 * g;
          if (codepoint >= v.getUint32(at) && codepoint <= v.getUint32(at + 4)) return v.getUint32(at + 8) + codepoint - v.getUint32(at);
        }
      }
    }
    return 0;
  };
  const advanceOf = (glyph) => v.getUint16(tables.hmtx + 4 * Math.min(glyph, metrics - 1));
  const outlineArea = (glyph) => {
    const loca = tables.loca;
    const from = longLoca ? v.getUint32(loca + 4 * glyph) : 2 * v.getUint16(loca + 2 * glyph);
    const to = longLoca ? v.getUint32(loca + 4 * glyph + 4) : 2 * v.getUint16(loca + 2 * glyph + 2);
    if (to === from) return 0;
    const g = tables.glyf + from;
    const contours = v.getInt16(g);
    if (contours < 0) blocked(`${file}'s glyph ${glyph} is a composite glyph, which this suite does not measure`);
    const ends = Array.from({ length: contours }, (_, i) => v.getUint16(g + 10 + 2 * i));
    const count = contours ? ends[contours - 1] + 1 : 0;
    let at = g + 10 + 2 * contours;
    at += 2 + v.getUint16(at);
    const flags = [];
    while (flags.length < count) {
      const f = v.getUint8(at++);
      flags.push(f);
      if (f & 8) for (let r = v.getUint8(at++); r > 0; r--) flags.push(f);
    }
    const coords = (short, same) => {
      let value = 0;
      return flags.map((f) => {
        if (f & short) value += (f & same ? 1 : -1) * v.getUint8(at++);
        else if (!(f & same)) {
          value += v.getInt16(at);
          at += 2;
        }
        return value;
      });
    };
    const xs = coords(2, 16);
    const ys = coords(4, 32);
    let area = 0;
    let first = 0;
    for (const last of ends) {
      const points = [];
      for (let i = first; i <= last; i++) points.push({ x: xs[i], y: ys[i], on: (flags[i] & 1) === 1 });
      first = last + 1;
      const start = points.findIndex((p) => p.on);
      const ring = start < 0 ? [{ x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2, on: true }, ...points] : [...points.slice(start), ...points.slice(0, start)];
      const path = [ring[0]];
      for (let i = 1; i <= ring.length; i++) {
        const p = ring[i % ring.length];
        const q = path[path.length - 1];
        if (!p.on && !q.on) path.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, on: true });
        path.push(p);
      }
      let pen = path[0];
      for (let i = 1; i < path.length; i++) {
        const p = path[i];
        if (p.on) {
          area += pen.x * p.y - p.x * pen.y;
          pen = p;
          continue;
        }
        const end = path[i + 1];
        const onCurve = (t, k) => (1 - t) ** 2 * pen[k] + 2 * (1 - t) * t * p[k] + t * t * end[k];
        let before = pen;
        for (let s = 1; s <= 16; s++) {
          const next = { x: onCurve(s / 16, 'x'), y: onCurve(s / 16, 'y') };
          area += before.x * next.y - next.x * before.y;
          before = next;
        }
        pen = end;
        i++;
      }
    }
    return Math.abs(area / 2) / unitsPerEm ** 2;
  };
  return { unitsPerEm, glyphOf, advanceOf, outlineArea };
}

export function monoFaceInkRatios(char) {
  const areas = Object.entries(MONO_FACES)
    .filter(([, file]) => existsSync(join(FONTS, file)))
    .map(([name, file]) => {
      const font = readFont(join(FONTS, file));
      return [name, font.outlineArea(font.glyphOf(char.codePointAt(0)))];
    });
  const regular = Object.fromEntries(areas).Regular;
  assert.ok(regular > 0, `JetBrains Mono Regular draws "${char}" with ink`);
  return areas.map(([name, area]) => ({ name, ratio: area / regular }));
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
