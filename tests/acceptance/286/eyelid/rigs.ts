import { GlbWriter, axisAngle, quatMultiply, readGlb, type Glb, type Matrix } from '../../1988/glb.ts';
import {
  IDENTITY, applyPoint, boxVerts, channelsOf, cross, dot3, invertAffine, palettes, quat, sampleChannel, skinOf, skinned, sub, translate, trs, worldsAt,
  type Skin, type V3, type Vert,
} from '../../526/evaluation/rig.ts';

export type { V3 };

export const EYE = 'eye';
export const HEAD_AT: V3 = [0, -0.03, -0.02];
export const BALL: V3 = [0.03, 0.05, 0.06];
export const RADII: V3 = [0.012, 0.01, 0.011];
export const LID_SCALE = 1.1;
export const TURN = 40;
export const TILT = 20;
export const BLINK_TIMES = [0, 1, 2, 3, 4];
export const BLINK_CLOSURES = [0, 0.5, 1, 0.5, 0];
export const CLOSED_DEGREES = 90;
const BALL_RINGS = 24;
const BALL_SEGMENTS = 32;
const LID_ROWS = 10;
const LID_SEGMENTS = 32;
const LID_REACH = 55;

const add = (a: readonly number[], b: readonly number[]): V3 => [a[0]! + b[0]!, a[1]! + b[1]!, a[2]! + b[2]!];
const times = (a: readonly number[], b: readonly number[]): V3 => [a[0]! * b[0]!, a[1]! * b[1]!, a[2]! * b[2]!];
const over = (a: readonly number[], b: readonly number[]): V3 => [a[0]! / b[0]!, a[1]! / b[1]!, a[2]! / b[2]!];
const scaled = (a: readonly number[], s: number): V3 => [a[0]! * s, a[1]! * s, a[2]! * s];
const unitOf = (a: readonly number[]): V3 => scaled(a, 1 / Math.hypot(a[0]!, a[1]!, a[2]!));
const rad = (deg: number): number => (deg * Math.PI) / 180;
const linear = (m: Matrix, v: readonly number[]): V3 => [0, 1, 2].map((r) => m[r]! * v[0]! + m[4 + r]! * v[1]! + m[8 + r]! * v[2]!) as V3;
const onSphere = (polar: number, around: number): V3 => [Math.sin(polar) * Math.sin(around), Math.cos(polar), Math.sin(polar) * Math.cos(around)];

interface EyeVert { p: V3; n: V3; c: V3; lid: number; out: V3 }

function capDirs(rows: number, segments: number, reach: number, closed: boolean): V3[] {
  const dirs: V3[] = [[0, 1, 0]];
  for (let i = 1; i <= rows; i++) for (let j = 0; j < segments; j++) dirs.push(onSphere((reach * i) / rows, (2 * Math.PI * j) / segments));
  if (closed) dirs.push([0, -1, 0]);
  return dirs;
}
function capTris(rows: number, segments: number, closed: boolean): number[] {
  const ring = (i: number, j: number): number => 1 + (i - 1) * segments + (j % segments);
  const tris: number[] = [];
  for (let j = 0; j < segments; j++) {
    tris.push(0, ring(1, j), ring(1, j + 1));
    for (let i = 1; i < rows; i++) tris.push(ring(i, j), ring(i + 1, j), ring(i, j + 1), ring(i, j + 1), ring(i + 1, j), ring(i + 1, j + 1));
    if (closed) tris.push(ring(rows, j), 1 + rows * segments, ring(rows, j + 1));
  }
  return tris;
}
function outward(verts: EyeVert[], tris: number[]): number[] {
  const out: number[] = [];
  for (let k = 0; k < tris.length; k += 3) {
    const [a, b, c] = [tris[k]!, tris[k + 1]!, tris[k + 2]!];
    const n = cross(sub(verts[b]!.p, verts[a]!.p), sub(verts[c]!.p, verts[a]!.p));
    out.push(...(dot3(n, add(add(verts[a]!.out, verts[b]!.out), verts[c]!.out)) >= 0 ? [a, b, c] : [a, c, b]));
  }
  return out;
}

const SCLERA: V3 = [0.92, 0.92, 0.88];
const IRIS: V3 = [0.18, 0.36, 0.5];
const PUPIL: V3 = [0.02, 0.02, 0.02];
const LID_SKIN: V3 = [0.86, 0.62, 0.5];
const LASH: V3 = [0.16, 0.09, 0.06];

export const headPose = (): [number, number, number, number] => quatMultiply(axisAngle('Y', TURN), axisAngle('Z', TILT));

export interface Eyelid { glb: Buffer; g: Glb; skin: Skin; lid: number[]; top: number; lidVertices: number[] }
export function eyelid(): Eyelid {
  const ball: EyeVert[] = capDirs(BALL_RINGS - 1, BALL_SEGMENTS, (Math.PI * (BALL_RINGS - 1)) / BALL_RINGS, true).map((d) => ({
    p: add(BALL, times(RADII, d)), n: unitOf(over(d, RADII)), c: d[2] > 0.96 ? PUPIL : d[2] > 0.86 ? IRIS : SCLERA, lid: 0, out: d,
  }));
  const lidDirs = capDirs(LID_ROWS, LID_SEGMENTS, rad(LID_REACH), false);
  const lid: EyeVert[] = lidDirs.map((d, k) => ({
    p: add(BALL, scaled(times(RADII, d), LID_SCALE)), n: unitOf(over(d, RADII)), c: k > lidDirs.length - LID_SEGMENTS - 1 ? LASH : LID_SKIN, lid: 1, out: d,
  }));
  const verts = [...ball, ...lid];
  const tris = [...outward(ball, capTris(BALL_RINGS - 1, BALL_SEGMENTS, true)), ...outward(lid, capTris(LID_ROWS, LID_SEGMENTS, false)).map((i) => i + ball.length)];
  const w = new GlbWriter();
  const attributes = {
    POSITION: w.accessor(verts.map((v) => v.p), 'VEC3', 5126, true),
    NORMAL: w.accessor(verts.map((v) => v.n), 'VEC3'),
    COLOR_0: w.accessor(verts.map((v) => v.c), 'VEC3'),
    JOINTS_0: w.accessor(verts.map(() => [0, 0, 0, 0]), 'VEC4', 5121),
    WEIGHTS_0: w.accessor(verts.map(() => [1, 0, 0, 0]), 'VEC4'),
    _lid: w.accessor(verts.map((v) => [v.lid]), 'SCALAR'),
  };
  const indices = w.accessor(tris.map((i) => [i]), 'SCALAR', 5125);
  w.json.nodes = [
    { name: 'head', translation: HEAD_AT, children: [1] },
    { name: 'lid_ctl', translation: sub(BALL, HEAD_AT) },
    { name: EYE, mesh: 0, skin: 0 },
  ];
  w.json.scenes = [{ nodes: [0, 2] }];
  w.json.materials = [{ name: 'eyeball and lid', doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.45 } }];
  w.json.meshes = [{ name: EYE, primitives: [{ attributes, indices, material: 0, mode: 4 }] }];
  w.json.skins = [{ name: EYE, joints: [0, 1], skeleton: 0, inverseBindMatrices: w.accessor([invertAffine(translate(HEAD_AT)), invertAffine(translate(BALL))], 'MAT4') }];
  const input = w.accessor(BLINK_TIMES.map((t) => [t]), 'SCALAR', 5126, true);
  const head = w.accessor(BLINK_TIMES.map(() => headPose()), 'VEC4');
  const close = w.accessor(BLINK_CLOSURES.map((c) => quat([1, 0, 0], c * CLOSED_DEGREES)), 'VEC4');
  w.json.animations = [{
    name: 'blink',
    samplers: [{ input, output: head, interpolation: 'LINEAR' }, { input, output: close, interpolation: 'LINEAR' }],
    channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }, { sampler: 1, target: { node: 1, path: 'rotation' } }],
  }];
  w.json.asset.generator = 'deepbuild acceptance 286 eyelid: an ellipsoid eyeball under a lid patch';
  const glb = w.bytes();
  const g = readGlb(glb);
  const lidVertices = verts.flatMap((v, k) => (v.lid > 0 ? [k] : []));
  return { glb, g, skin: skinOf(g), lid: verts.map((v) => v.lid), top: ball.length, lidVertices };
}

export interface EyelidPose { ball: Matrix; positions: V3[]; normals: V3[] }
export function eyelidAt(e: Eyelid, t: number): EyelidPose {
  const clip = channelsOf(e.g, 'blink');
  const ball = palettes(e.skin, worldsAt(e.g, clip, t), IDENTITY)[0]!;
  const turn = trs([0, 0, 0], sampleChannel(clip.find((c) => c.node === 1 && c.path === 'rotation')!, t), [1, 1, 1]);
  const positions: V3[] = [];
  const normals: V3[] = [];
  e.skin.positions.forEach((p, v) => {
    const n = e.skin.normals[v]!;
    const moved = e.lid[v]! > 0;
    const bp = moved ? add(BALL, times(RADII, linear(turn, over(sub(p, BALL), RADII)))) : (p as V3);
    const bn = moved ? unitOf(over(linear(turn, times(RADII, n)), RADII)) : (n as V3);
    positions.push(applyPoint(ball, bp));
    normals.push(unitOf(linear(ball, bn)));
  });
  return { ball, positions, normals };
}
export const ballSpace = (ball: Matrix, world: readonly number[]): V3 => over(sub(applyPoint(invertAffine(ball), world), BALL), RADII);

export const ARM = 'arm';
export const ELBOW: V3 = [0.3, 0, 0];
export const WRIST_X = 0.56;
export const DISC_AT: V3 = [0.45, 0, 0.025];
export const DISC_RADIUS = 0.02;
export const BEND_TIMES = [0, 1, 2];
export const BENDS = [0, 45, 90];
const GRID = 0.005;
const FORE_HALF: V3 = [0, 0.03, 0.025];

export interface Forearm { glb: Buffer; g: Glb; skin: Skin; front: number[] }
export function forearm(): Forearm {
  const upper = boxVerts([0, -0.03, -0.03], [ELBOW[0], 0.03, 0.03], () => [['upper', 1]]);
  const fore = boxVerts([ELBOW[0], -FORE_HALF[1], -FORE_HALF[2]], [WRIST_X, FORE_HALF[1], FORE_HALF[2]], () => [['fore', 1]]);
  const sides = [0, 1, 2, 3, 5];
  const verts: Vert[] = [...upper.verts];
  const tris: number[] = [...upper.tris];
  for (const f of sides) {
    const base = verts.length;
    verts.push(...fore.verts.slice(4 * f, 4 * f + 4));
    tris.push(...fore.tris.slice(6 * f, 6 * f + 6).map((i) => i - 4 * f + base));
  }
  const cols = Math.round((WRIST_X - ELBOW[0]) / GRID) + 1;
  const rows = Math.round((2 * FORE_HALF[1]) / GRID) + 1;
  const first = verts.length;
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) verts.push({ p: [ELBOW[0] + j * GRID, -FORE_HALF[1] + i * GRID, FORE_HALF[2]], n: [0, 0, 1], w: [['fore', 1]] });
  const at = (i: number, j: number): number => first + i * cols + j;
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) tris.push(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i + 1, j));
  const slot: Record<string, number> = { upper: 0, fore: 1 };
  const w = new GlbWriter();
  const attributes = {
    POSITION: w.accessor(verts.map((v) => v.p), 'VEC3', 5126, true),
    NORMAL: w.accessor(verts.map((v) => v.n), 'VEC3'),
    JOINTS_0: w.accessor(verts.map((v) => [slot[v.w[0]![0]]!, 0, 0, 0]), 'VEC4', 5121),
    WEIGHTS_0: w.accessor(verts.map(() => [1, 0, 0, 0]), 'VEC4'),
  };
  const indices = w.accessor(tris.map((i) => [i]), 'SCALAR', 5125);
  w.json.nodes = [{ name: 'upper', children: [1] }, { name: 'fore', translation: ELBOW }, { name: ARM, mesh: 0, skin: 0 }];
  w.json.scenes = [{ nodes: [0, 2] }];
  w.json.materials = [{ name: 'arm', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.7 } }];
  w.json.meshes = [{ name: ARM, primitives: [{ attributes, indices, material: 0, mode: 4 }] }];
  w.json.skins = [{ name: ARM, joints: [0, 1], skeleton: 0, inverseBindMatrices: w.accessor([IDENTITY, invertAffine(translate(ELBOW))], 'MAT4') }];
  const input = w.accessor(BEND_TIMES.map((t) => [t]), 'SCALAR', 5126, true);
  w.json.animations = [{ name: 'bend', samplers: [{ input, output: w.accessor(BENDS.map((d) => quat([0, 0, 1], d)), 'VEC4'), interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: 1, path: 'rotation' } }] }];
  w.json.asset.generator = 'deepbuild acceptance 286 eyelid: a forearm that bends at the elbow';
  const glb = w.bytes();
  const g = readGlb(glb);
  return { glb, g, skin: skinOf(g), front: Array.from({ length: rows * cols }, (_, k) => first + k) };
}
export const forearmAt = (f: Forearm, t: number): V3[] => skinned(f.skin, palettes(f.skin, worldsAt(f.g, channelsOf(f.g, 'bend'), t), IDENTITY));
export const discDistance = (f: Forearm, v: number): number => Math.hypot(...sub(f.skin.positions[v]!, DISC_AT));
