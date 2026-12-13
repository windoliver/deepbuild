import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  CARGO_ENV, REPO, TIMEOUT, arr, blocked, box, num, obj, physicsBin, rng, show, sphere, statesOf, world,
  type JsonObject, type JsonValue, type State, type Vec3,
} from '../1918/helpers.ts';

export { TIMEOUT, caught, none, physicsBin, prebuild, show, type JsonObject } from '../1918/helpers.ts';

export const CRITERIA = {
  1: '#4037.bdb0f742',
  2: '#4037.a7cc791f',
  3: '#4037.9f4211bc',
  4: '#4037.df4621cd',
} as const;

export const PLANTED = 'active_edges_unclamped';
export const SPEED = 10;
export const SLIDE_STEPS = 360;
export const BOUNCE = 1e-4;
export const JUMP = 2e-3;
export const DECELERATION = 1e-3;
export const THRESHOLD = 5;
const START_X = -17;
const LAST_EDGE_X = 12;
const MIB = 1024 * 1024;

export interface Mesh { vertices: Vec3[]; triangles: [number, number, number][] }

const QUADS = 10;
const QUAD_LENGTH = 4;
const HALF_WIDTH = 3;
const FLOOR_X0 = -20;

export function flatFloor(): Mesh {
  const vertices: Vec3[] = [];
  for (let i = 0; i <= QUADS; i++) {
    const x = FLOOR_X0 + QUAD_LENGTH * i;
    vertices.push([x, 0, -HALF_WIDTH], [x, 0, HALF_WIDTH]);
  }
  const triangles: [number, number, number][] = [];
  for (let i = 0; i < QUADS; i++) {
    const a = 2 * i;
    triangles.push([a, a + 1, a + 3], [a, a + 3, a + 2]);
  }
  return { vertices, triangles };
}

export function shuffledAndRotated(m: Mesh, seed: number): Mesh {
  const next = rng(seed);
  const order = m.triangles.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = next() % (i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const triangles = order.map((t, k) => {
    const [a, b, c] = m.triangles[t]!;
    const turn = k % 3;
    return (turn === 0 ? [a, b, c] : turn === 1 ? [b, c, a] : [c, a, b]) as [number, number, number];
  });
  return { vertices: m.vertices.map((v) => [...v] as Vec3), triangles };
}

export const NON_MANIFOLD_EDGE: [Vec3, Vec3] = [[0, 0, -HALF_WIDTH], [0, 0, HALF_WIDTH]];
export function nonManifoldFloor(): Mesh {
  const m = flatFloor();
  const below = m.vertices.length;
  m.vertices.push([0, -1, 0]);
  const at = (v: Vec3): number => m.vertices.findIndex((w) => w[0] === v[0] && w[1] === v[1] && w[2] === v[2]);
  m.triangles.push([at(NON_MANIFOLD_EDGE[0]), below, at(NON_MANIFOLD_EDGE[1])]);
  return m;
}

export const STEP_HEIGHT = 0.1;
export const CONVEX_EDGE: [Vec3, Vec3] = [[0, STEP_HEIGHT, -HALF_WIDTH], [0, STEP_HEIGHT, HALF_WIDTH]];
export const CONCAVE_EDGE: [Vec3, Vec3] = [[0, 0, -HALF_WIDTH], [0, 0, HALF_WIDTH]];
export function stepUp(): Mesh {
  const h = STEP_HEIGHT;
  const w = HALF_WIDTH;
  return {
    vertices: [[-10, 0, -w], [-10, 0, w], [0, 0, w], [0, 0, -w], [0, h, w], [0, h, -w], [10, h, w], [10, h, -w]],
    triangles: [[0, 1, 2], [0, 2, 3], [3, 2, 4], [3, 4, 5], [5, 4, 6], [5, 6, 7]],
  };
}

export const flatField = (): JsonObject => ({
  kind: 'heightfield', cols: QUADS + 1, rows: 2, heights: new Array((QUADS + 1) * 2).fill(0), scale: [QUADS * QUAD_LENGTH, 1, 2 * HALF_WIDTH],
});

export interface EdgeFields { active_edge_angle_deg?: number; enhanced_internal_edge_removal?: boolean }
export const ISSUE_FIELDS: EdgeFields = { active_edge_angle_deg: THRESHOLD, enhanced_internal_edge_removal: true };

export const meshShape = (m: Mesh, fields: EdgeFields = {}): JsonObject =>
  ({ kind: 'mesh', vertices: m.vertices, triangles: m.triangles, ...fields } as unknown as JsonObject);

export type Mover = 'cube' | 'sphere';
const MOVERS: Record<Mover, { shape: JsonObject; half: number }> = {
  cube: { shape: box([0.5, 0.5, 0.5]), half: 0.5 },
  sphere: { shape: sphere(0.25), half: 0.25 },
};
export const halfHeight = (m: Mover): number => MOVERS[m].half;

export function slideWorld(ground: JsonObject, mover: Mover, ccd: boolean, startX = START_X): JsonObject {
  return world({
    seed: 4037,
    capacity: { bodies: 2, shapes: 2, joints: 0, contacts: 256, particles: 0 },
    contact_materials: { ice: { friction: 0, restitution: 0, density: 1000 } },
    shapes: { floor: ground, mover: MOVERS[mover].shape },
    bodies: {
      floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'ice' }] },
      m: {
        kind: 'dynamic', shapes: [{ shape: 'mover', contact_material: 'ice' }], pose: { pos: [startX, MOVERS[mover].half, 0] },
        velocity: { linear: [SPEED, 0, 0] }, ccd, sleep: false,
      },
    },
  });
}

export const bakeCall = (w: JsonObject, steps = SLIDE_STEPS): JsonObject => ({ call: 'bake', world: w, steps, read: ['m'] });
export const activeEdgesCall = (w: JsonObject): JsonObject => ({ call: 'active_edges', world: w });

function replies(status: number | null, stdout: string, stderr: string, count: number, what: string): JsonObject[] {
  expect(status, `${what} exits 0, no panic; stdout: ${stdout.slice(0, 1000)}; stderr: ${stderr.slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one reply per call`).toBe(count);
  return lines.map((l, i) => obj(JSON.parse(l) as JsonValue, `${what}: reply ${i}`));
}

export function ask(calls: JsonObject[], planted?: string): JsonObject[] {
  const args = planted ? ['--planted', planted] : [];
  const what = `deep-physics${planted ? ` --planted ${planted}` : ''}`;
  const run = spawnSync(physicsBin(), args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  expect(code === 'ETIMEDOUT' ? 'timed out' : '', `${what} finished in time`).toBe('');
  if (run.error && code !== 'EPIPE') throw Error(`${what}: ${run.error.message}`);
  return replies(run.status, run.stdout ?? '', run.stderr ?? '', calls.length, what);
}

const WASM32 = join(REPO, 'scripts', 'physics-wasm32.mjs');
export function onWasm32(calls: JsonObject[]): JsonObject[] {
  const env: NodeJS.ProcessEnv = { ...process.env, ...CARGO_ENV };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k];
  const run = spawnSync(process.execPath, [WASM32], { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, env, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  expect(code === 'ETIMEDOUT' ? 'timed out' : '', 'node scripts/physics-wasm32.mjs finished in time').toBe('');
  if (run.error && code !== 'EPIPE') throw Error(`node scripts/physics-wasm32.mjs: ${run.error.message}`);
  return replies(run.status, run.stdout ?? '', run.stderr ?? '', calls.length, 'deep-physics on wasm32 (node scripts/physics-wasm32.mjs)');
}

export const X64_EXPORT = 'DEEP_4037_X64_LINUX_EXPORT';
export function writeLinuxJob(name: string, call: JsonObject): void {
  const dir = join(tmpdir(), 'deep-4037-proof');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.call.json`), `${JSON.stringify(call)}\n`);
}
export function linuxReply(name: string): JsonObject {
  const dir = process.env[X64_EXPORT];
  if (!dir) blocked(`${X64_EXPORT} names no folder of Linux x86_64 replies; no x86_64 runner ran the calls in $TMPDIR/deep-4037-proof/`);
  const path = join(dir!, `${name}.json`);
  if (!existsSync(path)) blocked(`the Linux x86_64 replies at ${dir} hold no ${name}.json`);
  return obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, `Linux x86_64 ${name}.json`);
}

export interface Edge { a: Vec3; b: Vec3; faces: number; angle: number; active: boolean }

const f32 = (v: readonly number[]): Vec3 => v.map((x) => Math.fround(x)) as Vec3;
const lexLess = (p: readonly number[], q: readonly number[]): number => {
  for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return p[i]! < q[i]! ? -1 : 1;
  return 0;
};
const byEnds = (x: Edge, y: Edge): number => lexLess([...x.a, ...x.b], [...y.a, ...y.b]);
const sub = (p: readonly number[], q: readonly number[]): Vec3 => [p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!];
const cross = (p: Vec3, q: Vec3): Vec3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const dot = (p: readonly number[], q: readonly number[]): number => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!;
const unit = (p: Vec3): Vec3 => { const n = Math.hypot(...p); return [p[0] / n, p[1] / n, p[2] / n]; };

export function expectedEdges(m: Mesh, threshold = THRESHOLD): Edge[] {
  const at = new Map<string, { a: Vec3; b: Vec3; tris: number[] }>();
  m.triangles.forEach((t, ti) => {
    for (let k = 0; k < 3; k++) {
      const p = f32(m.vertices[t[k]!]!);
      const q = f32(m.vertices[t[(k + 1) % 3]!]!);
      const [a, b] = lexLess(p, q) <= 0 ? [p, q] : [q, p];
      const key = JSON.stringify([a, b]);
      const e = at.get(key) ?? { a, b, tris: [] };
      e.tris.push(ti);
      at.set(key, e);
    }
  });
  const normal = (ti: number): Vec3 => {
    const [i, j, k] = m.triangles[ti]!;
    const [p, q, r] = [m.vertices[i]!, m.vertices[j]!, m.vertices[k]!];
    return unit(cross(sub(q, p), sub(r, p)));
  };
  const opposite = (ti: number, a: Vec3, b: Vec3): Vec3 =>
    m.triangles[ti]!.map((i) => m.vertices[i]!).find((v) => lexLess(f32(v), a) !== 0 && lexLess(f32(v), b) !== 0)!;
  return [...at.values()].map(({ a, b, tris }) => {
    if (tris.length !== 2) return { a, b, faces: tris.length, angle: 0, active: true };
    const [n1, n2] = [normal(tris[0]!), normal(tris[1]!)];
    const turn = (Math.acos(Math.max(-1, Math.min(1, dot(n1, n2)))) * 180) / Math.PI;
    const below = dot(sub(opposite(tris[1]!, a, b), a), n1);
    const angle = turn < 1e-9 ? 0 : below < 0 ? turn : -turn;
    return { a, b, faces: 2, angle, active: angle > threshold };
  }).sort(byEnds);
}

export function edgeHash(edges: readonly Edge[]): string {
  const bytes = Buffer.alloc(edges.length * 25);
  edges.forEach((e, i) => {
    [...e.a, ...e.b].forEach((x, k) => bytes.writeFloatLE(x, i * 25 + 4 * k));
    bytes.writeUInt8(e.active ? 1 : 0, i * 25 + 24);
  });
  return createHash('sha256').update(bytes).digest('hex');
}

export interface ShapeEdges { edges: Edge[]; hash: string; raw: JsonValue }
export function shapesOf(reply: JsonObject | undefined, what: string): Record<string, ShapeEdges> {
  expect(reply?.['ok'], `${what} answers: ${show(reply)}`).toBe(true);
  const shapes = obj(reply!['shapes'], `${what}: shapes`);
  const out: Record<string, ShapeEdges> = {};
  for (const [id, v] of Object.entries(shapes)) {
    const s = obj(v, `${what}: shapes.${id}`);
    const edges = arr(s['edges'], `${what}: shapes.${id}.edges`).map((e, i) => {
      const o = obj(e, `${what}: shapes.${id}.edges[${i}]`);
      const point = (k: string): Vec3 => arr(o[k], `${what}: shapes.${id}.edges[${i}].${k}`).map((x, j) => num(x, `${k}[${j}]`)) as Vec3;
      expect(typeof o['active'], `${what}: shapes.${id}.edges[${i}].active is a bool`).toBe('boolean');
      return { a: f32(point('a')), b: f32(point('b')), faces: num(o['faces'], 'faces'), angle: num(o['angle_deg'], 'angle_deg'), active: o['active'] as boolean };
    });
    const hash = s['hash'];
    expect(typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash), `${what}: shapes.${id}.hash is 64 hex, got ${show(hash)}`).toBe(true);
    out[id] = { edges, hash: hash as string, raw: s['edges']! };
  }
  return out;
}

const edgeText = (e: Edge): string => `${JSON.stringify(e.a)}-${JSON.stringify(e.b)} faces ${e.faces} angle ${e.angle.toFixed(3)} ${e.active ? 'active' : 'inactive'}`;
export function edgeFailures(got: ShapeEdges, want: Edge[], what: string): string[] {
  const f: string[] = [];
  if (got.edges.length !== want.length) f.push(`${what}: ${got.edges.length} edges, the mesh has ${want.length} distinct edges`);
  want.forEach((w, i) => {
    const g = got.edges[i];
    if (!g) return;
    const same = lexLess(g.a, w.a) === 0 && lexLess(g.b, w.b) === 0 && g.faces === w.faces && Math.abs(g.angle - w.angle) <= 1e-3 && g.active === w.active;
    if (!same) f.push(`${what}: edge ${i} is ${edgeText(g)}, want ${edgeText(w)}`);
  });
  const recomputed = edgeHash(got.edges);
  if (recomputed !== got.hash) f.push(`${what}: hash ${got.hash} is not the SHA-256 of its edges' a, b and active bytes, ${recomputed}`);
  return f;
}

export interface Glide { rise: number; riseStep: number; slowest: number; slowestStep: number; lastX: number; finite: boolean }
export function glideOf(states: State[]): Glide {
  let low = Infinity;
  const g: Glide = { rise: 0, riseStep: -1, slowest: Infinity, slowestStep: -1, lastX: states.at(-1)?.pos[0] ?? NaN, finite: true };
  states.forEach((s, k) => {
    if (![...s.pos, ...s.linear].every(Number.isFinite)) g.finite = false;
    const y = s.pos[1];
    low = Math.min(low, y);
    if (y - low > g.rise) { g.rise = y - low; g.riseStep = k; }
    const h = Math.hypot(s.linear[0], s.linear[2]);
    if (k > 0 && h < g.slowest) { g.slowest = h; g.slowestStep = k; }
  });
  return g;
}

export function glideFailures(g: Glide, what: string): string[] {
  const f: string[] = [];
  if (!g.finite) f.push(`${what}: a state isn't finite`);
  if (g.rise > BOUNCE) f.push(`${what}: bounces ${g.rise.toExponential(3)} m above its lowest height so far at step ${g.riseStep}, over ${BOUNCE} m`);
  if (g.slowest < SPEED - DECELERATION) f.push(`${what}: its horizontal speed falls to ${g.slowest.toFixed(4)} m/s at step ${g.slowestStep}, under ${SPEED - DECELERATION} m/s`);
  if (!(g.lastX > LAST_EDGE_X + 0.5)) f.push(`${what}: ends at x = ${g.lastX.toFixed(3)} m, short of crossing the last internal edge at x = ${LAST_EDGE_X} m`);
  return f;
}

export function slideStates(reply: JsonObject | undefined, what: string, steps = SLIDE_STEPS): State[] {
  return statesOf(obj(reply, what), 'm', steps + 1, what);
}

export function stepHashesOf(reply: JsonObject | undefined, steps: number, what: string): string[] {
  expect(reply?.['ok'], `${what} is baked: ${show(reply)}`).toBe(true);
  const h = arr(reply!['step_hashes'], `${what}: step_hashes`).map(String);
  expect(h.length, `${what}: a step hash as built and after each of ${steps} steps`).toBe(steps + 1);
  return h;
}

export const SLIDES: { mover: Mover; ccd: boolean }[] = [
  { mover: 'cube', ccd: false }, { mover: 'cube', ccd: true }, { mover: 'sphere', ccd: false }, { mover: 'sphere', ccd: true },
];
export const slideName = (ground: string, s: { mover: Mover; ccd: boolean }): string =>
  `the ${s.mover === 'cube' ? '1 m cube' : '0.5 m sphere'} on ${ground} (${s.ccd ? 'CCD linear cast' : 'discrete stepping'})`;
