import { GlbWriter, axisAngle, type Vec3 } from '../1988/glb.ts';

export const SCALP = 'scalp';
export const HAIR = 'hair';
export const TURN = 'turn';
const TURN_DEGREES = 90;
const TURN_SECONDS = 0.5;
const HELD_UNTIL_SECONDS = 2;
const NECK: Vec3 = [0, 1.45, 0];
const CENTER: Vec3 = [0, 1.6, 0];
const RADIUS = 0.1;
const ROWS = 15;
const SEGMENTS = 24;
const STRANDS = 48;
const POINTS = 8;
const LENGTH = 0.06;

export interface Root { triangle: number; corners: [number, number, number]; weights: [number, number, number] }
export interface Head { glb: Buffer; roots: Root[] }

const f32 = (v: number[]): Vec3 => v.map((x) => Math.fround(x)) as Vec3;
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const latitudeOf = (row: number): number => -60 + 10 * row;
const headShare = (degrees: number): number => Math.min(1, Math.max(0, (degrees + 60) / 120));

export const placeOn = (corners: Vec3[], weights: readonly number[]): Vec3 =>
  [0, 1, 2].map((c) => corners.reduce((s, p, i) => s + weights[i]! * p[c]!, 0)) as Vec3;

function scalpMesh(): { positions: Vec3[]; normals: Vec3[]; joints: number[][]; weights: number[][]; triangles: [number, number, number][] } {
  const positions: Vec3[] = []; const normals: Vec3[] = []; const joints: number[][] = []; const weights: number[][] = [];
  for (let row = 0; row < ROWS; row++) for (let seg = 0; seg < SEGMENTS; seg++) {
    const phi = (latitudeOf(row) * Math.PI) / 180; const theta = (seg * 2 * Math.PI) / SEGMENTS;
    const n: Vec3 = [Math.cos(phi) * Math.sin(theta), Math.sin(phi), Math.cos(phi) * Math.cos(theta)];
    positions.push(f32([0, 1, 2].map((c) => CENTER[c]! + RADIUS * n[c]!)));
    normals.push(n);
    const w = headShare(latitudeOf(row));
    joints.push([0, 1, 0, 0]); weights.push([1 - w, w, 0, 0]);
  }
  const triangles: [number, number, number][] = [];
  for (let row = 0; row + 1 < ROWS; row++) for (let seg = 0; seg < SEGMENTS; seg++) {
    const a = row * SEGMENTS + seg; const b = row * SEGMENTS + ((seg + 1) % SEGMENTS);
    triangles.push([a, b, b + SEGMENTS], [a, b + SEGMENTS, a + SEGMENTS]);
  }
  return { positions, normals, joints, weights, triangles };
}

function rootsOn(triangles: [number, number, number][]): Root[] {
  return Array.from({ length: STRANDS }, (_, k) => {
    const row = 6 + (k % 4); const seg = 2 * Math.floor(k / 4); const half = (k + Math.floor(k / 4)) % 2;
    const triangle = (row * SEGMENTS + seg) * 2 + half;
    const b0 = 0.2 + 0.05 * (k % 4); const b1 = 0.25 + 0.05 * (k % 3);
    return { triangle, corners: triangles[triangle]!, weights: [b0, b1, 1 - b0 - b1] };
  });
}

function strandPoints(corners: Vec3[], weights: readonly number[]): Vec3[] {
  const root = placeOn(corners, weights);
  const out = unit(cross(sub(corners[1]!, corners[0]!), sub(corners[2]!, corners[0]!)));
  return Array.from({ length: POINTS }, (_, i) => {
    const s = i / (POINTS - 1);
    return f32([0, 1, 2].map((c) => root[c]! + LENGTH * s * out[c]! - (c === 1 ? 0.02 * s * s : 0)));
  });
}

export function turningHead(o: { hair: boolean }): Head {
  const w = new GlbWriter();
  const scalp = scalpMesh();
  const roots = rootsOn(scalp.triangles);
  const scalpPrimitive = {
    attributes: {
      POSITION: w.accessor(scalp.positions, 'VEC3', 5126, true), NORMAL: w.accessor(scalp.normals, 'VEC3'),
      JOINTS_0: w.accessor(scalp.joints, 'VEC4', 5123), WEIGHTS_0: w.accessor(scalp.weights, 'VEC4'),
    },
    indices: w.accessor(scalp.triangles.flat().map((i) => [i]), 'SCALAR', 5125), mode: 4, material: 0,
  };
  const strandPrimitives = roots.map((r) => ({
    attributes: { POSITION: w.accessor(strandPoints(r.corners.map((v) => scalp.positions[v]!), r.weights), 'VEC3', 5126, true) }, mode: 3, material: 1,
  }));
  const ibm = w.accessor([NECK, CENTER].map((j) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -j[0], -j[1], -j[2], 1]), 'MAT4');
  w.json.nodes = [
    { name: 'neck', translation: NECK, children: [1] },
    { name: 'head', translation: sub(CENTER, NECK) },
    { name: SCALP, mesh: 0, skin: 0 },
    ...(o.hair ? [{ name: HAIR, mesh: 1 }] : []),
  ];
  w.json.scenes = [{ nodes: o.hair ? [0, 2, 3] : [0, 2] }];
  w.json.meshes = [{ name: SCALP, primitives: [scalpPrimitive] }, ...(o.hair ? [{ name: HAIR, primitives: strandPrimitives }] : [])];
  w.json.materials = [
    { name: 'skin', pbrMetallicRoughness: { baseColorFactor: [0.8, 0.62, 0.52, 1], metallicFactor: 0, roughnessFactor: 0.6 } },
    { name: 'hair', pbrMetallicRoughness: { baseColorFactor: [0.22, 0.13, 0.07, 1], metallicFactor: 0, roughnessFactor: 0.4 } },
  ];
  w.json.skins = [{ name: SCALP, joints: [0, 1], inverseBindMatrices: ibm, skeleton: 0 }];
  const input = w.accessor([[0], [TURN_SECONDS], [HELD_UNTIL_SECONDS]], 'SCALAR', 5126, true);
  const turned = axisAngle('Y', TURN_DEGREES);
  w.json.animations = [{
    name: TURN,
    samplers: [{ input, output: w.accessor([[0, 0, 0, 1], turned, turned], 'VEC4'), interpolation: 'LINEAR' }],
    channels: [{ sampler: 0, target: { node: 1, path: 'rotation' } }],
  }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 482: a skinned head turning 90 degrees in 0.5 s, with strands on its scalp' };
  return { glb: w.bytes(), roots };
}
