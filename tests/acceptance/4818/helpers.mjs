import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before } from 'node:test';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const SHIPPED_COSTS = join(REPO, 'crates', 'deep-canvas', 'costs.json');
export const PASS_TERMS_MODULE = join(REPO, 'benchmarks', 'pass-terms.mjs');

export const AC1 = '#4818.b4290028';
export const AC2 = '#4818.7e9b9ba8';
export const AC3 = '#4818.f27d7da6';
export const AC4 = '#4818.18da8079';

export const PASS = 'scene3d.output';
export const HELD_BYTES_PER_PX = 12;
export const RW_BYTES_PER_PX = 16;
export const STEP_MB = 40;
export const PLANTED = { under: 0.84, above: 1.7 };
export const HD = [1920, 1080];
export const FULL_DISPLAY = [3456, 2234];
export const WITHIN = 0.05;
export const SHOWPIECE_GPU_MS = 10;
export const BENCH_PASSES = ['scene3d.geometry', 'scene3d.output', 'effects.grid', 'effects.shadow', 'effects.particles', 'effects.outline', 'effects.glow'];
export const REFERENCE_MODELS = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];

export const trafficMb = ([w, h], rwBytesPerPx = RW_BYTES_PER_PX) => (w * h * rwBytesPerPx) / 1e6;

export function plantedNs(size, rates = PLANTED) {
  const mb = trafficMb(size);
  return mb * (mb < STEP_MB ? rates.under : rates.above) * 1000;
}

export const off = (estimate, planted) => Math.abs(estimate / planted - 1);

export async function loadPassTerms() {
  return import(PASS_TERMS_MODULE);
}

export function requireReferenceMac() {
  let model = null;
  try { model = execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).trim(); } catch {}
  if (process.platform !== 'darwin' || !REFERENCE_MODELS.includes(model)) {
    assert.fail(`INCONCLUSIVE: not a reference Mac (${REFERENCE_MODELS.join(', ')}): ${process.platform}, hw.model ${model}; this is not a pass`);
  }
  return model;
}

export function useDeepShow() {
  const state = { dir: '', error: '' };
  before(() => {
    state.dir = mkdtempSync(join(tmpdir(), 'deep-4818-bin-'));
    const build = ['cargo', 'build', '--locked', '--bin', 'deep-show'];
    const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    const built = spawnSync('sh', ['scripts/lease', ...build], { cwd: REPO, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
    if (built.error) state.error = `the build could not start: ${built.error.message}`;
    else if (built.status !== 0) state.error = `sh scripts/lease ${build.join(' ')} failed:\n${built.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished/.test(l)).join('\n').slice(-4000)}`;
    else copyFileSync(join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-show'), join(state.dir, 'deep-show'));
  }, { timeout: 3_600_000 });
  after(() => { if (state.dir) rmSync(state.dir, { recursive: true, force: true }); });
  return {
    bin() { assert.equal(state.error, '', 'deep-show builds'); return join(state.dir, 'deep-show'); },
    dir() { return state.dir; },
  };
}

export function costsWith(dir, name, passTerms) {
  const shipped = JSON.parse(readFileSync(SHIPPED_COSTS, 'utf8'));
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify({ ...shipped, terms: { ...shipped.terms, [PASS]: { bytes_per_px: HELD_BYTES_PER_PX, ...passTerms } } }));
  return path;
}

const DOC = '01JC4818D0000000000000001';
const SESSION = 'sess-alpha';

function showpiece(size) {
  const items = { cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'perspective', target: [0, 0.5, 0], orbit: { azimuth: 30, elevation: 25, distance: 10 }, fov: 40 } } };
  for (let i = 0; i < 4; i++) {
    items[`box-${i}`] = { id: `box-${i}`, kind: 'mark.box@1', name: `Box ${i}`, order: `b${i}`, params: { size: [1, 1, 1], paint: { fill: { role: 'accent' } } }, at: { pos: [i * 2 - 3, 0.5, 0] } };
  }
  return { format: 1, profile: 'scene', title: 'Full display', description: 'A #4818 showpiece drawn at a size.', size, camera: 'cam',
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, items };
}

export function showAtSize(bin, costs, size) {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-4818-ev-'));
  try {
    const scenario = {
      evidence,
      sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Alpha', process: { pid: 4100, start: 1000 } } },
      processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1000 }],
      panels: { main: { rect: [0, 0, 1200, 800] } },
      docs: { [DOC]: { panel: 'main' } },
      calls: [
        { call: 'deep_show', session: SESSION, doc: DOC, document: showpiece(size), include: ['issues'] },
        { call: 'deep_query', session: SESSION, doc: DOC, what: 'cost', t: '0s', by: 'gpu_ms', cap: 1000 },
      ],
    };
    const r = spawnSync(bin, ['run', '--costs', costs], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
    assert.equal(r.status, 0, `deep-show run --costs exits 0; stderr: ${(r.stderr ?? '').slice(0, 2000)}`);
    const answer = JSON.parse(r.stdout.trim().split('\n')[0]);
    assert.equal(answer.ok, true, `deep-show run --costs reads the costs and runs: ${JSON.stringify(answer).slice(0, 2000)}`);
    const [shown, cost] = answer.replies;
    return { shown, cost };
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export function passGpuMs(cost, pass = PASS) {
  const row = (cost?.rows ?? []).find((r) => r.pass === pass);
  assert.ok(row, `deep_query cost lists the pass ${pass}: ${JSON.stringify(cost).slice(0, 2000)}`);
  return row.gpu_ms;
}

export function overBudget(shown) {
  return (shown?.issues ?? []).find((i) => i.code === 'over_budget');
}
