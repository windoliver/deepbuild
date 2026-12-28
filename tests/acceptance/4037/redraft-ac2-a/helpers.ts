import { createHash } from 'node:crypto';
import { expect } from 'vitest';
import { BACKEND, PIN, arr, num, obj, show, vec, type JsonObject, type JsonValue, type Vec3 } from '../../2009/helpers.ts';

export { TIMEOUT, none, physics, physicsBin, prebuild, show, statesOf, type JsonObject, type State, type Vec3 } from '../../2009/helpers.ts';

export const CRITERION = '#4037.a7cc791f';

export const SPEED = 10;
export const STEPS = 120;
export const STEP_HEIGHT = 0.25;
export const SPHERE_RADIUS = 0.25;
export const CUBE_HALF = 0.5;

type Tri = [number, number, number];

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export interface Mesh { vertices: Vec3[]; triangles: Tri[] }

function facing(vertices: Vec3[], t: Tri, normal: Vec3): Tri {
  const [a, b, c] = t.map((i) => vertices[i]!) as [Vec3, Vec3, Vec3];
  return dot(cross(sub(b, a), sub(c, a)), normal) > 0 ? t : [t[0], t[2], t[1]];
}

function meshOfQuads(quads: { corners: [Vec3, Vec3, Vec3, Vec3]; normal: Vec3 }[]): Mesh {
  const vertices: Vec3[] = [];
  const index = (p: Vec3): number => {
    const at = vertices.findIndex((v) => v[0] === p[0] && v[1] === p[1] && v[2] === p[2]);
    if (at >= 0) return at;
    vertices.push(p);
    return vertices.length - 1;
  };
  const triangles: Tri[] = [];
  for (const { corners, normal } of quads) {
    const [i, j, k, l] = corners.map(index) as [number, number, number, number];
    triangles.push(facing(vertices, [i, j, k], normal), facing(vertices, [i, k, l], normal));
  }
  return { vertices, triangles };
}

const UP: Vec3 = [0, 1, 0];
const TOWARD_START: Vec3 = [-1, 0, 0];
const Z = 8;

export const CONVEX_EDGE: [Vec3, Vec3] = [[0, STEP_HEIGHT, -Z], [0, STEP_HEIGHT, Z]];
export const SEAM_EDGE: [Vec3, Vec3] = [[0, 0, -Z], [0, 0, Z]];

export function stepMesh(): Mesh {
  const h = STEP_HEIGHT;
  return meshOfQuads([
    { corners: [[-10, 0, -Z], [0, 0, -Z], [0, 0, Z], [-10, 0, Z]], normal: UP },
    { corners: [[0, 0, -Z], [0, h, -Z], [0, h, Z], [0, 0, Z]], normal: TOWARD_START },
    { corners: [[0, h, -Z], [12, h, -Z], [12, h, Z], [0, h, Z]], normal: UP },
  ]);
}

export function nonManifoldSeamMesh(): Mesh {
  const mesh = meshOfQuads([
    { corners: [[-10, 0, -Z], [0, 0, -Z], [0, 0, Z], [-10, 0, Z]], normal: UP },
    { corners: [[0, 0, -Z], [10, 0, -Z], [10, 0, Z], [0, 0, Z]], normal: UP },
  ]);
  const at = (p: Vec3): number => mesh.vertices.findIndex((v) => v.every((x, i) => x === p[i]));
  mesh.vertices.push([3, 0, 0]);
  const fin: Tri = [at(SEAM_EDGE[0]), at(SEAM_EDGE[1]), mesh.vertices.length - 1];
  expect(dot(cross(sub(mesh.vertices[fin[1]]!, mesh.vertices[fin[0]]!), sub(mesh.vertices[fin[2]]!, mesh.vertices[fin[0]]!)), UP) !== 0, 'the third triangle on the seam is not degenerate').toBe(true);
  mesh.triangles.push(facing(mesh.vertices, fin, UP));
  return mesh;
}

export const meshShape = (m: Mesh, extra: JsonObject = {}): JsonObject => ({ kind: 'mesh', vertices: m.vertices, triangles: m.triangles, ...extra });

export interface Slider { id: string; shape: 'ball' | 'cube'; ccd: boolean; z: number }
export const SLIDERS: Slider[] = [
  { id: 'ball_discrete', shape: 'ball', ccd: false, z: -4.5 },
  { id: 'ball_ccd', shape: 'ball', ccd: true, z: -1.5 },
  { id: 'cube_discrete', shape: 'cube', ccd: false, z: 1.5 },
  { id: 'cube_ccd', shape: 'cube', ccd: true, z: 4.5 },
];
export const restHeight = (s: Slider): number => (s.shape === 'ball' ? SPHERE_RADIUS : CUBE_HALF);

export function slidingWorld(ground: JsonObject, startX: number): JsonObject {
  const bodies: JsonObject = { ground: { kind: 'static', shapes: [{ shape: 'ground', contact_material: 'ice' }] } };
  for (const s of SLIDERS) {
    bodies[s.id] = {
      kind: 'dynamic',
      shapes: [{ shape: s.shape, contact_material: 'ice' }],
      pose: { pos: [startX, restHeight(s), s.z] },
      velocity: { linear: [SPEED, 0, 0] },
      ccd: s.ccd,
      sleep: false,
    };
  }
  return {
    kind: 'physics.world@1',
    dimensions: 3,
    step_rate: 120,
    substeps: 4,
    seed: 4037,
    mode: 'dynamic',
    capacity: { bodies: 8, shapes: 8, joints: 0, contacts: 256, particles: 0 },
    backend: { name: BACKEND, version: `=${PIN}` },
    contact_materials: { ice: { friction: 0, restitution: 0, density: 500 } },
    shapes: { ground, ball: { kind: 'sphere', radius: SPHERE_RADIUS }, cube: { kind: 'box', half: [CUBE_HALF, CUBE_HALF, CUBE_HALF] } },
    bodies,
  };
}

export function stepHashesOf(reply: JsonObject, what: string): string[] {
  expect(reply['ok'], `${what} is baked: ${show(reply)}`).toBe(true);
  return arr(reply['step_hashes'], `${what}: step_hashes`).map((h, i) => {
    expect(typeof h, `${what}: step_hashes[${i}] is a string`).toBe('string');
    return h as string;
  });
}

export const activeEdgesCall =(w: JsonObject): JsonObject => ({ call: 'active_edges', world: w });
export const bakeCall = (w: JsonObject): JsonObject => ({ call: 'bake', world: w, steps: STEPS, read: SLIDERS.map((s) => s.id) });

export interface Edge { a: Vec3; b: Vec3; faces: number; angle: number; active: boolean }
export interface ShapeEdges { edges: Edge[]; hash: string }

export function shapeEdgesOf(reply: JsonObject, shape: string, what: string): ShapeEdges {
  expect(reply['ok'], `${what}: active_edges answers ok: ${show(reply)}`).toBe(true);
  const entry = obj(obj(reply['shapes'], `${what}: shapes`)[shape], `${what}: shapes.${shape}`);
  const edges = arr(entry['edges'], `${what}: shapes.${shape}.edges`).map((v, i) => {
    const e = obj(v, `${what}: edges[${i}]`);
    expect(typeof e['active'], `${what}: edges[${i}].active is a bool`).toBe('boolean');
    return {
      a: vec(e['a'], 3, `${what}: edges[${i}].a`) as Vec3,
      b: vec(e['b'], 3, `${what}: edges[${i}].b`) as Vec3,
      faces: num(e['faces'], `${what}: edges[${i}].faces`),
      angle: num(e['angle_deg'], `${what}: edges[${i}].angle_deg`),
      active: e['active'] === true,
    };
  });
  const hash = entry['hash'];
  expect(typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash), `${what}: shapes.${shape}.hash is 64 hex: ${show(hash as JsonValue)}`).toBe(true);
  return { edges, hash: hash as string };
}

const f32 = (x: number): number => Math.fround(x);
const samePoint = (p: Vec3, q: Vec3): boolean => p.every((x, i) => x === f32(q[i]!));

export function edgeAt(edges: Edge[], [a, b]: [Vec3, Vec3], what: string): Edge {
  const found = edges.filter((e) => samePoint(e.a, a) && samePoint(e.b, b));
  expect(found.length, `${what}: the edge ${show(a)}–${show(b)} is listed exactly once (edges: ${show(edges as unknown as JsonValue)})`).toBe(1);
  return found[0]!;
}

export function hashOfEdges(edges: Edge[]): string {
  const bytes = Buffer.alloc(edges.length * 25);
  edges.forEach((e, i) => {
    [...e.a, ...e.b].forEach((x, k) => bytes.writeFloatLE(x, i * 25 + 4 * k));
    bytes.writeUInt8(e.active ? 1 : 0, i * 25 + 24);
  });
  return createHash('sha256').update(bytes).digest('hex');
}

function rotate([x, y, z, w]: number[], v: Vec3): Vec3 {
  const q: Vec3 = [x!, y!, z!];
  const t = cross(q, v).map((c) => 2 * c) as Vec3;
  const u = cross(q, t);
  return [v[0] + w! * t[0] + u[0], v[1] + w! * t[1] + u[1], v[2] + w! * t[2] + u[2]];
}
const unrotate = (rot: number[], v: Vec3): Vec3 => rotate([-rot[0]!, -rot[1]!, -rot[2]!, rot[3]!], v);

const pointDepth = (x: number, y: number, h: number): number => Math.max(-y, x >= 0 && y <= h ? Math.min(x, h - y) : 0);

export function depthIntoGround(s: Slider, pos: Vec3, rot: number[], h: number): number {
  if (s.shape === 'ball') {
    const clear = Math.min(Math.max(0, pos[1]), Math.hypot(Math.max(0, -pos[0]), Math.max(0, pos[1] - h)));
    return SPHERE_RADIUS - clear;
  }
  let depth = 0;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const r = rotate(rot, [sx * CUBE_HALF, sy * CUBE_HALF, sz * CUBE_HALF]);
    depth = Math.max(depth, pointDepth(pos[0] + r[0], pos[1] + r[1], h));
  }
  if (h > 0) {
    const local = unrotate(rot, [0 - pos[0], h - pos[1], 0]);
    const inside = Math.min(CUBE_HALF - Math.abs(local[0]), CUBE_HALF - Math.abs(local[1]));
    depth = Math.max(depth, inside);
  }
  return depth;
}
