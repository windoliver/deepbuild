import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, type TestContext } from 'vitest';

const ID = '#465.5d373d2b';
const NAME = `AC3 ${ID}`;
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
const SIZE: [number, number] = [1920, 1080];
const FRAMES = 300;
const FPS = 30;
const RUNS = 5;
const GUARD_FRAMES = [0, 75, 150, 225];
const LIMITS = { finish: 0.3, flare: 0.3, mirror: 0.25 } as const;
const TARGET_LIMIT_BYTES = 1_000_000;
const INDEXED_TARGET: [number, number] = [320, 180];
const INDEXED_SCALE = 6;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };
interface Load { start: number; end: number }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; margin?: number; reason?: string }
interface Machine { model?: unknown; chip?: unknown; memoryBytes?: unknown; power?: unknown; lowPowerMode?: unknown; thermalState?: unknown; macosBuild?: unknown }
interface IdleMark { at: number; ticks: unknown }
interface Benchmark {
  fingerprint(): Machine;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Judged;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  references: { model: string; chip: string; memoryBytes: number }[];
}
interface BudgetTasks { budgetsText(file: string): string }

const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Benchmark>;
const budgetTasks = (): Promise<BudgetTasks> => import(join(REPO, 'scripts', 'budget-tasks.mjs')) as Promise<BudgetTasks>;

const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const brief = (v: unknown, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? String(v);

function pinLoad(): { planted: number; restore: () => void } {
  const writable = os as unknown as { loadavg: () => number[] };
  const real = writable.loadavg;
  const planted = os.cpus().length + 8.5;
  writable.loadavg = () => [planted, planted, planted];
  syncBuiltinESMExports();
  return { planted, restore: () => { writable.loadavg = real; syncBuiltinESMExports(); } };
}

function fit(machine: Machine, references: Benchmark['references']): string {
  const why: string[] = [];
  if (!references.some((r) => machine.model === r.model && machine.chip === r.chip && machine.memoryBytes === r.memoryBytes))
    why.push(`model ${brief(machine.model)}, chip ${brief(machine.chip)}, memory ${brief(machine.memoryBytes)} is no reference Mac`);
  if (machine.power !== 'ac') why.push(`power is ${brief(machine.power)}`);
  if (machine.lowPowerMode !== false) why.push(`Low Power Mode is ${brief(machine.lowPowerMode)}`);
  if (machine.thermalState !== 'nominal') why.push(`thermal state is ${brief(machine.thermalState)}`);
  if (!machine.macosBuild) why.push('the macOS build is missing');
  return why.join('; ');
}

function buildGpu(dir: string): string {
  const built = spawnSync('cargo', ['build', '--locked', '--release', '--bin', 'deep-gpu'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  expect(built.error?.message ?? '', 'cargo runs').toBe('');
  expect(built.status, `cargo build --locked --release --bin deep-gpu builds: ${(built.stderr ?? '').slice(-4000)}`).toBe(0);
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  const path = join(dir, 'deep-gpu-release');
  copyFileSync(join(target, 'release', 'deep-gpu'), path);
  return path;
}

function runGpu(bin: string, out: string, calls: JsonObject[]): JsonObject[] {
  // deadline: one deep-gpu process draws at most 1,200 frames at 1080p; five minutes bounds it on any Mac that can judge
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 300_000, killSignal: 'SIGKILL' });
  expect(r.error?.message ?? '', 'deep-gpu run finishes within five minutes').toBe('');
  expect(r.status, `deep-gpu run exits 0; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-gpu run answers one line').toBe(1);
  const answer = JSON.parse(lines[0]!) as Json;
  expect(isObject(answer) && answer['ok'], `deep-gpu run accepts the calls: ${brief(answer)}`).toBe(true);
  const replies = (answer as JsonObject)['replies'];
  expect(Array.isArray(replies) && replies.length === calls.length, `deep-gpu run replies once per call: ${brief(answer)}`).toBe(true);
  return (replies as Json[]).map((reply, k) => {
    expect(isObject(reply), `reply ${k + 1} is an object`).toBe(true);
    return reply as JsonObject;
  });
}

function framesOf(reply: JsonObject, count: number, what: string): JsonObject[] {
  expect(reply['code'], `${what}: answered, not refused: ${brief(reply)}`).toBeUndefined();
  const frames = reply['frames'];
  expect(Array.isArray(frames) && frames.length === count && frames.every(isObject), `${what}: ${count} frames: ${brief(reply)}`).toBe(true);
  return frames as JsonObject[];
}

function stage({ flare = false, mirror = false } = {}): JsonObject {
  const floor: JsonObject = { base_color: [0.05, 0.05, 0.06, 1], metallic: 0, roughness: 0.2 };
  if (mirror) floor['mirror'] = { strength: 1, blur: 0, plane: 'floor' };
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', target: [0, 0.8, 0], orbit: { azimuth: 30, elevation: 15, distance: 9 }, fov: 45, near: 0.1, far: 500 } },
    sky: { kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.45, 0.6, 0.85, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.1, 0.1, 0.1] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-45, 30, 0] } },
    'key-light': { kind: 'light.point@1', params: { power: 4.93, radius: 0.05, color: [1, 1, 1], shadow: false }, at: { pos: [0.8, 1.6, -1] } },
    floor_mat: { kind: 'material@1', params: floor },
    box_mat: { kind: 'material@1', params: { base_color: [0.7, 0.45, 0.3, 1], roughness: 0.6 } },
    floor: { kind: 'plate@1', params: { grid: [1, 1], size: [20, 20] }, at: { pos: [0, 0, 0], rot: [0, 0, 0] }, material: 'floor_mat' },
  };
  for (let k = 0; k < 12; k++) {
    items[`box${k}`] = { kind: 'mark.box@1', params: { size: [0.7, 0.7 + 0.15 * (k % 4), 0.7] },
      at: { pos: [3 * Math.cos((k * Math.PI) / 6), 0.35 + 0.075 * (k % 4), 3 * Math.sin((k * Math.PI) / 6)] }, material: 'box_mat' };
  }
  if (flare) items['flare'] = { kind: 'effect@1', params: { kind: 'flare', flare: { from: 'lights', ghosts: 8, halo: 0.05, streak: { count: 6, length: 0.25, anamorphic: false }, starburst: { blades: 6 }, intensity: 1 } } };
  let order = 0;
  for (const [id, item] of Object.entries(items)) Object.assign(item, { id, name: id, order: `a${String(order++).padStart(3, '0')}`, layer: 'main' });
  return { format: 1, id: 'budgets-465', profile: 'scene', title: 'Flares and mirrors budgets', size: [...SIZE], camera: 'cam', seed: 465,
    transport: { span: '10s' }, budget: { class: 'showpiece' }, layers: { main: { writer: 'agent:bench', title: 'main', order: 'a0' } }, items,
    channels: { spin: { target: 'items/cam/params/orbit/azimuth', type: 'f32', keys: { k0: { t: '0s', value: 30, interp: 'linear' }, k1: { t: '10s', value: 150, interp: 'linear' } } } } };
}

const FINISH: Json[] = [
  { print_wear: { flicker: '5%', weave: 1.5, scratches: { count: [1, 3], width: 2, life: 6 }, dust: { density: 0.3, size: 3 }, hair: 0.2, gate: { corner_radius: 40, softness: 8 }, rate: 24 } },
  { tone_curve: { black: 0.04, white: 0.96, contrast: 1.15, toe: 0.2, shoulder: 0.2 } },
  { screen: { kind: 'crt', scanlines: 240, mask: 'aperture', curvature: 0.1 } },
  { grain: { amount: '4%', size: '1px', tone: 'flat', rate: 24 } },
  { vignette: { color: 'ink', shape: 'round', inner: 0.45, outer: 1, amount: 0.7, aspect: 'frame' } },
];

function looks(): { plain: JsonObject; finished: JsonObject; indexed: JsonObject } {
  const look2d = JSON.parse(readFileSync(join(HERE, 'fixtures', 'look.json'), 'utf8')) as JsonObject;
  const palette = look2d['palette'] as JsonObject;
  const roles = look2d['roles'] as JsonObject;
  const plain: JsonObject = { ...look2d, id: 'filmic-budgets-465', basis: 'physical',
    palette: { ...palette, night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', white: '#ffffff' },
    roles: { ...roles, ground: 'night', ink: 'graphite', muted: 'slate' },
    tone_map: 'filmic', exposure: 0, finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' } };
  const finished: JsonObject = { ...plain, id: 'finished-budgets-465', finish: FINISH };
  const indexed: JsonObject = { ...look2d, id: 'indexed-budgets-465',
    basis: { indexed: { size: [...INDEXED_TARGET], scale: INDEXED_SCALE, palette: ['ground'], tables: {}, protected: [], snap: 'integer', light: { max: 255 } } } };
  return { plain, finished, indexed };
}

const median = (xs: readonly number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const fixed = (xs: readonly number[], d = 4): string => `[${xs.map((x) => x.toFixed(d)).join(', ')}]`;

describe(`${NAME} the finishes', the flare's, the mirror's and the indexed look's budgets`, () => {
  it(`${NAME} at 1080p the fused finish costs under 0.3 ms, a flare under 0.3 ms, a mirror under a quarter of the scene's frame time, and an indexed look's target under 1 MB`, async (ctx: TestContext) => {
    const pin = pinLoad();
    const dir = mkdtempSync(join(os.tmpdir(), 'deep-465-budgets-'));
    try {
      const fresh = await import('node:os');
      expect(fresh.loadavg()[0], 'the one-minute load the judge could read is the planted one, above the cores').toBe(pin.planted);
      expect(pin.planted, 'the planted load is above the machine\'s cores').toBeGreaterThan(fresh.cpus().length);

      const { budgetsText } = await budgetTasks();
      const record = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks?: { id?: string; criteria?: string[]; targets?: Record<string, number>; limits?: Record<string, number> }[] };
      const tasks = (record.tasks ?? []).filter((t) => (t.criteria ?? []).includes(ID));
      expect(tasks.map((t) => t.id), `benchmarks/budgets.json has a task naming ${ID}, which the budget window compares with the merge base`).not.toEqual([]);
      const numbers = tasks.flatMap((t) => Object.values({ ...t.targets, ...t.limits })).sort((a, b) => a - b);
      for (const limit of [LIMITS.mirror, LIMITS.finish, LIMITS.flare, TARGET_LIMIT_BYTES])
        expect(numbers, `the task naming ${ID} holds the criterion's ${limit}: ${brief(tasks)}`).toContain(limit);

      if (process.platform !== 'darwin') { ctx.skip(`INCONCLUSIVE the renderer draws on macOS's Metal device; this is ${process.platform}`); return; }
      const bin = buildGpu(dir);
      const look = looks();
      const docs = Object.fromEntries((['plain', 'flare', 'mirror'] as const).map((k) => {
        const path = join(dir, `${k}.json`);
        writeFileSync(path, JSON.stringify(stage({ flare: k === 'flare', mirror: k === 'mirror' })));
        return [k, path];
      })) as Record<'plain' | 'flare' | 'mirror', string>;
      const sides = { plain: [docs.plain, look.plain], finish: [docs.plain, look.finished], flare: [docs.flare, look.plain], mirror: [docs.mirror, look.plain] } as const;
      type Side = keyof typeof sides;
      const names = Object.keys(sides) as Side[];

      const wall: JsonObject = { format: 1, id: 'indexed-budgets-465', profile: 'figure', title: 'Indexed', size: [...SIZE], seed: 465, transport: { span: '1s' },
        budget: { class: 'showpiece' }, layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } }, items: {} };
      const guards: JsonObject[] = names.flatMap((side) => GUARD_FRAMES.map((at) => ({ call: 'view3d', doc: sides[side][0], look: sides[side][1], size: [...SIZE], fps: FPS, from: at, frames: 1, capture: [at], targets: ['final'] })));
      const answered = runGpu(bin, dir, [...guards, { call: 'film2d', doc: wall, look: look.indexed, frames: 1, hash: true }]);
      if (answered.some((r) => r['code'] === 'unsupported_platform')) { ctx.skip('INCONCLUSIVE deep-gpu answered unsupported_platform'); return; }

      const indexedReply = answered.at(-1)!;
      expect(indexedReply['code'], `film2d in the indexed look is answered: ${brief(indexedReply)}`).toBeUndefined();
      const bytes = isObject(indexedReply['indexed']) ? indexedReply['indexed']['target_bytes'] : undefined;
      expect(typeof bytes === 'number' && Number.isFinite(bytes) && bytes > 0, `the indexed look's reply gives its target bytes: ${brief(indexedReply['indexed'] ?? null)}`).toBe(true);
      console.log(`${ID}: the indexed look's target at ${INDEXED_TARGET.join(' × ')}, scale ${INDEXED_SCALE}: ${String(bytes)} bytes against ${TARGET_LIMIT_BYTES}`);
      expect(bytes as number, `FAIL the indexed look's target is ${String(bytes)} bytes, not under 1 MB (${TARGET_LIMIT_BYTES} bytes)`).toBeLessThan(TARGET_LIMIT_BYTES);

      const hashes = Object.fromEntries(names.map((side, s) => [side, GUARD_FRAMES.map((at, k) => {
        const frame = framesOf(answered[s * GUARD_FRAMES.length + k]!, 1, `${side} at frame ${at}`)[0]!;
        expect(typeof frame['pixel_hash'] === 'string' && frame['pixel_hash'] !== '', `${side} at frame ${at} has a pixel hash: ${brief(frame)}`).toBe(true);
        return frame['pixel_hash'] as string;
      })])) as Record<Side, string[]>;
      for (const side of ['finish', 'flare', 'mirror'] as const)
        expect(hashes[side].some((h, k) => h !== hashes.plain[k]), `the ${side} side draws other pixels than the plain stage at one of frames ${GUARD_FRAMES.join(', ')}, so its timing sees it`).toBe(true);

      const b = await benchmark();
      const before = b.fingerprint();
      const unfit = fit(before, b.references);
      if (unfit) { ctx.skip(`INCONCLUSIVE not a fit reference Mac, so no budget is judged here: ${unfit}`); return; }

      const timedCalls = (k: number): Side[] => (k % 2 === 0 ? names : [...names].reverse());
      const run = (k: number): Record<Side, number> => {
        const order = timedCalls(k);
        const replies = runGpu(bin, dir, order.map((side) => ({ call: 'view3d', doc: sides[side][0], look: sides[side][1], size: [...SIZE], frames: FRAMES, fps: FPS, timings: true })));
        return Object.fromEntries(order.map((side, i) => {
          const ms = framesOf(replies[i]!, FRAMES, `run ${k}, ${side}`).map((f, n) => {
            expect(typeof f['gpu_ms'] === 'number' && Number.isFinite(f['gpu_ms']) && f['gpu_ms'] >= 0, `run ${k}, ${side}, frame ${n} has its gpu_ms: ${brief(f)}`).toBe(true);
            return f['gpu_ms'] as number;
          });
          return [side, median(ms)];
        })) as Record<Side, number>;
      };

      run(0);
      const finish: number[] = [], flare: number[] = [], mirror: number[] = [], plain: number[] = [], wallMs: number[] = [];
      const loads: Load[] = [];
      const idle: (number | null)[] = [];
      for (let k = 1; k <= RUNS; k++) {
        const start = os.loadavg()[0]!;
        const mark = b.idleMark();
        const at = performance.now();
        const m = run(k);
        wallMs.push(performance.now() - at);
        idle.push(b.idleSince(mark));
        loads.push({ start, end: os.loadavg()[0]! });
        expect(m.plain, `run ${k}: the plain stage's median GPU time is above 0`).toBeGreaterThan(0);
        plain.push(m.plain);
        finish.push(Math.max(0, m.finish - m.plain));
        flare.push(Math.max(0, m.flare - m.plain));
        mirror.push(Math.max(0, (m.mirror - m.plain) / m.plain));
      }
      const after = b.fingerprint();

      console.log(`${ID}: ${brief(before, 400)} (after: ${brief(after, 400)}); ${os.cpus().length} cores`);
      console.log(`${ID}: per run, plain stage ${fixed(plain)} ms, fused finish ${fixed(finish)} ms, flare ${fixed(flare)} ms, mirror ${fixed(mirror)} of the frame; runs took ${fixed(wallMs, 0)} ms; idle ${brief(idle)}; planted loads ${brief(loads)}`);

      const measured: [string, number, number[]][] = [['fused finish (ms)', LIMITS.finish, finish], ['flare (ms)', LIMITS.flare, flare], ['mirror (share of the frame)', LIMITS.mirror, mirror]];
      const judged = measured.flatMap(([what, limit, runs]) => [before, after].map((machine) => ({ what, limit, runs, verdict: b.judgeLimit({ limit, runs, fingerprint: machine, loads, idle }) })));
      for (const j of judged) console.log(`${ID}: ${j.what} against ${j.limit}: ${j.verdict.status}${j.verdict.reason ? ` (${j.verdict.reason})` : ''}`);

      const blocked = judged.find((j) => j.verdict.status === 'BLOCKED');
      if (blocked) throw Error(`BLOCKED ${blocked.what}: ${blocked.verdict.reason ?? ''}`);
      for (const j of judged)
        expect(j.verdict.status, `FAIL the ${j.what} per run ${fixed(j.runs)} is over ${j.limit} by more than the ${((j.verdict.margin ?? 0) * 100).toFixed(1)}% margin`).not.toBe('FAIL');
      const inconclusive = judged.filter((j) => j.verdict.status === 'INCONCLUSIVE');
      const counted = !fit(after, b.references) && idle.every((cores) => typeof cores === 'number' && cores >= 1000);
      if (inconclusive.length && !counted) {
        ctx.skip(`INCONCLUSIVE ${inconclusive.map((j) => `${j.what}: ${j.verdict.reason ?? ''}`).join(' | ')}; idle ${brief(idle)}`);
        return;
      }
      expect(inconclusive.map((j) => `${j.what}: ${j.verdict.reason ?? ''}`), `on a fit reference Mac with every run's idle at or above one core (${brief(idle)}) beside planted loads above the cores (${brief(loads)}), the judge reads no INCONCLUSIVE`).toEqual([]);
      expect(judged.map((j) => j.verdict.status)).toEqual(judged.map(() => 'PASS'));
    } finally {
      pin.restore();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 1_140_000); // deadline: the release build is the lane's; one guard process and six timed ones, a few minutes in all on a reference Mac, stay inside the lane's 20-minute cap
});
