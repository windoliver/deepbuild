import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fingerprint, idleMark, idleSince, judgeLimit, references } from '../../../scripts/benchmark.mjs';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const SIZE = [1920, 1080];
export const FPS = 30;
export const FRAMES = 300;
export const SAMPLES = Array.from({ length: 10 }, (_, k) => 15 + 30 * k);
export const PASS = 'scene3d.light_clusters';
export const LAMPS = 2048;
export const LAMP_LM = 800;
export const SWITCH_FPS = 60;
export const SWITCH_FRAMES = 1201;

const PACKAGE = 'deep-gpu-layer';
const EXE = 'deep-gpu';
const CARGO = ['build', '--locked', '--release', '-p', PACKAGE, '--bin', EXE];

export function buildRelease() {
  const built = spawnSync('cargo', CARGO, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (built.error) return { error: `cargo could not run: ${built.error.message}` };
  if (built.status !== 0) return { error: `cargo ${CARGO.join(' ')} exited ${built.status}:\n${(built.stderr ?? '').split('\n').filter((line) => !/^\s*(Compiling|Blocking|Finished|Downloaded|Downloading)/.test(line)).join('\n').slice(-4000)}` };
  const dir = mkdtempSync(join(tmpdir(), 'deep-1634-redraft-bin-'));
  const bin = join(dir, EXE);
  copyFileSync(join(resolve(REPO, process.env.CARGO_TARGET_DIR ?? 'target'), 'release', EXE), bin);
  chmodSync(bin, 0o755);
  return { bin, dir };
}

export function useRelease() {
  let built = { error: 'the release build has not run' };
  before(() => {
    built = buildRelease();
  }, {
    // deadline: a cold release build of deep-gpu can take many minutes; a hung cargo fails the file instead of hanging it
    timeout: 3_000_000,
  });
  after(() => {
    if (built.dir) rmSync(built.dir, { recursive: true, force: true });
  });
  return () => {
    assert.equal(built.error, undefined, `the release deep-gpu builds (cargo ${CARGO.join(' ')}): ${built.error}`);
    return built.bin;
  };
}

export function useOut(t) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1634-redraft-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export function writeJson(dir, name, value) {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export function runGpu(bin, out, calls, backend) {
  const args = ['run', ...(backend ? ['--backend', backend] : [])];
  return spawnSync(bin, args, {
    cwd: REPO,
    input: `${JSON.stringify({ out, calls })}\n`,
    encoding: 'utf8',
    maxBuffer: 1 << 30,
    killSignal: 'SIGKILL',
    // deadline: a drawing process that hangs is stopped, so its test fails at the exit status instead of hanging
    timeout: 1_800_000,
  });
}

export function repliesOf(ran, count, what) {
  assert.equal(ran.error, undefined, `${what}: deep-gpu ran: ${ran.error?.message}`);
  assert.equal(ran.status, 0, `${what}: deep-gpu exited ${ran.status} (${ran.signal ?? 'no signal'}): ${(ran.stderr ?? '').slice(-3000)}`);
  const line = (ran.stdout ?? '').trim().split('\n').at(-1) ?? '';
  let answer = null;
  try {
    answer = JSON.parse(line);
  } catch {
    assert.fail(`${what}: deep-gpu's answer is not one JSON line: ${line.slice(0, 1500)}`);
  }
  assert.equal(answer?.ok, true, `${what}: deep-gpu refused the scenario: ${line.slice(0, 1500)}`);
  assert.ok(Array.isArray(answer.replies) && answer.replies.length === count, `${what}: one reply per call (${count}), got ${JSON.stringify(answer.replies)?.slice(0, 1500)}`);
  return answer.replies;
}

export const unsupported = (replies) => replies.some((reply) => reply?.code === 'unsupported_platform');

export function framesOf(reply, count, what) {
  assert.equal(reply?.code, undefined, `${what}: the view3d call was answered, not refused: ${JSON.stringify(reply)?.slice(0, 1500)}`);
  assert.ok(Array.isArray(reply.frames), `${what}: the reply holds its frames, got ${JSON.stringify(reply)?.slice(0, 600)}`);
  assert.equal(reply.frames.length, count, `${what}: ${count} frames drawn`);
  return reply.frames;
}

export function timedRun(bin, out, call) {
  const start = loadavg()[0];
  const mark = idleMark();
  const ran = runGpu(bin, out, [call]);
  const idle = idleSince(mark);
  const end = loadavg()[0];
  return { ran, load: { start, end }, idle };
}

const sorted = (xs) => [...xs].sort((a, b) => a - b);
export const p95 = (xs) => sorted(xs)[Math.max(0, Math.ceil(0.95 * xs.length) - 1)];
export const median = (xs) => {
  const s = sorted(xs);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const off = (estimate, measured) => Math.abs(median(estimate) - median(measured)) / median(measured);

function column(frames, read, name, what) {
  return frames.map((frame, k) => {
    const value = read(frame);
    assert.ok(typeof value === 'number' && Number.isFinite(value), `${what}: frame ${frame?.frame ?? k} reports ${name} as a number, got ${JSON.stringify(value)}`);
    return value;
  });
}

export function readings(frames, what) {
  const gpu = column(frames, (f) => f?.gpu_ms, 'gpu_ms', what);
  const gpuEstimate = column(frames, (f) => f?.estimate?.gpu_ms, 'estimate.gpu_ms', what);
  const scoring = column(frames, (f) => f?.lights?.scoring_ms, 'lights.scoring_ms', what);
  const scoringEstimate = column(frames, (f) => f?.estimate?.scoring_ms, 'estimate.scoring_ms', what);
  const bytes = column(frames, (f) => f?.lights?.lists_bytes, 'lights.lists_bytes', what);
  const bytesEstimate = column(frames, (f) => f?.estimate?.lists_bytes, 'estimate.lists_bytes', what);
  const ran = frames.filter((f) => f?.passes_ms && Object.hasOwn(f.passes_ms, PASS));
  assert.ok(ran.length > 0, `${what}: some frame reports the cluster pass's GPU time as passes_ms["${PASS}"]`);
  const pass = column(ran, (f) => f.passes_ms[PASS], `passes_ms["${PASS}"]`, what);
  const passDeclared = column(ran, (f) => f?.declared_ms?.[PASS], `declared_ms["${PASS}"]`, what);
  return {
    frameP95: p95(gpu),
    passP95: p95(pass),
    scoringP95: p95(scoring),
    bytesMost: Math.max(...bytes),
    gpuOff: off(gpuEstimate, gpu),
    passOff: off(passDeclared, pass),
    scoringOff: off(scoringEstimate, scoring),
    bytesOff: off(bytesEstimate, bytes),
    passFrames: ran.length,
  };
}

const PROBE_RUNS = [1, 1, 1, 1, 1];

export function referenceVerdict(machine) {
  return judgeLimit({
    limit: 2,
    runs: PROBE_RUNS,
    fingerprint: machine,
    loads: PROBE_RUNS.map(() => ({ start: 0, end: 0 })),
    idle: PROBE_RUNS.map(() => 1000 * Math.max(1, cpus().length)),
  });
}

export const isReferenceModel = (machine) => references.some((r) => r.model === machine?.model && r.chip === machine?.chip && r.memoryBytes === machine?.memoryBytes);

export { fingerprint, judgeLimit };

export const LOOK = {
  id: 'look-1634-redraft', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #1634 redraft night look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', sand: '#e6d3a3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', sand: 'sand' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'filmic', exposure: 2, finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1,
  attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' },
  legend: 'auto',
};

const pad = (n, width) => String(n).padStart(width, '0');
export const lampId = (n) => `post_${pad(n % 64, 2)}_${pad(Math.floor(n / 64), 2)}`;
export const onAtMs = (n) => Math.round((10_000 * (n + 1)) / LAMPS);
export const offAtMs = (n) => 10_000 + Math.round((10_000 * (LAMPS - n)) / LAMPS);
export const litAt = (ms) => Array.from({ length: LAMPS }, (_, n) => n).filter((n) => onAtMs(n) <= ms && ms < offAtMs(n)).length;

export function nightCity({ id, orbit, switching }) {
  const items = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', target: [0, 0, 0], orbit: { azimuth: 0, elevation: 55, distance: 620 }, fov: 60, near: 350 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    ground_mat: { kind: 'material@1', params: { base_color: [0.4, 0.4, 0.4, 1], roughness: 1, specular_level: 0 } },
    block_mat: { kind: 'material@1', params: { base_color: [0.3, 0.32, 0.36, 1], roughness: 0.7 } },
    ground: { kind: 'mark.box@1', params: { size: [820, 0.2, 440] }, at: { pos: [0, -0.1, 0] }, material: 'ground_mat' },
  };
  for (let b = 0; b < 128; b++) {
    const [i, j] = [b % 16, Math.floor(b / 16)];
    const h = 6 + 2 * ((5 * i + 3 * j) % 8);
    items[`block_${pad(b, 3)}`] = { kind: 'mark.box@1', params: { size: [8, h, 8] }, at: { pos: [48 * i - 366, h / 2, 48 * j - 174] }, material: 'block_mat' };
  }
  const channels = {};
  for (let n = 0; n < LAMPS; n++) {
    const [i, j] = [n % 64, Math.floor(n / 64)];
    const params = { power: switching ? 0 : LAMP_LM, color: [1, 0.85, 0.6], shadow: false, fill: true, range: 6 + (6 * ((7 * i + 13 * j) % 8)) / 7 };
    const pos = [12 * i - 378, 4, 12 * j - 186];
    items[lampId(n)] = (i + j) % 2 === 1
      ? { kind: 'light.spot@1', params: { ...params, inner: 30, outer: 50 }, at: { pos, rot: [-90, 0, 0] } }
      : { kind: 'light.point@1', params, at: { pos } };
    if (switching) {
      channels[`power_${lampId(n)}`] = {
        target: `items/${lampId(n)}/params/power`, type: 'f32',
        keys: {
          k0: { t: '0s', value: 0, interp: 'hold' },
          k1: { t: `${onAtMs(n) / 1000}s`, value: LAMP_LM, interp: 'hold' },
          k2: { t: `${offAtMs(n) / 1000}s`, value: 0, interp: 'hold' },
        },
      };
    }
  }
  if (orbit) channels.spin = { target: 'items/cam/params/orbit/azimuth', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '10s', value: 360, interp: 'linear' } } };
  let order = 0;
  for (const [key, item] of Object.entries(items)) Object.assign(item, { id: key, name: key, order: `a${pad(order++, 5)}`, layer: 'main' });
  return {
    format: 1, id, profile: 'scene', title: id, description: 'The #1634 night city: 1,024 fill point and 1,024 fill spot lamps, ranges 6 to 12 m.',
    size: SIZE, camera: 'cam', transport: { span: '21s' }, requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent:redraft', title: 'main', order: 'a0' } }, channels, items,
  };
}

export const countKinds = (doc) => {
  const lamps = Object.values(doc.items).filter((item) => item.params?.fill === true);
  return { point: lamps.filter((l) => l.kind === 'light.point@1').length, spot: lamps.filter((l) => l.kind === 'light.spot@1').length, ranges: lamps.map((l) => l.params.range) };
};
