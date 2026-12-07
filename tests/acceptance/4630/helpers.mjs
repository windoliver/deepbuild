import assert from 'node:assert/strict';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { after, before } from 'node:test';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const NEIGHBOUR_SCRIPT = join(HERE, 'neighbour.mjs');
export const NEIGHBOUR_COMMAND = 'gpu-neighbour';
const BUILD = ['cargo', 'build', '--locked', '--bin', 'deep-gpu', '--features', 'test-meter'];

const DRAFT_LINE = 0.05;
export const OVER_LINE = 0.3;
export const UNDER_LINE = 0.01;
export const ALWAYS_DRAWING_FLOOR = 0.5;
export const RUNS = 5;
export const SHOWPIECE_GPU_MS = 10;
export const STUB_PIXELS = [320, 240];
export const REAL_PIXELS = [2048, 2048];
const WRITER = 'agent:alpha';
const LOOK = JSON.parse(readFileSync(join(HERE, 'fixtures', 'look.json'), 'utf8'));
const REFERENCE_MODELS = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];
export const REFERENCE_FINGERPRINT = {
  model: 'Mac17,10', chip: 'Apple M5 Max', memoryBytes: 64 * 2 ** 30, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: '25B78',
};

function inconclusive(reason) {
  assert.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

export function requireReferenceMac() {
  if (process.platform !== 'darwin') inconclusive(`these runs draw on a reference Mac's Metal GPU; this is ${process.platform}`);
  let model = null;
  try { model = execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).trim(); } catch {}
  if (!REFERENCE_MODELS.includes(model)) inconclusive(`not a reference Mac (${REFERENCE_MODELS.join(', ')}): hw.model is ${model}`);
  return model;
}

export function useBuild() {
  const state = { dir: '', error: '' };
  before(() => {
    state.dir = mkdtempSync(join(tmpdir(), 'deep-4630-bin-'));
    const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    const built = spawnSync('sh', ['scripts/lease', ...BUILD], { cwd: REPO, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
    if (built.error) state.error = `the build could not start: ${built.error.message}`;
    else if (built.status !== 0) state.error = `sh scripts/lease ${BUILD.join(' ')} failed:\n${built.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished/.test(l)).join('\n').slice(-4000)}`;
    else {
      const targetDir = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
      copyFileSync(join(targetDir, 'debug', 'deep-gpu'), join(state.dir, 'deep-gpu'));
      copyFileSync(join(targetDir, 'debug', 'deep-gpu'), join(state.dir, NEIGHBOUR_COMMAND));
    }
  }, { timeout: 3_600_000 });
  after(() => { if (state.dir) rmSync(state.dir, { recursive: true, force: true }); });
  return {
    run() { assert.equal(state.error, '', 'deep-gpu builds with test-meter'); return join(state.dir, 'deep-gpu'); },
    neighbour() { assert.equal(state.error, '', 'deep-gpu builds with test-meter'); return join(state.dir, NEIGHBOUR_COMMAND); },
  };
}

export function useOut() {
  const state = { dir: '' };
  before(() => { state.dir = mkdtempSync(join(tmpdir(), 'deep-4630-')); });
  after(() => { if (state.dir) rmSync(state.dir, { recursive: true, force: true }); });
  return () => state.dir;
}

export function showpiece(dir, pixels) {
  const items = {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'perspective', target: [0, 0, 0], orbit: { azimuth: 30, elevation: 35, distance: 14 }, fov: 40 } },
  };
  for (let i = 0; i < 4; i++) {
    items[`box-${i}`] = {
      id: `box-${i}`, kind: 'mark.box@1', name: `Box ${i}`, order: `b${String(i).padStart(3, '0')}`,
      params: { size: [1, 1, 1], paint: { fill: { role: 'accent' } } }, at: { pos: [i * 2.5 - 3.75, 0.5, 0] },
    };
  }
  const doc = {
    format: 1, profile: 'scene', title: 'A showpiece', description: 'A showpiece: a #4630 acceptance fixture.',
    size: pixels, camera: 'cam', requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' },
    transport: { span: '60s' }, items,
    channels: { slide: { target: 'items/box-0/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: -3.75, interp: 'linear' }, k1: { t: '60s', value: 3.75, interp: 'linear' } } } },
  };
  const path = join(dir, `showpiece-${pixels.join('x')}.json`);
  writeFileSync(path, JSON.stringify(doc));
  return path;
}

export function frameBudgetCall({ doc, pixels, seconds = 5, ...rest }) {
  return { call: 'frame_budget', look: LOOK, writer: WRITER, doc, render: { seconds, pixels }, ...rest };
}

export function runOne(bin, out, call, { planted, noop } = {}) {
  const args = ['run', ...(noop ? ['--backend', 'noop'] : []), ...(planted ? ['--planted', planted] : [])];
  const shown = `deep-gpu ${args.join(' ')}`;
  const s = spawnSync(bin, args, {
    cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL',
  });
  if (s.error) assert.fail(`${shown}: ${s.error.message}`);
  assert.equal(s.status, 0, `${shown} exits 0; stdout: ${(s.stdout ?? '').slice(0, 1500)}; stderr: ${(s.stderr ?? '').slice(-2000)}`);
  const lines = s.stdout.split('\n').filter((l) => l !== '');
  assert.equal(lines.length, 1, `${shown}: one answer line`);
  const answer = JSON.parse(lines[0]);
  assert.equal(answer.ok, true, `${shown} accepts the scenario: ${lines[0].slice(0, 1500)}`);
  const reply = answer.replies[0];
  assert.equal(reply.code, undefined, `${shown}: the frame-budget run is answered, not refused: ${JSON.stringify(reply).slice(0, 1500)}`);
  return reply;
}

function isShare(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

export function gpuLimitOf(reply, what) {
  const gpu = reply?.limits?.gpu;
  assert.ok(gpu && typeof gpu === 'object', `${what}: limits.gpu is an object: ${JSON.stringify(reply).slice(0, 800)}`);
  assert.ok(Array.isArray(gpu.runs) && gpu.runs.length === RUNS, `${what}: the five runs are attached`);
  for (const [i, r] of gpu.runs.entries()) {
    assert.ok('gpu_others' in r, `${what}: run ${i + 1} carries gpu_others: ${JSON.stringify(r).slice(0, 400)}`);
    assert.ok(r.gpu_others === null || isShare(r.gpu_others), `${what}: run ${i + 1}'s gpu_others is a share or null, got ${JSON.stringify(r.gpu_others)}`);
  }
  const others = gpu.others;
  assert.ok(others && typeof others === 'object', `${what}: limits.gpu.others is an object: ${JSON.stringify(gpu).slice(0, 800)}`);
  assert.ok(isShare(others.line) && others.line > UNDER_LINE && others.line < OVER_LINE, `${what}: the line is a share between ${UNDER_LINE} and ${OVER_LINE} (drafted at ${DRAFT_LINE}), got ${JSON.stringify(others.line)}`);
  assert.ok(Array.isArray(others.shared), `${what}: others.shared is a list`);
  assert.ok(Array.isArray(others.unread), `${what}: others.unread is a list`);
  for (const s of others.shared) {
    assert.ok(Number.isInteger(s.run) && s.run >= 1 && s.run <= RUNS, `${what}: a shared entry names its run: ${JSON.stringify(s)}`);
    assert.ok(isShare(s.gpu_others), `${what}: a shared entry carries its share: ${JSON.stringify(s)}`);
    assert.equal(typeof s.command, 'string', `${what}: a shared entry names the command that used the most: ${JSON.stringify(s)}`);
  }
  for (const u of others.unread) {
    assert.ok(Number.isInteger(u.run) && u.run >= 1 && u.run <= RUNS, `${what}: an unread entry names its run: ${JSON.stringify(u)}`);
    assert.ok(typeof u.why === 'string' && u.why.length > 0, `${what}: an unread entry says why: ${JSON.stringify(u)}`);
  }
  return gpu;
}

export function sharesOf(gpu) {
  return gpu.runs.map((r) => r.gpu_others);
}

function p95sOf(gpu) {
  return gpu.runs.map((r) => r.p95_ms);
}

export function stubbedReadings(shares, command = 'WindowServer') {
  return shares.map((s) => (typeof s === 'number' ? { gpu_others: s, command } : { unread: s.unread }));
}

export async function startNeighbour(neighbourBin, duty) {
  const child = spawn(process.execPath, [NEIGHBOUR_SCRIPT, neighbourBin, String(duty), '900'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  const drawing = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 120_000);
    createInterface({ input: child.stdout }).once('line', (line) => { clearTimeout(timer); resolve(line === 'drawing'); });
    child.once('exit', () => { clearTimeout(timer); resolve(false); });
  });
  if (!drawing) {
    child.kill('SIGTERM');
    assert.fail(`the neighbour drawing ${duty} of the time never drew: ${stderr.slice(-1500)}`);
  }
  return child;
}

export async function stopNeighbour(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill('SIGTERM');
  await exited;
}

export function neighbourAsChild(neighbourBin) {
  return [process.execPath, NEIGHBOUR_SCRIPT, neighbourBin, '1', '900'];
}

export function readingLine(way, reply) {
  const gpu = reply.limits.gpu;
  return JSON.stringify({ way, verdict: gpu.verdict, p95_ms: p95sOf(gpu), gpu_others: sharesOf(gpu), shared: gpu.others?.shared, unread: gpu.others?.unread });
}
