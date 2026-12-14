import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

export const SUITE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(SUITE, '..', '..', '..');
export const FONTS = join(REPO, 'crates', 'deep-text', 'fonts');
export const BOLD_FILE = 'JetBrainsMono-Bold.ttf';
export const MEDIUM_FILE = 'JetBrainsMono-Medium.ttf';
export const REGULAR_FILE = 'JetBrainsMono-Regular.ttf';
export const SESSION = '01DD1498FA0000000000000001';
export const ESC = '\u001b';
export const SIZE = [40, 10];
export const FIXTURE = `hello\r\nB ${ESC}[1mB${ESC}[0m B\r\n${ESC}[1mBBBBBBBBBB${ESC}[0m B\r\nBBBBBBBBBB B\r\nplain text 0123456789 {}[]()<>=+-*/`;
export const BOLD_CELL = [2, 1, 'B'];
export const BOLD_ROW = 2;
export const BOLD_RUN = [0, 10];
export const PLAIN_ROW = 3;
export const AFTER_BOLD_COL = 11;
export const PLAIN_ROWS = [0, 3, 4, 5, 6, 7, 8, 9];
const RECORD = join(REPO, 'tests', 'acceptance', '1498', 'fixtures', 'record.events.jsonl');
const FLICKS = 705_600_000;
const BIN = join(tmpdir(), `dd5371-bin-${userInfo().uid}`);

export const CRITERION = {
  ac1: "A fixture program's `ESC[1mB` draws B in the Bold face in the replica's Terminal tab, in light and in dark; the merge base draws it in Medium and fails, naming the cell.",
  ac2: "Bold glyphs keep the grid's one-cell advance (the face advances 600/1000 em like Regular).",
  ac3: 'Text with no attribute draws byte for byte as on the merge base.',
  ac4: 'Shown to you: pictures of the tab with plain and bold text in light and dark, one taste call.',
};
export const ID = Object.fromEntries(Object.entries(CRITERION).map(([k, text]) => [k, `${k.replace('ac', 'AC')} #5371.${createHash('sha256').update(text.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8)}`]));

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export function inconclusive(reason) {
  assert.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason) {
  assert.fail(`BLOCKED: ${reason}`);
}

function tables(bytes) {
  const count = bytes.readUInt16BE(4);
  const out = {};
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16;
    out[bytes.toString('latin1', at, at + 4)] = { offset: bytes.readUInt32BE(at + 8), length: bytes.readUInt32BE(at + 12) };
  }
  return out;
}

export function faceMetrics(bytes) {
  const t = tables(bytes);
  const unitsPerEm = bytes.readUInt16BE(t.head.offset + 18);
  const weight = bytes.readUInt16BE(t['OS/2'].offset + 4);
  const metrics = bytes.readUInt16BE(t.hhea.offset + 34);
  const advances = new Set();
  for (let i = 0; i < metrics; i++) advances.add(bytes.readUInt16BE(t.hmtx.offset + i * 4));
  advances.delete(0);
  return { unitsPerEm, weight, advances: [...advances].sort((a, b) => a - b) };
}

export function readFace(file) {
  const path = join(FONTS, file);
  if (!existsSync(path)) assert.fail(`crates/deep-text/fonts/${file} is not bundled`);
  return faceMetrics(readFileSync(path));
}

export function decodePng(bytes) {
  assert.equal(bytes.toString('latin1', 1, 4), 'PNG', 'the screenshot is a PNG');
  let at = 8;
  let header = null;
  const data = [];
  while (at < bytes.length) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString('latin1', at + 4, at + 8);
    const body = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') header = { width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], color: body[9], interlace: body[12] };
    if (type === 'IDAT') data.push(body);
    at += 12 + length;
  }
  assert.ok(header && header.depth === 8 && [2, 6].includes(header.color) && header.interlace === 0, `the screenshot is an 8-bit RGB or RGBA PNG without interlace: ${JSON.stringify(header)}`);
  const channels = header.color === 6 ? 4 : 3;
  const stride = header.width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const pixels = Buffer.alloc(stride * header.height);
  for (let y = 0; y < header.height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? pixels[y * stride + x - channels] : 0;
      const b = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const c = x >= channels && y > 0 ? pixels[(y - 1) * stride + x - channels] : 0;
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      const predictor = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      pixels[y * stride + x] = (line[x] + predictor) & 0xff;
    }
  }
  return { width: header.width, height: header.height, channels, pixels };
}

export function cellRect(box, x, y, w = 1) {
  const [cw, ch] = [box[2] / SIZE[0], box[3] / SIZE[1]];
  return [Math.round(box[0] + x * cw), Math.round(box[1] + y * ch), Math.round(w * cw), Math.round(ch)];
}

export function crop(image, [x0, y0, w, h]) {
  const out = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const from = ((y0 + y) * image.width + x0 + x) * image.channels;
      image.pixels.copy(out, (y * w + x) * 3, from, from + 3);
    }
  }
  return out;
}

export function inked(pixels) {
  for (let i = 3; i < pixels.length; i += 3) if (pixels[i] !== pixels[0] || pixels[i + 1] !== pixels[1] || pixels[i + 2] !== pixels[2]) return true;
  return false;
}

export function boldFaceProblems(shots, theme) {
  const [x, y, g] = BOLD_CELL;
  const cell = `cell (${x}, ${y}) "${g}" in ${theme}`;
  const problems = [];
  if (!inked(shots.all)) problems.push(`${cell}: nothing is drawn in it`);
  if (shots.all.equals(shots.withoutBold)) problems.push(`${cell}: drawn the same with ${BOLD_FILE} withheld from the font folder, so not in JetBrains Mono Bold (drawn in JetBrains Mono Medium)`);
  if (!shots.all.equals(shots.withoutMedium)) problems.push(`${cell}: drawn differently with ${MEDIUM_FILE} withheld from the font folder, so in JetBrains Mono Medium, not Bold`);
  return problems;
}

export function oneCellProblems(boldCells, afterBold, afterPlain) {
  const problems = [];
  const first = boldCells[0];
  boldCells.forEach((pixels, k) => {
    if (!pixels.equals(first)) problems.push(`bold cell (${BOLD_RUN[0] + 1 + k}, ${BOLD_ROW}) "B": its glyph sits elsewhere in its cell than the bold "B" at (${BOLD_RUN[0] + 1}, ${BOLD_ROW}), so a bold glyph does not advance one cell`);
  });
  if (!afterBold.equals(afterPlain)) problems.push(`cell (${AFTER_BOLD_COL}, ${BOLD_ROW}) "B" after bold text: drawn elsewhere than the plain "B" at (${AFTER_BOLD_COL}, ${PLAIN_ROW}) after plain text, so bold text moved the grid`);
  return problems;
}

export function rowDifferences(head, base, rows, theme) {
  return rows.filter((y) => !head[y].equals(base[y])).map((y) => `row ${y} in ${theme}: its pixels differ from the merge base's`);
}

const gitEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const git = (args, opts = {}) => execFileSync('git', args, { cwd: REPO, env: gitEnv(), maxBuffer: 1 << 30, ...opts });
const DRIVE_BUILD = ['build', '--locked', '-q', '-p', 'deep-replica', '--bin', 'deep-drive'];

function leasedBuild(cwd, args, target) {
  const env = { ...gitEnv(), CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', ...(target ? { CARGO_TARGET_DIR: target } : {}) };
  const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...args], { cwd, env, encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.status !== 0) blocked(`scripts/lease cargo ${args.join(' ')} in ${cwd === REPO ? 'this checkout' : cwd} did not build: ${`${r.stderr ?? ''}`.split('\n').filter((l) => !/Compiling|Blocking|Checking/.test(l)).join('\n').slice(-2500)}`);
}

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
  const dir = join(tmpdir(), `dd5371-base-${base.slice(0, 12)}`);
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
export function scratch(name) {
  const dir = mkdtempSync(join('/tmp', `dd5371-${name}-`));
  folders.push(dir);
  return dir;
}
export function removeScratch() {
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function driveWithFontsWithheld(withheld) {
  const dir = scratch('fonts');
  const bin = join(dir, 'deep-drive');
  copyFileSync(driveBinary(), bin, constants.COPYFILE_FICLONE);
  mkdirSync(join(dir, 'fonts'));
  for (const file of readdirSync(FONTS)) if (file !== withheld) symlinkSync(join(FONTS, file), join(dir, 'fonts', file));
  return bin;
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

  static async launch(theme, bin) {
    if (process.platform !== 'darwin') inconclusive(`the replica renders on macOS only; this is ${process.platform}`);
    const dir = scratch('replica');
    const out = join(dir, 'out');
    const home = join(dir, 'home');
    mkdirSync(out);
    mkdirSync(home);
    const child = spawn(bin, ['--out', out], { cwd: REPO, env: cleanEnv({ HOME: home, TMPDIR: dir }), stdio: ['pipe', 'pipe', 'pipe'] });
    const r = new Replica(child);
    const ready = await r.#next(300_000);
    if (ready.ready !== true) {
      await r.stop();
      assert.fail(`deep-drive ${bin} did not start: ${JSON.stringify(ready).slice(0, 300)} ${r.#err.slice(-600)}`);
    }
    await r.must(`launching on the fixture record in ${theme}`, { call: 'launch', launch: { from: 'fixture', fixture: RECORD, theme } });
    return r;
  }

  #next(ms) {
    if (this.#exited) return Promise.resolve({ exited: true });
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ timedOut: ms }), ms); // deadline: a replica that gives no reply line in ms is BLOCKED, not waited on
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

  async gridBox() {
    const probed = await this.must("probing the Terminal tab's grid", { call: 'probe', locator: { item: 'terminal' } });
    assert.ok(Array.isArray(probed.box) && probed.box[2] > 0 && probed.box[3] > 0, `the Terminal tab's grid has a box: ${JSON.stringify(probed).slice(0, 300)}`);
    return probed.box;
  }

  async screenshot() {
    return this.must('a screenshot of the window', { call: 'screenshot', screenshot: { target: 'window' } });
  }

  async stop() {
    try {
      this.#child.stdin.end();
    } catch {}
    if (!this.#exited) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 5_000); // deadline: a replica still running 5 s after its input closes is killed below
        this.#child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    if (!this.#exited && this.#child.pid) {
      try {
        process.kill(this.#child.pid, 'SIGKILL');
      } catch {}
    }
  }
}

export async function withReplica(theme, bin, body) {
  const r = await Replica.launch(theme, bin);
  try {
    return await body(r);
  } finally {
    await r.stop();
  }
}

export async function tabAfterFixture(theme, bin) {
  return withReplica(theme, bin, async (r) => {
    await r.write(FIXTURE);
    await r.openTerminalTab();
    const box = await r.gridBox();
    const shot = await r.screenshot();
    return { box, image: decodePng(readFileSync(shot.path)), shot };
  });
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
