import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = realpathSync(resolve(HERE, '..', '..', '..'));
const TARGET = process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
const REFERENCE_COSTS = join(REPO, 'crates', 'deep-canvas', 'costs.json');

export const TEST_MS = 2 * 3_600_000;
export const TAG = '#5876.272b8824';
export const SIZE = [1600, 900];
export const CLASS = 'figure';
export const CLASS_GPU_MS = 2;
export const DEPTH = 8;
export const SAVES_BAND = 0.25;
export const PARTICLES = 'effects.particles';

const DOC = '01JB5876R60000000000000001';
const SESSION = { id: 'sess-5876', thread: 'thread-5876', name: 'Test agent: the frame cost of a planted pass', process: { pid: 4100, start: 1000 } };
const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1000 }];

const withoutGit = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));

export function releaseShow() {
  const r = spawnSync('sh', [join(REPO, 'scripts', 'lease'), 'cargo', 'build', '--locked', '--release', '--bin', 'deep-show'], { cwd: REPO, env: withoutGit(), encoding: 'utf8', maxBuffer: 2 ** 30 });
  const said = `${r.stdout ?? ''}\n${r.stderr ?? ''}`;
  if (/^(?:INCONCLUSIVE no grant|BLOCKED throttle)\b/m.test(said)) assert.fail(`INCONCLUSIVE: the throttle gave the release build of deep-show no grant, so nothing was read; this is not a pass: ${said.slice(-1500)}`);
  assert.equal(r.status, 0, `cargo build --release --bin deep-show exits 0: ${said.slice(-4000)}`);
  return join(TARGET, 'release', 'deep-show');
}

export function workFolder() {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'deep-5876-redraft6-'));
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) };
}

export function costsPricingTheParticlesPassAtAlmostNothing(dir) {
  const file = JSON.parse(readFileSync(REFERENCE_COSTS, 'utf8'));
  file.terms[PARTICLES] = { ...file.terms[PARTICLES], ns_per_pass: 1, us_per_mb: 0.0001, us_per_mb_above: 0.0001, ns_per_covered_px: 0.000001 };
  const path = join(dir, 'costs-particles-at-almost-nothing.json');
  writeFileSync(path, JSON.stringify(file));
  return path;
}

export function figureDocument({ planted, box }) {
  const items = {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [0, 0, 0], orbit: { azimuth: 0, elevation: 0, distance: 20 }, view_width: 8 } },
  };
  if (box) items.speck = { id: 'speck', kind: 'mark.box@1', name: 'Speck', order: 'a1', params: { size: [0.01, 0.01, 0.01], paint: { fill: { role: 'accent' } } }, at: { pos: [0, -3, 0] } };
  if (planted) {
    items.puffs = { id: 'puffs', kind: 'particles@1', name: 'Eight full-frame puffs', order: 'b0', at: { pos: [0, 0, 0] },
      params: { count: DEPTH, emit: { shape: 'point', bursts: [{ t: 0, count: DEPTH }] }, life: [100, 100], motion: { ballistic: { velocity: [0, 0, 0], gravity: [0, 0, 0], drag: 0 } },
        size: 2400, opacity: 0.1, color: [{ at: 0, role: 'accent' }], draw: 'puff', resolution: 'full', seed: 5876 } };
  }
  return {
    format: 1, id: DOC, profile: 'scene', title: planted ? 'A figure with eight full-frame puffs' : 'A figure without the puffs',
    description: 'A figure whose only costly pass, when planted, shades every pixel eight times.', size: SIZE, camera: 'cam',
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: CLASS }, transport: { span: '10s' }, items,
    channels: { turn: { target: 'items/cam/params/orbit/azimuth', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '10s', value: 1, interp: 'linear' } } } },
  };
}

export function frameCostRead(show, dir, document, costs, what) {
  const evidence = join(dir, 'evidence');
  mkdirSync(evidence, { recursive: true });
  const scenario = {
    evidence, sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: { ...SESSION.process } } }, processes: PROCESSES,
    panels: { main: { rect: [0, 0, ...SIZE] } }, docs: { [DOC]: { panel: 'main' } },
    calls: [
      { call: 'deep_show', session: SESSION.id, doc: DOC, document, include: ['issues'] },
      { call: 'deep_query', session: SESSION.id, doc: DOC, what: 'frame_cost', of: { t: '0s' } },
    ],
  };
  const args = ['run', ...(costs ? ['--costs', costs] : [])];
  const r = spawnSync(show, args, { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 2 ** 30, timeout: 1_800_000, killSignal: 'SIGKILL' });
  assert.equal(r.error?.message ?? '', '', `${what}: deep-show run ran`);
  assert.equal(r.status, 0, `${what}: deep-show run exits 0; stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-1500)}`);
  const answer = JSON.parse(r.stdout.trim().split('\n').at(-1));
  assert.equal(answer.ok, true, `${what}: deep-show run takes the scenario: ${JSON.stringify(answer).slice(0, 2000)}`);
  const [shown, read] = answer.replies;
  assert.equal(shown?.outcome, 'presented', `${what}: the document is presented; the show answered outcome ${JSON.stringify(shown?.outcome)} with issues ${JSON.stringify(shown?.issues ?? shown).slice(0, 3000)}`);
  assert.ok(!JSON.stringify(read).includes('INCONCLUSIVE'), `${what}: the frame_cost read is INCONCLUSIVE, so nothing was judged; this is not a pass: ${JSON.stringify(read).slice(0, 2000)}`);
  assert.ok(Array.isArray(read?.rows) && read.rows.length > 0, `${what}: the frame_cost read answers rows: ${JSON.stringify(read).slice(0, 2000)}`);
  return read;
}

export function frameGpuMs(read, percentile) {
  const ms = read?.frame?.gpu_ms?.[percentile] ?? read?.frame?.[percentile]?.gpu_ms;
  assert.ok(Number.isFinite(ms), `the read's frame names its GPU time at ${percentile}: ${JSON.stringify(read?.frame)}`);
  return ms;
}

export function thePassOnlyTheRunWithThePlantHas(withPlant, withoutPlant) {
  const passes = (read) => read.rows.filter((row) => row.kind === 'pass').map((row) => row.id);
  const without = new Set(passes(withoutPlant));
  const added = passes(withPlant).filter((id) => !without.has(id));
  assert.equal(added.length, 1, `exactly one pass row is in the read with the plant and gone from the read without it: with ${JSON.stringify(passes(withPlant))}, without ${JSON.stringify(passes(withoutPlant))}`);
  return added[0];
}

export function overItsClassOnlyWithThePlant(withPlant, withoutPlant) {
  const times = { with_p50: frameGpuMs(withPlant, 'p50'), with_p95: frameGpuMs(withPlant, 'p95'), without_p50: frameGpuMs(withoutPlant, 'p50'), without_p95: frameGpuMs(withoutPlant, 'p95'), limit: CLASS_GPU_MS };
  console.log(`frames' GPU ms: ${JSON.stringify(times)}`);
  assert.ok(times.with_p95 > CLASS_GPU_MS && times.without_p95 <= CLASS_GPU_MS, `the fixture: the frame is over its ${CLASS} class's ${CLASS_GPU_MS} ms GPU limit at p95 with the plant and within it without; with the plant ${times.with_p95} ms (p50 ${times.with_p50}), without ${times.without_p95} ms (p50 ${times.without_p50}), limit ${CLASS_GPU_MS} ms`);
  return times.with_p50 - times.without_p50;
}

export function firstRowFailures(read, plant) {
  const first = read.rows[0];
  return first?.kind === 'pass' && first?.id === plant ? [] : [`the read's first row is ${first?.kind} ${first?.id} (gpu_ms ${first?.gpu_ms}, saves_ms ${first?.saves_ms}), not the planted pass ${plant}`];
}

export function savesFailures(read, plant, drop) {
  const row = read.rows.find((r) => r.kind === 'pass' && r.id === plant);
  const saves = row?.saves_ms;
  return Number.isFinite(saves) && Math.abs(saves - drop) <= SAVES_BAND * drop ? [] : [`the planted pass ${plant} saves_ms ${saves} is not within ${SAVES_BAND * 100}% of the measured drop of ${drop} ms`];
}

export const rankedByEstimateAlone = (read) => ({ ...read, rows: [...read.rows].sort((a, b) => b.saves_ms - a.saves_ms) });
