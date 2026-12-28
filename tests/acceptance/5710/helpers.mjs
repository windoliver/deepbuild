import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import assert from 'node:assert/strict';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TARGET = process.env.CARGO_TARGET_DIR ? resolve(process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
const BUILD_MS = 3_600_000;
export const DOC_ID = '01JB5710D00000000000000001';
export const LAYER = 'main';
export const SIZE = [512, 256];
export const STRIPE = 64;

export const blocked = (why) => { throw Error(`BLOCKED: ${why}`); };
export const inconclusive = (why) => { throw Error(`INCONCLUSIVE: ${why}`); };

function childEnv(extra = {}) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(GIT_|CLAUDE|DEEP_)/.test(key) && !/PLANT/.test(key)) env[key] = value;
  return { ...env, NO_COLOR: '1', ...extra };
}

const made = [];
export function scratch(prefix) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  made.push(dir);
  return dir;
}
export function removeScratch() {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const lease = (args) => spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...args], {
  cwd: REPO, env: childEnv({ CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0' }),
  encoding: 'utf8', maxBuffer: 1 << 28, timeout: BUILD_MS,
});

let app;
export function canvasApp() {
  if (process.platform !== 'darwin') blocked(`deep-app --canvas opens the app's window only in a macOS canvas-fixture build; this machine is ${process.platform}`);
  if (app) return app;
  const args = ['build', '--locked', '--release', '-p', 'deep-app', '--bin', 'deep-app', '--features', 'canvas-fixture'];
  const r = lease(args);
  assert.equal(r.status, 0, `cargo ${args.join(' ')}: ${(r.stderr ?? '').slice(-3000)}`);
  const dir = scratch('deep-5710-bin-');
  app = join(dir, 'deep-app');
  copyFileSync(join(TARGET, 'release', 'deep-app'), app);
  return app;
}

const item = (id, order, kind, params, more = {}) => ({ id, name: id, order, kind, params, ...more });

export function plainScene() {
  return {
    format: 1, profile: 'scene', title: 'A box under a flat sky',
    description: 'A red box under a flat blue sky: a #5710 acceptance fixture.',
    size: SIZE, camera: 'cam', transport: { span: '60s' },
    requires: { modules: { scene3d: '^1', motion: '^1', effects: '^1' } },
    items: {
      cam: item('cam', 'a000', 'camera@1', { projection: 'perspective', position: [0, 0, 24], target: [0, 0, 0], fov: 30, near: 0.5, far: 200 }),
      sky: item('sky', 'a001', 'sky@1', { top: [0.05, 0.1, 0.4, 1], low: [0.05, 0.1, 0.4, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] }),
      red: item('red', 'a002', 'material@1', { base_color: [0.8, 0.05, 0.05, 1], unlit: true, alpha_mode: 'opaque', alpha: 1, double_sided: true }),
      box: item('box', 'a003', 'mark.box@1', { size: [4, 2, 1] }, { at: { pos: [-1.5, -2, 0] }, material: 'red' }),
    },
    channels: {
      slide: {
        target: 'items/box/at/pos/0', type: 'f32',
        keys: { k0: { t: '0s', value: -1.5, interp: 'linear' }, k1: { t: '60s', value: 1.5, interp: 'linear' } },
      },
    },
  };
}

export const COMPUTE_ITEM = 'rows';
export const PASS_ITEM = 'stripes';

const ROWS = {
  origin: 'composed', about: 'Writes each element its own index: a #5710 fixture.', inputs: {},
  steps: { e: { op: 'element@1', args: {} }, w: { op: 'write@1', args: { buf: 'out', i: 'e', v: 'e' } } },
  outputs: { out: { storage: { type: 'u32', count: STRIPE } } }, elements: STRIPE, workgroup: STRIPE, cost: { ns_per_element: 1000 },
};

const STRIPES = {
  origin: 'composed', about: 'Shows the rows operator\'s storage as grey stripes across the frame: a #5710 fixture.',
  inputs: { rows: { type: 'u32', count: STRIPE, from: { storage: { op: COMPUTE_ITEM, output: 'out' } } } },
  steps: {
    px: { op: 'pixel@1', args: {} },
    pxx: { op: 'split@1', args: { x: 'px', pick: 'x' } },
    n: { op: 'const@1', args: { value: STRIPE, type: 'u32' } },
    i: { op: 'rem@1', args: { a: 'pxx', b: 'n' } },
    v: { op: 'read@1', args: { buf: 'rows', i: 'i' } },
    f: { op: 'convert@1', args: { x: 'v', to: 'f32' } },
    g: { op: 'div@1', args: { a: 'f', b: STRIPE } },
    out: { op: 'compose@1', args: { x: 'g', y: 'g', z: 'g', w: 1 } },
  },
  outputs: { color: 'out' }, chain: 'effects', order: 'a0', resolution: 'full', cost: { ns_per_px: 50 }, fallback: 'look',
};

export function sceneWithOperators() {
  const doc = plainScene();
  doc.title = 'A box under a flat sky, striped by its own operators';
  doc.items[COMPUTE_ITEM] = item(COMPUTE_ITEM, 'z000', 'gpu.compute@1', ROWS);
  doc.items[PASS_ITEM] = item(PASS_ITEM, 'z001', 'gpu.pass@1', STRIPES);
  return doc;
}

export function kept(evidence, doc) {
  const bytes = Buffer.from(JSON.stringify(doc));
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

export const presented = (rev, scene) => ({
  doc: DOC_ID, rev, rect: [0, 0, SIZE[0], SIZE[1]],
  layers: [{ layer: LAYER, owner: 'you', band: 'writer', outline: false, items: [], scene }],
});

function runCanvas(bin, home, scenario, timeoutMs) {
  const file = join(home, `scenario-${made.length}-${scenario.run_ms}.json`);
  writeFileSync(file, JSON.stringify(scenario));
  const r = spawnSync(bin, ['--canvas', file], { env: childEnv({ HOME: home }), encoding: 'utf8', maxBuffer: 1 << 28, timeout: timeoutMs, killSignal: 'SIGKILL' });
  const stderr = (r.stderr ?? '').slice(-2000);
  if (r.error?.code === 'ETIMEDOUT') return { kind: 'timeout', stderr };
  if (r.error) blocked(`deep-app --canvas could not run: ${r.error.message}`);
  const line = (r.stdout ?? '').split('\n').reverse().find((l) => l.startsWith('{'));
  if (r.status !== 0 || line === undefined) return { kind: 'exit', status: r.status, signal: r.signal, stderr };
  return { kind: 'report', line };
}

function windowDraws(bin) {
  const home = scratch('deep-5710-probe-');
  mkdirSync(join(home, 'evidence'));
  const ran = runCanvas(bin, home, { evidence: join(home, 'evidence'), window: SIZE, decode_ms: 0, run_ms: 300, revisions: [] }, 90_000);
  if (ran.kind === 'timeout') return `the app's window drew no frame in 90 s with nothing to show (no display, a locked screen or a hidden window): ${ran.stderr.slice(-300)}`;
  if (ran.kind === 'exit') return `the app couldn't open its window with nothing to show (exit ${ran.status}${ran.signal ? `, ${ran.signal}` : ''}): ${ran.stderr.slice(-300)}`;
  const frames = JSON.parse(ran.line).frames;
  return Array.isArray(frames) && frames.length > 0 ? '' : 'the app\'s window reported no frame with nothing to show';
}

export function windowOver(revisions, runMs, captureMs) {
  const bin = canvasApp();
  const unseen = windowDraws(bin);
  if (unseen !== '') inconclusive(unseen);
  const home = scratch('deep-5710-run-');
  const evidence = join(home, 'evidence');
  const out = join(home, 'out');
  mkdirSync(evidence);
  mkdirSync(out);
  const handed = revisions.map(({ atMs, doc }, k) => ({ at_ms: atMs, presented: presented(k + 1, kept(evidence, doc)) }));
  const ran = runCanvas(bin, home, { evidence, window: SIZE, decode_ms: 0, run_ms: runMs, revisions: handed, capture_ms: captureMs, out }, runMs + 180_000);
  if (ran.kind === 'timeout') assert.fail(`deep-app --canvas printed no report within ${Math.round((runMs + 180_000) / 1000)} s of a ${runMs} ms run: ${ran.stderr}`);
  if (ran.kind === 'exit') assert.fail(`deep-app --canvas exited ${ran.status}${ran.signal ? ` (${ran.signal})` : ''} without a report: ${ran.stderr}`);
  const report = JSON.parse(ran.line);
  assert.ok(Array.isArray(report.frames) && report.frames.length > 0, `the app's window reported its frames: ${ran.line.slice(0, 600)}`);
  return report;
}

export const reasonsOf = (frame) => (frame.reasons ?? []).filter((r) => r.layer === LAYER).map((r) => r.reason);
export const slotOf = (frame) => (frame.slots ?? []).find((s) => s.layer === LAYER);
export const capturedAfter = (report, atMs) => report.frames.find((f) => f.at_ms >= atMs && slotOf(f)?.pixels);

export function handedFrame(report, rev) {
  const h = (report.handed ?? []).find((x) => x.rev === rev);
  assert.ok(h, `revision ${rev} was handed to the panel; handed: ${JSON.stringify(report.handed)}`);
  return h.frame;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function readPng(path) {
  assert.ok(existsSync(path), `the app wrote the slot's picture: ${path}`);
  const file = readFileSync(path);
  let at = 8;
  let width = 0; let height = 0; let depth = 0; let color = 0;
  const data = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]; color = body[9]; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  assert.ok(depth === 8 && (color === 2 || color === 6), `${path} is an 8-bit RGB or RGBA PNG`);
  const channels = color === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels] : 0;
      const b = previous[i];
      const c = i >= channels ? previous[i - channels] : 0;
      const x = line[i];
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : x + paeth(a, b, c);
      line[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels]; rgba[o + 1] = line[x * channels + 1]; rgba[o + 2] = line[x * channels + 2];
      rgba[o + 3] = channels === 4 ? line[x * channels + 3] : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}

const luma = (image, x, y) => {
  const o = (y * image.width + x) * 4;
  return 0.2126 * image.rgba[o] + 0.7152 * image.rgba[o + 1] + 0.0722 * image.rgba[o + 2];
};

const PERIODS = [STRIPE, 2 * STRIPE, 4 * STRIPE];

function stripeRunsAt(image, period) {
  const y = Math.floor(image.height / 8);
  const periods = Math.floor(image.width / period);
  const low = Math.round(period / 8);
  const high = period - low;
  const runs = [];
  for (let k = 0; k < periods; k++) runs.push(Math.round(luma(image, k * period + high, y) - luma(image, k * period + low, y)));
  return { period, periods, rising: runs.filter((d) => d > 40).length, runs };
}

export function stripes(image) {
  const read = PERIODS.map((period) => stripeRunsAt(image, period)).filter((s) => s.periods >= 2);
  return { found: read.find((s) => s.rising === s.periods), read };
}

const said = (read) => read.map((s) => `${s.period} px: ${s.runs.join(', ')}`).join('; ');

export function assertStriped(image, what) {
  const s = stripes(image);
  assert.ok(image.width >= 2 * STRIPE, `${what}: the slot is at least ${2 * STRIPE} px wide, it is ${image.width}`);
  assert.ok(s.found, `${what}: along a row the grey rises again every ${STRIPE} px of the frame's render (or ${2 * STRIPE} or ${4 * STRIPE} px at a reduced resolution), the stripe pass reading the compute operator's rows; luma late in each period minus early in it: ${said(s.read)}`);
}

export function assertNotStriped(image, what) {
  const s = stripes(image);
  assert.equal(s.found, undefined, `${what}: the picture without the operators shows no stripes; ${said(s.read)}`);
}

let undeclaredRun;
export function undeclaredTests() {
  if (undeclaredRun) return undeclaredRun;
  const build = lease(['test', '--locked', '-p', 'deep-gpu', '--test', 'acceptance_5710_undeclared', '--no-run', '--message-format=json']);
  assert.equal(build.status, 0, `cargo built deep-gpu's acceptance_5710_undeclared: ${(build.stderr ?? '').slice(-3000)}`);
  const artifact = build.stdout.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l))
    .find((m) => m.reason === 'compiler-artifact' && m.target?.name === 'acceptance_5710_undeclared' && m.executable);
  assert.ok(artifact, 'cargo named the acceptance_5710_undeclared executable');
  const run = spawnSync(artifact.executable, ['--test-threads=1'], { cwd: join(REPO, 'crates', 'deep-gpu'), env: childEnv(), encoding: 'utf8', maxBuffer: 1 << 26, timeout: 600_000 });
  undeclaredRun = `${run.stdout}\n${run.stderr}`;
  return undeclaredRun;
}

export function rustTestPassed(said, name) {
  const lines = said.split('\n').filter((l) => l.startsWith(`test ${name} `));
  return lines.length === 1 && lines[0].trimEnd().endsWith('... ok');
}
