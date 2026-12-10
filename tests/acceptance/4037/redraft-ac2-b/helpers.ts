import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { expect } from 'vitest';
import { REPO, TIMEOUT, arr, num, obj, physicsBin, show, sphere, box, statesOf, world, type JsonObject, type JsonValue, type State } from '../../1918/helpers.ts';

export { TIMEOUT, none, prebuild, show, type JsonObject, type State } from '../../1918/helpers.ts';

export const CRITERION = '#4037.a7cc791f';

export type P3 = [number, number, number];
export type Tri = [number, number, number];
export interface Mesh { vertices: P3[]; triangles: Tri[] }

export const THRESHOLD_DEG = 5;
export const ANGLE_TOL_DEG = 0.01;
export const STEP_HEIGHT = 0.25;
export const BALL_RADIUS = 0.25;
export const SPEED = 10;
export const CUBE_HALF = 0.5;

export function stepMesh(): Mesh {
  const h = STEP_HEIGHT;
  return {
    vertices: [[-6, 0, -2], [-6, 0, 0], [-6, 0, 2], [0, 0, -2], [0, 0, 2], [0, h, -2], [0, h, 2], [3, h, -2], [3, h, 2], [6, h, -2], [6, h, 2]],
    triangles: [[0, 1, 3], [1, 4, 3], [1, 2, 4], [3, 4, 5], [5, 4, 6], [5, 6, 7], [7, 6, 8], [7, 8, 9], [9, 8, 10]],
  };
}
export const STEP_EDGE: [P3, P3] = [[0, STEP_HEIGHT, -2], [0, STEP_HEIGHT, 2]];

export function nonManifoldMesh(): Mesh {
  return {
    vertices: [[-4, 0, -2], [-4, 0, 2], [0, 0, -2], [0, 0, 2], [4, 0, -2], [4, 0, 2], [0, -1, 0]],
    triangles: [[0, 1, 2], [2, 1, 3], [2, 3, 4], [4, 3, 5], [2, 6, 3]],
  };
}
export const NON_MANIFOLD_EDGE: [P3, P3] = [[0, 0, -2], [0, 0, 2]];

export function slideWorld(mesh: Mesh, meshFields: JsonObject, mover: JsonObject): JsonObject {
  return world({
    seed: 4037,
    capacity: { bodies: 4, shapes: 4, joints: 0, contacts: 128, particles: 0 },
    contact_materials: { slick: { friction: 0, restitution: 0, density: 1000 } },
    shapes: { ground: { kind: 'mesh', vertices: mesh.vertices, triangles: mesh.triangles, ...meshFields }, ball: sphere(BALL_RADIUS), cube: box([CUBE_HALF, CUBE_HALF, CUBE_HALF]) },
    bodies: { ground: { kind: 'static', shapes: [{ shape: 'ground', contact_material: 'slick' }] }, mover },
  });
}

export const slider = (shape: 'ball' | 'cube', pos: P3, ccd: boolean): JsonObject =>
  ({ kind: 'dynamic', shapes: [{ shape, contact_material: 'slick' }], pose: { pos }, velocity: { linear: [SPEED, 0, 0] }, ccd, sleep: false });

export const activeEdgesCall = (w: JsonObject): JsonObject => ({ call: 'active_edges', world: w });
export const bakeCall = (w: JsonObject, steps: number): JsonObject => ({ call: 'bake', world: w, steps, read: ['mover'] });

export interface Ran { status: number | null; stderr: string; replies: JsonObject[] }
export function runPhysics(calls: JsonObject[]): Ran {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k];
  const run = spawnSync(physicsBin(), [], { cwd: REPO, env, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const stdout = run.stdout ?? '';
  const replies = stdout.split('\n').filter((l) => l !== '').map((l, i) => obj(JSON.parse(l) as JsonValue, `reply ${i}`));
  return { status: run.status, stderr: run.stderr ?? '', replies };
}

export function answeredAll(ran: Ran, count: number, what: string): JsonObject[] {
  expect(ran.stderr.includes('panicked'), `${what}: deep-physics panicked: ${ran.stderr.slice(-1500)}`).toBe(false);
  expect(ran.status, `${what}: deep-physics exits 0; stderr: ${ran.stderr.slice(-1500)}`).toBe(0);
  expect(ran.replies.length, `${what}: one reply per call`).toBe(count);
  return ran.replies;
}

export interface Edge { a: P3; b: P3; faces: number; angle_deg: number; active: boolean }

const f3 = (p: readonly number[]): P3 => [Math.fround(p[0]!), Math.fround(p[1]!), Math.fround(p[2]!)];
const lexLess = (x: readonly number[], y: readonly number[]): number => {
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i]! < y[i]! ? -1 : 1;
  return 0;
};
const sub = (x: P3, y: P3): P3 => [x[0] - y[0], x[1] - y[1], x[2] - y[2]];
const dot = (x: P3, y: P3): number => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
const cross = (x: P3, y: P3): P3 => [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
const unit = (x: P3): P3 => { const n = Math.hypot(...x); return [x[0] / n, x[1] / n, x[2] / n]; };

export function expectedEdges(mesh: Mesh, threshold: number): Edge[] {
  const byKey = new Map<string, { a: P3; b: P3; faces: { normal: P3; opposite: P3 }[] }>();
  for (const t of mesh.triangles) {
    const [p, q, r] = t.map((i) => f3(mesh.vertices[i]!)) as [P3, P3, P3];
    const normal = unit(cross(sub(q, p), sub(r, p)));
    for (const [u, w, o] of [[p, q, r], [q, r, p], [r, p, q]] as [P3, P3, P3][]) {
      const [a, b] = lexLess(u, w) < 0 ? [u, w] : [w, u];
      const key = JSON.stringify([a, b]);
      const e = byKey.get(key) ?? { a, b, faces: [] };
      e.faces.push({ normal, opposite: o });
      byKey.set(key, e);
    }
  }
  const edges = [...byKey.values()].map(({ a, b, faces }): Edge => {
    if (faces.length !== 2) return { a, b, faces: faces.length, angle_deg: 0, active: true };
    const [f, g] = faces as [{ normal: P3; opposite: P3 }, { normal: P3; opposite: P3 }];
    const turn = (Math.acos(Math.min(1, Math.max(-1, dot(f.normal, g.normal)))) * 180) / Math.PI;
    const side = dot(sub(g.opposite, a), f.normal);
    const angle = turn < 1e-9 ? 0 : side < 0 ? turn : -turn;
    return { a, b, faces: 2, angle_deg: angle, active: angle > threshold };
  });
  return edges.sort((x, y) => lexLess([...x.a, ...x.b], [...y.a, ...y.b]));
}

export function edgesHash(edges: Edge[]): string {
  const buf = Buffer.alloc(edges.length * 25);
  edges.forEach((e, i) => {
    [...e.a, ...e.b].forEach((x, j) => buf.writeFloatLE(x, i * 25 + j * 4));
    buf.writeUInt8(e.active ? 1 : 0, i * 25 + 24);
  });
  return createHash('sha256').update(buf).digest('hex');
}

export interface ShapeEdges { edges: Edge[]; hash: string }
export function shapeEdgesOf(reply: JsonObject | undefined, shape: string, what: string): ShapeEdges {
  expect(reply?.['ok'], `${what}: active_edges answers ok: ${show(reply)}`).toBe(true);
  const entry = obj(obj(reply!['shapes'], `${what}: shapes`)[shape], `${what}: shapes.${shape}`);
  const edges = arr(entry['edges'], `${what}: shapes.${shape}.edges`).map((v, i) => {
    const o = obj(v, `${what}: edges[${i}]`);
    const p = (k: string): P3 => arr(o[k], `${what}: edges[${i}].${k}`).map((x, j) => num(x, `${what}: edges[${i}].${k}[${j}]`)) as P3;
    return { a: p('a'), b: p('b'), faces: num(o['faces'], `${what}: edges[${i}].faces`), angle_deg: num(o['angle_deg'], `${what}: edges[${i}].angle_deg`), active: o['active'] as boolean };
  });
  return { edges, hash: String(entry['hash']) };
}

const edgeText = (e: Edge): string => `${show(e.a)}-${show(e.b)} faces ${e.faces} angle ${e.angle_deg} active ${e.active}`;
const samePoint = (x: P3, y: P3): boolean => x.every((v, i) => Math.fround(v) === Math.fround(y[i]!));

export function edgeListFailures(got: ShapeEdges, want: Edge[], what: string): string[] {
  const f: string[] = [];
  if (got.edges.length !== want.length) f.push(`${what}: ${got.edges.length} edges listed, the mesh has ${want.length} distinct edges: ${got.edges.map(edgeText).join('; ')}`);
  want.forEach((w, i) => {
    const g = got.edges[i];
    if (!g) return;
    const ok = samePoint(g.a, w.a) && samePoint(g.b, w.b) && g.faces === w.faces && Math.abs(g.angle_deg - w.angle_deg) <= ANGLE_TOL_DEG && g.active === w.active;
    if (!ok) f.push(`${what}: edge ${i} is ${edgeText(g)}, expected ${edgeText(w)}`);
  });
  const hash = edgesHash(want);
  if (got.hash !== hash) f.push(`${what}: hash ${got.hash}, the SHA-256 of the expected edges and flags is ${hash}`);
  return f;
}

export function findEdge(edges: Edge[], [a, b]: [P3, P3]): Edge | undefined {
  return edges.find((e) => samePoint(e.a, a) && samePoint(e.b, b));
}

export function moverStates(reply: JsonObject | undefined, steps: number, what: string): State[] {
  return statesOf(obj(reply, what), 'mover', steps + 1, what);
}

export const finite = (s: State): boolean => [...s.pos, ...s.rot, ...s.linear, ...s.angular].every(Number.isFinite);
