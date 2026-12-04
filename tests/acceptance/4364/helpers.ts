import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';
import {
  CARGO_ENV, REPO, TARGET, TIMEOUT, arr, box, canonical, cargoError, dynamic, floor, num, obj, show, sphere, world,
  type JsonObject, type JsonValue,
} from '../1918/helpers.ts';
import { DROP_STEPS, DROP_WORLD, dropScene } from '../1921/helpers.ts';

export { TIMEOUT, caught, none, physicsBin, prebuild, show, type JsonObject } from '../1918/helpers.ts';
export { DROP_STEPS, DROP_WORLD, dropScene };

export const CRITERIA = {
  1: '#4364.a9de01e0',
  2: '#4364.0162dcd4',
  3: '#4364.a04e5dc2',
  4: '#4364.e0f1071b',
} as const;

export const BASE = 'bb228c4b5';
const HERE = dirname(fileURLToPath(import.meta.url));
const MIB = 1024 * 1024;

export function inconclusive(why: string): never {
  throw Error(`INCONCLUSIVE: ${why}; this is not a pass`);
}

export const RIG_STEPS = 240;
export function rig(): JsonObject {
  return world({
    seed: 4364,
    contact_materials: {
      ground: { friction: 0.6, restitution: 0 },
      rubber: { friction: 0.5, restitution: 0.5, density: 1000 },
      wood: { friction: 0.5, restitution: 0, density: 500 },
    },
    shapes: { floor: box([30, 0.1, 30]), ball: sphere(0.1), crate: box([0.25, 0.25, 0.25]), bar: box([0.5, 0.05, 0.05]) },
    bodies: {
      floor: floor('ground'),
      ball: dynamic('ball', 'rubber', [0, 1, 0]),
      crate: dynamic('crate', 'wood', [1.5, 0.25, 0], { velocity: { linear: [-2, 0, 0] } }),
      arm: dynamic('bar', 'wood', [-1.5, 0.9, 0], { sleep: false }),
    },
    joints: {
      elbow: { kind: 'hinge', a: 'world', b: 'arm', frame_a: { anchor: [-2, 0.9, 0], axis: [0, 0, 1] }, frame_b: { anchor: [-0.5, 0, 0], axis: [0, 0, 1] } },
    },
    outputs: {
      ke: { expr: '0.5 * m * v * v', unit: 'J', reads: { v: { from: 'ball', read: 'speed' }, m: { from: 'ball', read: 'mass' } } },
      ball_speed: { from: 'ball', read: 'speed' },
      touches: { from: 'crate', read: 'contact_count' },
      swing: { from: 'elbow', read: 'joint_coordinate' },
      load: { from: 'elbow', read: 'joint_force' },
      ball_at: { from: 'ball', read: 'position' },
    },
  });
}

export const rigBake = (steps = RIG_STEPS): JsonObject => ({ call: 'bake', world: rig(), steps, read: ['ball', 'arm', 'crate'], values: true });
export const dropBake = (): JsonObject => ({ call: 'bake', scene: dropScene(), world: DROP_WORLD, steps: DROP_STEPS, read: ['boxes#1000', 'balls#1399'], values: true });

export type Planted = 'occurrences_in_engine_order' | 'occurrences_rebuild_uses' | 'take_reads_twice';

export function ask(bin: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = planted ? ['--planted', planted] : [];
  const what = `deep-physics${planted ? ` --planted ${planted}` : ''}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 4096 * MIB, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  expect(code === 'ETIMEDOUT' ? 'timed out' : '', `${what} finished in time`).toBe('');
  if (run.error) throw Error(`${what}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(run.status, `${what} exits 0; stdout: ${stdout.slice(0, 1000)}; stderr: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one reply per call`).toBe(calls.length);
  return lines.map((l, i) => obj(JSON.parse(l) as JsonValue, `${what}: reply ${i}`));
}

export const digest = (v: JsonValue | undefined): string => createHash('sha256').update(canonical(v)).digest('hex');

export interface Parity { key: string; step_hashes: string[]; occurrences: string; outputs: string; bodies: string; values: string }
export interface Runtime { digest: string }
export interface Recorded { base: string; runtime: Runtime; drop: Parity; rig: Parity }

export function parityOf(reply: JsonObject, what: string): Parity {
  expect(reply['ok'], `${what} is baked: ${show(reply).slice(0, 1500)}`).toBe(true);
  return {
    key: String(reply['key']),
    step_hashes: arr(reply['step_hashes'], `${what}: step_hashes`).map(String),
    occurrences: digest(reply['occurrences']),
    outputs: digest(reply['outputs']),
    bodies: digest(reply['bodies']),
    values: digest(reply['values']),
  };
}

export const recorded = (): Recorded => JSON.parse(readFileSync(join(HERE, 'fixtures', 'base.json'), 'utf8')) as Recorded;

export function runtimeOf(bin: string): Runtime {
  const [r] = ask(bin, [{ call: 'runtime' }]);
  expect(typeof r!['runtime_digest'], `runtime answers a runtime_digest: ${show(r)}`).toBe('string');
  return { digest: String(r!['runtime_digest']) };
}

export function parityFailures(got: Parity, want: Parity, sameRuntime: boolean, what: string): string[] {
  const f: string[] = [];
  const first = want.step_hashes.findIndex((h, k) => got.step_hashes[k] !== h);
  if (got.step_hashes.length !== want.step_hashes.length) f.push(`${what}: ${got.step_hashes.length} step hashes, the merge base's ${want.step_hashes.length}`);
  if (first >= 0) f.push(`${what}: the step hashes first differ after step ${first}: ${got.step_hashes[first]} here, ${want.step_hashes[first]} at the merge base`);
  for (const k of ['occurrences', 'outputs', 'bodies', 'values'] as const) {
    if (got[k] !== want[k]) f.push(`${what}: the ${k} differ from the merge base's (SHA-256 ${got[k]} here, ${want[k]} there)`);
  }
  if (sameRuntime && got.key !== want.key) f.push(`${what}: the bake key ${got.key} isn't the merge base's ${want.key}`);
  return f;
}

export const COUNTING = 'test-count-calls';
const builtBins = new Map<string, { bin: string; error: string }>();
const binDirs: string[] = [];
function copiedOut(key: string, args: string[], from: string): { bin: string; error: string } {
  const known = builtBins.get(key);
  if (known) return known;
  const dir = mkdtempSync(join(tmpdir(), 'deep-4364-bin-'));
  binDirs.push(dir);
  const out = { bin: join(dir, 'deep-physics'), error: cargoError(args) };
  if (out.error === '') copyFileSync(join(TARGET, from, 'deep-physics'), out.bin);
  builtBins.set(key, out);
  return out;
}
export function prebuildCounting(): void {
  beforeAll(() => { copiedOut(COUNTING, ['build', '--locked', '-p', 'deep-physics-rapier', '--bin', 'deep-physics', '--features', COUNTING], 'debug'); }, TIMEOUT);
  afterAll(() => { for (const d of binDirs.splice(0)) rmSync(d, { recursive: true, force: true }); builtBins.clear(); });
}
export function countingBin(): string {
  const b = copiedOut(COUNTING, ['build', '--locked', '-p', 'deep-physics-rapier', '--bin', 'deep-physics', '--features', COUNTING], 'debug');
  expect(b.error, `deep-physics builds with --features ${COUNTING}`).toBe('');
  return b.bin;
}

export interface PerStep { steps: number; read: number; uses: number; usesTotal: number | null }
export function perStepCalls(bin: string, planted?: Planted): PerStep {
  const short = RIG_STEPS / 2;
  const replies = ask(bin, [{ call: 'backend_calls' }, rigBake(short), { call: 'backend_calls' }, rigBake(RIG_STEPS), { call: 'backend_calls' }], planted);
  const counts = [replies[0]!, replies[2]!, replies[4]!].map((r, i) => {
    expect(r['ok'], `backend_calls ${i + 1} answers: ${show(r)}`).toBe(true);
    return obj(r['calls'], `backend_calls ${i + 1}: calls`);
  });
  for (const r of [replies[1]!, replies[3]!]) expect(r['ok'], `the rig is baked: ${show(r).slice(0, 1500)}`).toBe(true);
  const n = (c: JsonObject, k: string): number => (c[k] === undefined ? 0 : num(c[k], `calls.${k}`));
  const extra = (k: string): number => ((n(counts[2]!, k) - n(counts[1]!, k)) - (n(counts[1]!, k) - n(counts[0]!, k))) / (RIG_STEPS - short);
  return { steps: extra('step'), read: extra('read'), uses: extra('uses'), usesTotal: counts[2]!['uses'] === undefined ? null : n(counts[2]!, 'uses') };
}

const gitless = (): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = { ...process.env, ...CARGO_ENV };
  for (const k of Object.keys(env)) if (/^GIT_/.test(k) || /RUSTFLAGS$/.test(k)) delete env[k];
  return env;
};

function releaseBuild(cwd: string, target: string): string {
  const r = spawnSync('cargo', ['build', '--release', '--locked', '-p', 'deep-physics-rapier', '--bin', 'deep-physics'], { cwd, env: { ...gitless(), CARGO_TARGET_DIR: target }, encoding: 'utf8', maxBuffer: 256 * MIB });
  return r.status === 0 ? '' : `cargo build --release in ${cwd === REPO ? 'this checkout' : `the ${BASE} export`} failed: ${(r.error?.message ?? r.stderr ?? '').slice(-3000)}`;
}

export interface Releases { base: string; here: string; error: string }
let releaseDir = '';
let releases: Releases | undefined;
export function prebuildReleases(): () => Releases {
  beforeAll(() => {
    releaseDir = mkdtempSync(join(tmpdir(), 'deep-4364-release-'));
    const src = join(releaseDir, 'base');
    mkdirSync(src);
    const tar = join(releaseDir, 'base.tar');
    const archive = spawnSync('git', ['archive', '--format=tar', '-o', tar, BASE], { cwd: REPO, env: gitless(), encoding: 'utf8' });
    const untar = archive.status === 0 ? spawnSync('tar', ['-xf', tar, '-C', src], { encoding: 'utf8' }) : archive;
    const baseError = untar.status === 0 ? releaseBuild(src, join(releaseDir, 'target')) : `git archive ${BASE} failed: ${untar.stderr}`;
    const hereError = releaseBuild(REPO, TARGET);
    const base = join(releaseDir, 'base-deep-physics');
    const here = join(releaseDir, 'deep-physics');
    if (baseError === '') copyFileSync(join(releaseDir, 'target', 'release', 'deep-physics'), base);
    if (hereError === '') copyFileSync(join(TARGET, 'release', 'deep-physics'), here);
    rmSync(src, { recursive: true, force: true });
    rmSync(join(releaseDir, 'target'), { recursive: true, force: true });
    releases = { base, here, error: [baseError, hereError].filter((e) => e !== '').join('\n') };
  }, TIMEOUT);
  afterAll(() => { if (releaseDir) rmSync(releaseDir, { recursive: true, force: true }); releaseDir = ''; releases = undefined; });
  return () => {
    expect(releases?.error ?? 'not built', 'the merge base and this checkout build release deep-physics').toBe('');
    expect(existsSync(releases!.base) && existsSync(releases!.here), 'both release binaries exist').toBe(true);
    return releases!;
  };
}

export interface Timed { whole: number; solver: number | null; load: number }
export function timeDrop(bin: string, planted?: Planted): Timed {
  const load = loadavg()[0]!;
  const [r] = ask(bin, [{ call: 'time', scene: dropScene(), world: DROP_WORLD, steps: DROP_STEPS }], planted);
  expect(r!['ok'], `time answers: ${show(r).slice(0, 500)}`).toBe(true);
  const ms = arr(r!['ms'], 'time: ms').map((x, i) => num(x, `ms[${i}]`));
  expect(ms.length, 'time: one ms a step').toBe(DROP_STEPS);
  const solverMs = r!['solver_ms'];
  const solver = Array.isArray(solverMs) ? solverMs.map((x, i) => num(x, `solver_ms[${i}]`)) : null;
  if (solver) expect(solver.length, 'time: one solver_ms a step').toBe(DROP_STEPS);
  const sum = (a: number[]): number => a.reduce((s, x) => s + x, 0);
  return { whole: sum(ms), solver: solver ? sum(solver) : null, load };
}

export const RUNS = 5;
export interface Alternated { base: Timed[]; here: Timed[]; twin: Timed[] }
export function alternate(r: Releases, withTwin: boolean): Alternated {
  const out: Alternated = { base: [], here: [], twin: [] };
  const round = (into: Alternated | null): void => {
    const base = timeDrop(r.base);
    const here = timeDrop(r.here);
    const twin = withTwin ? timeDrop(r.here, 'occurrences_rebuild_uses') : null;
    if (into) { into.base.push(base); into.here.push(here); if (twin) into.twin.push(twin); }
  };
  round(null);
  for (let i = 0; i < RUNS; i++) round(out);
  return out;
}

export const median = (a: number[]): number => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]!; };
export const wrapperOf = (t: Timed, what: string): number => {
  expect(t.solver, `${what}: the time reply gives solver_ms, Rapier's own step time inside each step`).not.toBeNull();
  return t.whole - t.solver!;
};
export interface Drop { baseWrapper: number; wrapper: number[]; drop: number; text: string }
export function wrapperDrop(base: Timed[], side: Timed[], what: string): Drop {
  const wrapper = side.map((t, i) => wrapperOf(t, `${what} run ${i + 1}`));
  const solver = median(side.map((t) => t.solver!));
  const baseWrapper = median(base.map((t) => t.whole)) - solver;
  if (baseWrapper <= 0) inconclusive(`the merge base's whole step time (${median(base.map((t) => t.whole)).toFixed(2)} ms) isn't above ${what}'s solver time (${solver.toFixed(2)} ms)`);
  const drop = 1 - median(wrapper) / baseWrapper;
  const loads = [...base, ...side].map((t) => t.load.toFixed(1)).join(', ');
  const text = `${what}: wrapper ${wrapper.map((x) => x.toFixed(2)).join(', ')} ms over ${DROP_STEPS} steps (median ${median(wrapper).toFixed(2)}), merge base ${baseWrapper.toFixed(2)} ms (whole ${base.map((t) => t.whole.toFixed(2)).join(', ')} less the solver's ${solver.toFixed(2)}); drop ${(drop * 100).toFixed(1)}%; 1-min loads ${loads}`;
  return { baseWrapper, wrapper, drop, text };
}
