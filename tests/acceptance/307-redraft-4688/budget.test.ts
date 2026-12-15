import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, type TestContext } from 'vitest';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';

const ID = '#307.3fbf67ca';
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const os = createRequire(import.meta.url)('node:os') as typeof import('node:os');
const LIMIT_MS = 10;
const RUNS = 5;
const SIZE = [1920, 1080] as const;
const WALKERS = 100_000;
const SIDE = 317;
const FRAMES = 16;
const FPS = 60;
const FROM = 2 * FPS;
const DRAWN = 24;
const READ = 20;
const STILL_FRAMES = 6;
const MIB = 1024 * 1024;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Obj = { [key: string]: Json };
type V3 = [number, number, number];
interface Load { start: number; end: number }
interface Judged { status: string; reason?: string; margin?: number }
interface Benchmark {
  fingerprint(): Obj;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Obj; loads: Load[]; idle: (number | null)[] }): Judged;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
}

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const brief = (v: unknown, n = 1500): string => JSON.stringify(v).slice(0, n);
const blocked = (reason: string): never => { throw Error(`BLOCKED: ${reason}; this is not a pass`); };

function box(size: V3, centre: V3, pivot: V3, angle: number): V3[] {
  const out: V3[] = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const p: V3 = [centre[0] + (x * size[0]) / 2 - pivot[0], centre[1] + (y * size[1]) / 2 - pivot[1], centre[2] + (z * size[2]) / 2 - pivot[2]];
    out.push([p[0] + pivot[0], p[1] * Math.cos(angle) - p[2] * Math.sin(angle) + pivot[1], p[1] * Math.sin(angle) + p[2] * Math.cos(angle) + pivot[2]]);
  }
  return out;
}
const BOX_TRIS = [[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]];

function walkerFrame(f: number): Buffer {
  const swing = (Math.PI / 6) * Math.sin((2 * Math.PI * f) / FRAMES);
  const parts = [
    box([0.4, 0.6, 0.25], [0, 1.2, 0], [0, 1.2, 0], 0),
    box([0.25, 0.25, 0.25], [0, 1.65, 0], [0, 1.65, 0], 0),
    box([0.15, 0.8, 0.15], [-0.1, 0.45, 0], [-0.1, 0.85, 0], swing),
    box([0.15, 0.8, 0.15], [0.1, 0.45, 0], [0.1, 0.85, 0], -swing),
    box([0.12, 0.6, 0.12], [-0.28, 1.2, 0], [-0.28, 1.45, 0], -swing),
    box([0.12, 0.6, 0.12], [0.28, 1.2, 0], [0.28, 1.45, 0], swing),
  ];
  const positions = parts.flat();
  const tris = parts.flatMap((_, k) => BOX_TRIS.map((t) => t.map((v) => v + 8 * k)));
  const pos = Buffer.alloc(positions.length * 12);
  const idx = Buffer.alloc(tris.length * 12);
  positions.forEach((p, i) => p.forEach((c, k) => pos.writeFloatLE(c, i * 12 + k * 4)));
  tris.forEach((t, i) => t.forEach((v, k) => idx.writeUInt32LE(v, i * 12 + k * 4)));
  const lo = [0, 1, 2].map((k) => Math.min(...positions.map((p) => Math.fround(p[k]!))));
  const hi = [0, 1, 2].map((k) => Math.max(...positions.map((p) => Math.fround(p[k]!))));
  return Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length, type: 'VEC3', min: lo, max: hi },
      { bufferView: 1, componentType: 5125, count: tris.length * 3, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.length }, { buffer: 0, byteOffset: pos.length, byteLength: idx.length }],
    buffers: [{ byteLength: pos.length + idx.length, uri: `data:application/octet-stream;base64,${Buffer.concat([pos, idx]).toString('base64')}` }],
  }));
}

const LOOK: Obj = {
  id: 'plain-307', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #307 budget look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', white: '#ffffff' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate' }, themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' },
};
const IMPOSTOR_BAND: Obj = { bands: [{ below_px: 48, show: 'proxy', params: { ratio: 0.5, impostor: { views: 8, size: 64 } } }] };

function crowdDoc(id: string, prototype: Obj, cycle: Obj | null): Obj {
  const pos: Json[] = [];
  for (let k = 0; k < WALKERS; k++) pos.push([1.5 * ((k % SIDE) - (SIDE - 1) / 2), 0, 1.5 * Math.floor(k / SIDE)]);
  const items: Record<string, Obj> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 12, -15], target: [0, 0, 120], fov: 50, near: 0.1, far: 1000 } },
    sky: { kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.6, 0.7, 0.85, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.1, 0.1, 0.1] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1] }, at: { rot: [-40, 30, 0] } },
    cloth: { kind: 'material@1', params: { base_color: [0.55, 0.4, 0.3, 1], roughness: 0.8, metallic: 0 } },
    soil: { kind: 'material@1', params: { base_color: [0.35, 0.28, 0.2, 1], roughness: 1, metallic: 0 } },
    ground: { kind: 'plate@1', params: { grid: [1, 1], size: [600, 600] }, at: { pos: [0, 0, 237] }, material: 'soil' },
    walker: { ...prototype, material: 'cloth', visible: false, lod: IMPOSTOR_BAND },
    crowd: {
      kind: 'instance@1',
      params: { of: ['walker'], ids: pos.map((_, k) => k), proto: pos.map(() => 0), pos, yaw: pos.map((_, k) => (k * 137.5) % 360), ...(cycle ? { cycle } : {}) },
    },
  };
  let order = 0;
  const withIds: Obj = {};
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(5, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: the #307 budget scene.`, size: [...SIZE], camera: 'cam', seed: 307,
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent:alpha', title: 'Main', order: 'a0' } }, items: withIds,
  };
}

function releaseGpu(): string {
  const run = spawnSync('cargo', ['build', '--locked', '--release', '--bin', 'deep-gpu'], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, timeout: 3_600_000, killSignal: 'SIGKILL', // deadline: a cold release build of deep-gpu takes tens of minutes; an hour bounds a stuck one
    env: { ...process.env, PATH: `/opt/homebrew/opt/rustup/bin:${process.env['PATH'] ?? ''}`, CARGO_INCREMENTAL: '0' },
  });
  if (run.error || run.status !== 0) blocked(`deep-gpu didn't build for release: ${run.error?.message ?? (run.stderr ?? '').slice(-3000)}`);
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  return join(target, 'release', 'deep-gpu');
}

function view3d(bin: string, out: string, call: Obj, what: string): Obj[] {
  const r = spawnSync(bin, ['run'], {
    cwd: REPO, input: `${JSON.stringify({ out, calls: [{ call: 'view3d', look: LOOK, size: [...SIZE], fps: FPS, ...call }] })}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB,
    timeout: 600_000, killSignal: 'SIGKILL', // deadline: one deep-gpu process draws at most 24 frames at 1080p; ten minutes bounds a hung device
  });
  if (r.error) blocked(`${what}: deep-gpu run: ${r.error.message}`);
  expect(r.status, `FAIL ${what}: deep-gpu run exits 0; stderr: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  const answer = JSON.parse((r.stdout ?? '').trim().split('\n').at(-1) ?? 'null') as Json;
  const reply = isObj(answer) && Array.isArray(answer['replies']) ? answer['replies'][0] : undefined;
  expect(isObj(answer) && answer['ok'] === true && isObj(reply), `FAIL ${what}: deep-gpu accepts the scene: ${brief(answer)}`).toBe(true);
  const replied = reply as Obj;
  expect(replied['code'], `FAIL ${what}: view3d draws the scene, not refuses it: ${brief(replied)}`).toBeUndefined();
  return Array.isArray(replied['frames']) ? replied['frames'].filter(isObj) : blocked(`${what}: view3d reports no frames: ${brief(replied)}`);
}

const work = (v: Json | undefined): number =>
  typeof v === 'number' ? v : Array.isArray(v) ? v.length : isObj(v) ? Object.values(v).reduce<number>((n, x) => n + work(x), 0) : 0;
const steps = (f: Obj): number => ['meshes_built', 'instances_written', 'encoded', 'element_uploads', 'terrain_tiles_selected'].reduce((n, k) => n + work(f[k]), 0);

function frameGpuMs(frames: Obj[], what: string): number {
  expect(frames.map((f) => f['frame']), `FAIL ${what}: frames ${FROM} to ${FROM + DRAWN - 1} are drawn`).toEqual(Array.from({ length: DRAWN }, (_, k) => FROM + k));
  const ms = frames.slice(-READ).map((f) => f['gpu_ms']);
  if (!ms.every((x): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0)) blocked(`${what}: a frame reports no gpu_ms: ${brief(ms)}`);
  const sorted = [...(ms as number[])].sort((a, b) => a - b);
  return (sorted[READ / 2 - 1]! + sorted[READ / 2]!) / 2;
}

describe(`${ID} budgets on the reference Mac in the local preflight`, () => {
  it(`${ID} 100,000 cycled walkers with impostor bands stay within the showpiece class's 10 ms of frame GPU at 1080p, and a still scene draws nothing`, async (ctx: TestContext) => {
    const budgets = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as Obj;
    const task = (Array.isArray(budgets['tasks']) ? budgets['tasks'] : []).filter(isObj).find((t) => Array.isArray(t['criteria']) && t['criteria'].includes(ID));
    expect(task, `FAIL benchmarks/budgets.json holds a task naming ${ID}, which the budget window compares with the merge base`).toBeDefined();
    expect(isObj(task!['targets']) ? task!['targets']['frame_gpu_ms'] : null, `FAIL the task ${String(task!['id'])} targets 10 ms of frame GPU`).toBe(LIMIT_MS);
    if (process.platform !== 'darwin') { ctx.skip(`INCONCLUSIVE: the renderer is timed on a reference Mac's Metal device; this is ${process.platform}`); return; }

    const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
    const bin = releaseGpu();
    const out = mkdtempSync(join(tmpdir(), 'deep-307-budget-'));
    const realLoad = os.loadavg;
    try {
      const frames = Array.from({ length: FRAMES }, (_, f) => walkerFrame(f));
      const assets: Obj = {};
      const shas = frames.map((bytes) => {
        const sha = createHash('sha256').update(bytes).digest('hex');
        const path = join(out, `${sha}.gltf`);
        writeFileSync(path, bytes);
        assets[sha] = path;
        return sha;
      });
      const write = (name: string, doc: Obj): string => { const p = join(out, `${name}.json`); writeFileSync(p, JSON.stringify(doc)); return p; };
      const crowd = write('crowd', crowdDoc('crowd-307', { kind: 'mesh.sequence@1', params: { frames: shas, frame_rate: FRAMES, interpolate: 'linear' } }, { phase: 'hashed', rate: [0.8, 1.25] }));
      const still = write('still', crowdDoc('still-307', { kind: 'mesh.asset@1', params: { sha256: shas[0]!, node: 0 } }, null));

      const held = view3d(bin, out, { doc: still, assets, from: 0, frames: STILL_FRAMES, counts: true }, 'the still crowd');
      expect(held.length, `FAIL the still crowd draws ${STILL_FRAMES} frames`).toBe(STILL_FRAMES);
      expect(steps(held[0]!), `FAIL the still crowd's first frame draws it: ${brief(held[0])}`).toBeGreaterThan(0);
      const after = held.slice(1).map((f) => ({ frame: f['frame'], steps: steps(f) })).filter((f) => f.steps > 0);
      expect(after, `FAIL a still scene draws nothing after its first frame (meshes built, instances written, batches encoded, element uploads, terrain tiles selected): ${brief(held.slice(1).map((f) => ({ frame: f['frame'], meshes_built: f['meshes_built'], instances_written: f['instances_written'], encoded: f['encoded'], element_uploads: f['element_uploads'] })), 2500)}`).toEqual([]);

      const machine = bench.fingerprint();
      const zeros = Array.from({ length: RUNS }, () => 0);
      const fit = bench.judgeLimit({ limit: LIMIT_MS, runs: zeros, fingerprint: machine, loads: zeros.map(() => ({ start: 0, end: 0 })), idle: zeros.map(() => 5000) });
      console.log(`${ID} machine ${brief(machine, 600)}: ${fit.status}${fit.reason ? ` (${fit.reason})` : ''}`);
      if (fit.status === 'BLOCKED') blocked(`the judge on this machine: ${fit.reason ?? ''}`);
      if (fit.status !== 'PASS') { ctx.skip(`INCONCLUSIVE: not a fit reference Mac, so the crowd's frame GPU is not timed: ${fit.reason ?? fit.status}`); return; }

      const warm = view3d(bin, out, { doc: crowd, assets, from: FROM, frames: DRAWN, counts: true, timings: true }, 'the cycled crowd, warming up');
      const drawsOfCrowd = (Array.isArray(warm[0]?.['draws']) ? warm[0]!['draws'] : []).filter((d) => isObj(d) && d['of'] === 'crowd');
      expect(drawsOfCrowd.length, `FAIL the 100,000 cycled walkers are drawn: ${brief(warm[0]?.['draws'])}`).toBeGreaterThan(0);
      console.log(`${ID} warm-up: median frame GPU ${frameGpuMs(warm, 'the warm-up').toFixed(3)} ms`);

      const planted = os.cpus().length * 2 + 1;
      os.loadavg = () => [planted, planted, planted];
      syncBuiltinESMExports();
      const runs: number[] = [];
      const loads: Load[] = [];
      const idle: (number | null)[] = [];
      for (let k = 0; k < RUNS; k++) {
        const start = os.loadavg()[0]!;
        const mark = bench.idleMark();
        const timed = view3d(bin, out, { doc: crowd, assets, from: FROM, frames: DRAWN, timings: true }, `the cycled crowd, run ${k + 1}`);
        idle.push(bench.idleSince(mark));
        loads.push({ start, end: os.loadavg()[0]! });
        runs.push(frameGpuMs(timed, `run ${k + 1}`));
      }
      os.loadavg = realLoad;
      syncBuiltinESMExports();
      expect(loads.every((l) => l.start > os.cpus().length && l.end > os.cpus().length), `the planted one-minute load reads above the ${os.cpus().length} cores: ${brief(loads)}`).toBe(true);
      const said = `median frame GPU per run ${runs.map((x) => x.toFixed(3)).join(', ')} ms against ${LIMIT_MS} ms; cores idle ${brief(idle)} (thousandths); planted one-minute loads ${brief(loads)}`;
      console.log(`${ID} ${said}`);

      const unread = idle.flatMap((cores, k) => (cores === null || cores < 1000 ? [`run ${k + 1} left ${cores === null ? 'unread' : cores / 1000} cores idle`] : []));
      if (unread.length) { ctx.skip(`INCONCLUSIVE: a loaded run counts neither way: ${unread.join('; ')}; ${said}`); return; }
      const byLoad = bench.judgeLimit({ limit: LIMIT_MS, runs: zeros, fingerprint: machine, loads, idle });
      expect(byLoad.status, `FAIL the judge read the load: every run left a core or more idle on a fit reference Mac, yet five runs within the limit read ${byLoad.status} beside a one-minute load above the cores (${byLoad.reason ?? ''})`).toBe('PASS');

      const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
      console.log(`${ID} ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`);
      if (verdict.status === 'BLOCKED') blocked(verdict.reason ?? 'the judge');
      expect(verdict.status, `FAIL 100,000 cycled walkers with impostor bands at 1080p: ${said}; ${verdict.reason ?? ''}`).not.toBe('FAIL');
      if (verdict.status !== 'PASS') ctx.skip(`INCONCLUSIVE: ${verdict.reason ?? verdict.status}; ${said}`);
    } finally {
      os.loadavg = realLoad;
      syncBuiltinESMExports();
      rmSync(out, { recursive: true, force: true });
    }
  }, 7_200_000); // deadline: a cold release build (up to an hour) plus seven deep-gpu processes of at most ten minutes each
});
