import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { PLAIN_LOOK, WRITER, useBuild, type JsonObject, type JsonValue, type Size } from '../4392/helpers.ts';

export { preTone, requireMetal, runGpu, useBuild, useDir, useGpu, view3dCall, writeJson, type F32Image, type JsonObject, type Size } from '../4392/helpers.ts';
export { notReference } from '../2033/helpers.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const AC3 = 'AC3 #4429.9ed70f0e';
export const OPERATORS = ['grade', 'film_grain', 'vignette', 'bloom_composite', 'depth_ink_outline'] as const;
export const DOC_SEED = 4429;

interface ChainFile { frame: JsonObject; passes: { id: string; blend: string; depth?: boolean; steps: JsonObject }[] }
const CHAIN = JSON.parse(readFileSync(join(HERE, 'chain.json'), 'utf8')) as ChainFile;
const FRAME_COLOR: JsonObject = { type: 'texture', from: { texture: { target: { op: 'core', output: 'color' } } } };
const CORE_DEPTH: JsonObject = { type: 'depth', from: { texture: { target: { op: 'core', output: 'depth' } } } };

function passItem(k: number, fuse: 'pixel_wise' | 'none'): JsonObject {
  const p = CHAIN.passes[k]!;
  return {
    kind: 'gpu.pass@1', name: `Operator ${p.id}`,
    params: {
      origin: 'composed', about: `The #4429 post chain's ${p.id}.`,
      inputs: p.depth ? { src: FRAME_COLOR, depth: CORE_DEPTH } : { src: FRAME_COLOR },
      steps: { ...CHAIN.frame, ...p.steps },
      outputs: { color: 'out', blend: p.blend },
      chain: 'effects', order: `a${k}`, resolution: 'full', cost: { ns_per_px: 0.1 }, fallback: 'look',
      ...(fuse === 'none' ? { fuse } : {}),
    },
  };
}

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function postChainDoc(id: string, size: Size, fuse: 'pixel_wise' | 'none', live: boolean): JsonObject {
  const pxPerM = 100;
  const cell = Math.max(30, Math.round(size[0] / 8));
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: size[0] / pxPerM, near: 0.1, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
  };
  const rnd = seeded(4429);
  const m = cell / pxPerM;
  for (let row = 0; row < Math.floor(size[1] / cell); row++) {
    for (let col = 0; col < Math.floor(size[0] / cell); col++) {
      items[`m${row}_${col}`] = { kind: 'material@1', params: { base_color: [0.05 + 0.9 * rnd(), 0.05 + 0.9 * rnd(), 0.05 + 0.9 * rnd(), 1], unlit: true } };
      const cx = (col + 0.5) * m - size[0] / pxPerM / 2;
      const cy = size[1] / pxPerM / 2 - (row + 0.5) * m;
      const cz = -0.37 * ((row * 7 + col * 3) % 11);
      items[`b${row}_${col}`] = { kind: 'mark.box@1', params: { size: [0.8 * m, 0.8 * m, 0.02] }, at: { pos: [cx, cy, cz] }, material: `m${row}_${col}` };
    }
  }
  OPERATORS.forEach((op, k) => { items[op] = passItem(k, fuse); });
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(4, '0')}`, ...(live ? {} : { layer: 'main' }), ...item };
  return {
    format: 1, ...(live ? {} : { id }), profile: 'scene', title: id, description: `${id}: a #4429 acceptance fixture.`, size, camera: 'cam', seed: DOC_SEED,
    transport: { span: '10s' }, requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' },
    ...(live ? {} : { layers: { main: { writer: WRITER, title: 'main', order: 'a0' } } }), items: withIds,
  };
}

export const liveCall = (doc: string, size: Size, session: string, frames: number): JsonObject =>
  ({ call: 'live', look: PLAIN_LOOK, frames, fps: 30, report: ['passes'], sessions: [{ session, writer: WRITER, doc, size }] });

export interface OperatorPass { operators: string[]; ns: number }
export function operatorPassesByFrame(reply: JsonObject, session: string, what: string): OperatorPass[][] {
  expect(reply['code'], `${what} was answered, not refused: ${JSON.stringify(reply).slice(0, 1500)}`).toBeUndefined();
  const frames = reply['frames'];
  expect(Array.isArray(frames), `${what}: frames is a list`).toBe(true);
  return (frames as JsonObject[])
    .map((f) => ((f['passes'] ?? []) as JsonObject[])
      .filter((p) => p['session'] === session && Array.isArray(p['operators']) && (p['operators'] as JsonValue[]).length > 0)
      .map((p) => ({ operators: (p['operators'] as JsonObject[]).map((o) => String(o['operator'])), ns: Number(p['end_ns']) - Number(p['start_ns']) })))
    .filter((passes) => passes.length > 0);
}

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
const LIBS = ['deep_canvas_effects', 'deep_effects_render', 'serde_json'] as const;

export function useFusionTests(build: ReturnType<typeof useBuild>): () => string {
  let dir = '';
  let error = '';
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    const { libs } = build();
    if (dir) {
      expect(error, 'fusion.rs compiles against the workspace\'s libraries').toBe('');
      return join(dir, 'acceptance_4429');
    }
    dir = mkdtempSync(join(tmpdir(), 'deep-4429-rs-'));
    const externs = LIBS.flatMap((name) => {
      const found = libs.get(name) ?? [];
      expect(found.length, `cargo built one ${name} rlib: ${found.join(', ')}`).toBe(1);
      return ['--extern', `${name}=${found[0]!}`];
    });
    const args = ['--edition', '2021', '--test', join(HERE, 'fusion.rs'), '-o', join(dir, 'acceptance_4429'), '-L', `dependency=${join(targetDir(), 'debug', 'deps')}`, ...externs];
    const run = spawnSync('rustc', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    error = run.error ? `rustc could not run: ${run.error.message}` : run.status === 0 ? '' : `rustc ${args.join(' ')} failed:\n${run.stderr.slice(0, 6000)}`;
    expect(error, 'fusion.rs compiles against the workspace\'s libraries').toBe('');
    return join(dir, 'acceptance_4429');
  };
}

export function rustTest(bin: string, name: string): void {
  const run = spawnSync(bin, [name, '--exact', '--test-threads', '1'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  if (run.error) throw Error(`${name}: ${run.error.message}`);
  const text = `${run.stdout}\n${run.stderr}`;
  expect(run.status, `fusion.rs ${name} passes:\n${text.slice(-6000)}`).toBe(0);
  expect(text, `fusion.rs ran ${name}`).toMatch(/test result: ok\. 1 passed/);
}
