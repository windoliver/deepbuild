import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { after, before } from 'node:test';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const BASE = '2d3d772a44cf012a991da77688c85c7200333dc5';
export const TAG = { 1: '#4815.3c4175fc', 2: '#4815.afcd531c', 3: '#4815.aee96601', 4: '#4815.5d8751dc' };
export const FULL_HD = [1920, 1080];
export const MOVING_FIXTURE = join(REPO, 'crates', 'deep-gpu-layer', 'fixtures', 'parity', 'relation', 'translation.json');
export const KIT_TOLERANCE = { within: 1, on: 99.9, ceiling: 16, window: { size: 16, off: 64 } };
export const MIB = 2 ** 20;
const BUILD = ['cargo', 'build', '--locked', '--bin', 'deep-gpu'];
const BASE_HOME = join(REPO, 'target', 'acceptance-4815-base');

export function inconclusive(reason) {
  assert.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

export function requireMetal() {
  if (process.platform !== 'darwin') inconclusive(`the velocity target is drawn and sized on macOS's Metal device; this is ${process.platform}`);
}

function gitEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
  return env;
}

function buildEnv(targetDir) {
  const path = `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? ''}`;
  return { ...process.env, PATH: path, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', CARGO_TARGET_DIR: targetDir };
}

function cargoBuild(cwd, targetDir) {
  const built = spawnSync('sh', [join(REPO, 'scripts', 'lease'), ...BUILD], { cwd, encoding: 'utf8', env: buildEnv(targetDir), maxBuffer: 256 * 1024 * 1024 });
  if (built.error) return `the build could not start: ${built.error.message}`;
  if (built.status !== 0) return `sh scripts/lease ${BUILD.join(' ')} in ${cwd} failed:\n${`${built.stdout ?? ''}\n${built.stderr ?? ''}`.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-4000)}`;
  return '';
}

function exportBase() {
  const src = join(BASE_HOME, 'src');
  const stamp = join(BASE_HOME, `exported-${BASE}`);
  if (existsSync(stamp)) return { src, error: '' };
  rmSync(src, { recursive: true, force: true });
  mkdirSync(src, { recursive: true });
  const archived = spawnSync('sh', ['-c', 'git archive --format=tar "$1" -- . ":(exclude)tests" | tar -x -C "$2"', 'sh', BASE, src], { cwd: REPO, encoding: 'utf8', env: gitEnv(), maxBuffer: 64 * 1024 * 1024 });
  if (archived.status !== 0) return { src, error: `git archive ${BASE} failed: ${archived.stderr}` };
  writeFileSync(stamp, `${BASE}\n`);
  return { src, error: '' };
}

export function useBuilds({ base = false } = {}) {
  const state = { dir: '', change: '', base: '' };
  before(() => {
    state.dir = mkdtempSync(join(tmpdir(), 'deep-4815-bin-'));
    const changeTarget = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
    state.change = cargoBuild(REPO, changeTarget);
    if (!state.change) copyFileSync(join(changeTarget, 'debug', 'deep-gpu'), join(state.dir, 'deep-gpu'));
    if (!base) return;
    const exported = exportBase();
    state.base = exported.error || cargoBuild(exported.src, join(BASE_HOME, 'target'));
    if (!state.base) copyFileSync(join(BASE_HOME, 'target', 'debug', 'deep-gpu'), join(state.dir, 'deep-gpu-base'));
  }, { timeout: 7_200_000 });
  after(() => { if (state.dir) rmSync(state.dir, { recursive: true, force: true }); });
  return {
    change() { assert.equal(state.change, '', 'deep-gpu builds from this tree'); return join(state.dir, 'deep-gpu'); },
    base() { assert.equal(state.base, '', `deep-gpu builds from base ${BASE.slice(0, 9)}`); return join(state.dir, 'deep-gpu-base'); },
  };
}

export function useOut() {
  const state = { dir: '' };
  before(() => { state.dir = mkdtempSync(join(tmpdir(), 'deep-4815-')); });
  after(() => { if (state.dir) rmSync(state.dir, { recursive: true, force: true }); });
  return () => state.dir;
}

export function writeJson(dir, name, value) {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export function runView3d(bin, out, call, planted) {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const shown = `${bin.endsWith('-base') ? 'base ' : ''}deep-gpu ${args.join(' ')}`;
  const s = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (s.error) assert.fail(`${shown}: ${s.error.message}`);
  assert.equal(s.status, 0, `${shown} exits 0; stdout: ${(s.stdout ?? '').slice(0, 1500)}; stderr: ${(s.stderr ?? '').slice(-2000)}`);
  const lines = s.stdout.split('\n').filter((l) => l !== '');
  assert.equal(lines.length, 1, `${shown}: one answer line`);
  const answer = JSON.parse(lines[0]);
  assert.equal(answer.ok, true, `${shown} accepts the scenario: ${lines[0].slice(0, 1500)}`);
  const reply = answer.replies[0];
  if (reply.code === 'unsupported_platform') inconclusive(`${shown} reports unsupported_platform`);
  assert.equal(reply.code, undefined, `${shown}: view3d is answered, not refused: ${JSON.stringify(reply).slice(0, 1500)}`);
  assert.ok(Array.isArray(reply.frames) && reply.frames.length > 0, `${shown}: view3d reports its frames`);
  return reply.frames;
}

export function movingFixture(dir) {
  const fixture = JSON.parse(readFileSync(MOVING_FIXTURE, 'utf8'));
  const side = fixture.sides.base;
  return { doc: writeJson(dir, 'translation', { ...side.doc, size: FULL_HD }), look: side.look, frame: fixture.frame, fps: fixture.fps };
}

const STATUS = { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' };
const GLYPHS = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export const MAX_TRAVEL_PX = 32;
export const TRAVEL_SIZE = [640, 360];
export const TRAVEL_FPS = 24;
export const TRAVEL_FRAME = 12;
const PX_PER_M = 10;
const SHUTTER_S = 0.5 / TRAVEL_FPS;
export const ITEMS = {
  farthest: { travelPx: MAX_TRAVEL_PX, y: 4, color: [0.9, 0.5, 0.1], rows: [118, 162] },
  hundredth: { travelPx: MAX_TRAVEL_PX - 0.01, y: -4, color: [0.1, 0.6, 0.9], rows: [198, 242] },
};

function travelLook() {
  return {
    id: 'look-4815-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #4815 acceptance look.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' },
    roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' },
    themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
    attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
    samples: { live: 1, export: 1, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2',
    motion_blur: { scope: 'declared_moves', method: 'velocity', shutter_angle: 180, phase: 'centred', samples: 8, adaptive: true, exclude: [], velocity: { taps: 16, max: MAX_TRAVEL_PX, tile: 20 } },
  };
}

function travelDoc() {
  const items = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: TRAVEL_SIZE[0] / PX_PER_M, near: 0.1, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
  };
  const channels = {};
  for (const [id, item] of Object.entries(ITEMS)) {
    items[`${id}_mat`] = { kind: 'material@1', params: { base_color: [...item.color, 1], unlit: true, double_sided: true } };
    items[id] = { kind: 'mark.box@1', params: { size: [6, 3, 1] }, at: { pos: [-8, item.y, 0] }, material: `${id}_mat` };
    const half = (item.travelPx / PX_PER_M / SHUTTER_S) * TRAVEL_FRAME / TRAVEL_FPS;
    channels[`slide_${id}`] = { target: `items/${id}/at/pos/0`, type: 'f32', keys: { k0: { t: '0s', value: -8 - half, interp: 'linear' }, k1: { t: '1s', value: -8 + half, interp: 'linear' } } };
  }
  const withIds = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(4, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id: 'travel-4815', profile: 'scene', title: 'travel-4815', description: 'travel-4815: a #4815 acceptance fixture.', size: TRAVEL_SIZE, camera: 'cam', transport: { span: '2s' },
    requires: { modules: { scene3d: '^1' } }, layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, channels, items: withIds,
  };
}

export function travelCall(dir) {
  return { call: 'view3d', doc: writeJson(dir, 'travel', travelDoc()), look: travelLook(), size: TRAVEL_SIZE, fps: TRAVEL_FPS, from: TRAVEL_FRAME, frames: 1, capture: [TRAVEL_FRAME], targets: ['final'] };
}

export function velocityTargetProblems(frame, size) {
  const rows = frame.motion_targets;
  if (!Array.isArray(rows)) return [`the frame reports no motion_targets: ${JSON.stringify(Object.keys(frame))}`];
  const velocity = rows.find((r) => r.target === 'velocity');
  if (!velocity) return [`motion_targets holds no velocity row: ${JSON.stringify(rows)}`];
  if (velocity.device_bytes === null || velocity.device_bytes === undefined) inconclusive(`the device reports no size for the velocity target: ${JSON.stringify(velocity)}`);
  const problems = [];
  if (JSON.stringify(velocity.size) !== JSON.stringify(size)) problems.push(`the velocity target is ${JSON.stringify(velocity.size)}, not the view's ${JSON.stringify(size)}`);
  const pixels = size[0] * size[1];
  const perPixel = Math.floor(velocity.device_bytes / pixels);
  if (velocity.device_bytes > 8 * pixels + MIB) problems.push(`the velocity target is ${velocity.device_bytes.toLocaleString('en-US')} B as the device reports it at ${size[0]} × ${size[1]}, ${perPixel} B a pixel, over 8 B a pixel`);
  return problems;
}

export function velocityBytesPerPixel(frame, size) {
  const velocity = (frame.motion_targets ?? []).find((r) => r.target === 'velocity');
  assert.ok(velocity, `the frame reports the velocity target in motion_targets: ${JSON.stringify(frame.motion_targets)}`);
  if (velocity.device_bytes === null || velocity.device_bytes === undefined) inconclusive('the device reports no size for the velocity target');
  return Math.floor(velocity.device_bytes / (size[0] * size[1]));
}

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function paeth(a, b, c) {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
export function decodePng(file) {
  if (!file.subarray(0, 8).equals(SIGNATURE)) throw Error('not a PNG');
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data = [];
  while (at < file.length) {
    const len = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]; color = body[9]; interlace = body[12]; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}`);
  const channels = color === 6 ? 4 : 3; const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels] : 0; const b = previous[i]; const c = i >= channels ? previous[i - channels] : 0; const x = line[i];
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : filter === 4 ? x + paeth(a, b, c) : NaN;
      if (Number.isNaN(v)) throw Error(`PNG filter ${filter}`);
      line[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels]; rgba[o + 1] = line[x * channels + 1]; rgba[o + 2] = line[x * channels + 2]; rgba[o + 3] = channels === 4 ? line[x * channels + 3] : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}

export function readFinal(out, frame, what) {
  assert.match(frame.final ?? '', /^[0-9a-f]{64}$/, `${what}: the final target is written, named by its SHA-256`);
  return decodePng(readFileSync(join(out, `${frame.final}.png`)));
}

export function judgeBand(expected, actual, rows, t = KIT_TOLERANCE) {
  const w = expected.width;
  const [y0, y1] = rows;
  const h = y1 - y0;
  const n = w * h;
  const offMap = new Uint8Array(n);
  let off = 0;
  let pastCeiling = null;
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      let delta = 0;
      for (let k = 0; k < 4; k++) delta = Math.max(delta, Math.abs(expected.rgba[o + k] - actual.rgba[o + k]));
      if (delta > t.within) { offMap[(y - y0) * w + x] = 1; off++; }
      if (delta > t.ceiling && !pastCeiling) pastCeiling = { x, y, delta };
    }
  }
  const allowed = Math.max(0, Math.floor(((100 - t.on) / 100) * n + 1e-9));
  let window = null;
  if (off > 0) {
    const sat = new Uint32Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) { row += offMap[y * w + x]; sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1] + row; }
    }
    const s = Math.max(1, Math.min(t.window.size, w, h));
    scan: for (let y = 0; y <= h - s; y++) {
      for (let x = 0; x <= w - s; x++) {
        const at = (yy, xx) => sat[yy * (w + 1) + xx];
        const count = at(y + s, x + s) + at(y, x) - at(y, x + s) - at(y + s, x);
        if (count > t.window.off) { window = { x, y: y + y0, size: s, off: count }; break scan; }
      }
    }
  }
  return { pass: off <= allowed && !pastCeiling && !window, off, allowed, pastCeiling, window };
}

export function treeCopy() {
  const state = { dir: '' };
  before(() => {
    state.dir = mkdtempSync(join(tmpdir(), 'deep-4815-tree-'));
    const listed = spawnSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: REPO, encoding: 'utf8', env: gitEnv(), maxBuffer: 256 * 1024 * 1024 });
    assert.equal(listed.status, 0, `git ls-files lists the tree: ${listed.stderr}`);
    for (const file of listed.stdout.split('\0')) {
      if (!file || file.startsWith('tests/') || !existsSync(join(REPO, file))) continue;
      mkdirSync(dirname(join(state.dir, file)), { recursive: true });
      cpSync(join(REPO, file), join(state.dir, file), { dereference: false });
    }
    writeFileSync(join(state.dir, 'no-open-issues.json'), '[]');
  }, { timeout: 600_000 });
  after(() => { if (state.dir) rmSync(state.dir, { recursive: true, force: true }); });
  return () => state.dir;
}

export function designLinksLane(tree) {
  const run = spawnSync(process.execPath, ['scripts/design-links.mjs'], { cwd: tree, encoding: 'utf8', env: { ...process.env, DEEP_OPEN_ISSUES: join(tree, 'no-open-issues.json') }, maxBuffer: 64 * 1024 * 1024, timeout: 600_000 });
  assert.equal(run.error, undefined, `the design links lane runs: ${run.error?.message}`);
  return { status: run.status, lines: `${run.stdout}\n${run.stderr}`.split('\n').filter(Boolean) };
}

export const CANVAS = 'docs/canvas-primitives.md';
const COST = /(\d+)-byte velocity target per pixel/;
const INPUTS = /velocity (\d+) B\b/;

function sectionLine(lines, heading, test) {
  const start = lines.findIndex((l) => l.trim() === heading);
  assert.ok(start >= 0, `${CANVAS} has the heading ${heading}`);
  const end = lines.findIndex((l, i) => i > start && /^#{1,4} /.test(l));
  const at = lines.findIndex((l, i) => i > start && (end < 0 || i < end) && l.startsWith('**Cost:**') && test.test(l));
  assert.ok(at >= 0, `${heading}'s **Cost:** line names the velocity target's size as ${test}`);
  return at;
}

export function velocityLines(text) {
  const lines = text.split('\n');
  const cost = sectionLine(lines, '#### Motion blur: velocity', COST);
  const inputs = sectionLine(lines, '#### Effect and GPU operator: target inputs', INPUTS);
  return {
    lines,
    cost: { number: cost + 1, bytes: Number(lines[cost].match(COST)[1]) },
    inputs: { number: inputs + 1, bytes: Number(lines[inputs].match(INPUTS)[1]) },
  };
}

export function plantLine(text, which, bytes) {
  const found = velocityLines(text);
  const i = found[which].number - 1;
  found.lines[i] = which === 'cost' ? found.lines[i].replace(COST, `${bytes}-byte velocity target per pixel`) : found.lines[i].replace(INPUTS, `velocity ${bytes} B`);
  return found.lines.join('\n');
}
