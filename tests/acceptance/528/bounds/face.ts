import { GlbWriter, readAccessor, readGlb, type Glb, type Matrix } from '../../1988/glb.ts';
import {
  applyPoint, boneBoxes, boundsFrom, boxVerts, channelsOf, cross, dot3, invertAffine, palettes, quat, skinOf, skinned, sub, translate, worldsAt,
  IDENTITY, type Q, type Skin, type V3,
} from '../../526/evaluation/rig.ts';

export const TARGETS = ['jaw', 'blink', 'smile', 'mouth_open', 'mouth_round', 'mouth_wide'] as const;
export type Target = (typeof TARGETS)[number];
type Bone = 'head' | 'jaw';
interface FaceVert { p: V3; c: V3; w: [Bone, number][]; d: Partial<Record<Target, V3>>; out: V3 }
interface Part { verts: FaceVert[]; tris: number[]; n?: V3[] }

const CENTER: V3 = [0, 1.66, 0];
const RADII: V3 = [0.075, 0.105, 0.09];
const SHEAR = 0.4;
export const CHIN_DROP = 0.03;
export const LID_OPEN = 0.1;
const HEAD_AT: V3 = [0, 1.56, -0.02];
const JAW_AT: V3 = [0, 1.625, -0.035];

const SKIN: V3 = [0.86, 0.64, 0.52];
const LID: V3 = [0.8, 0.57, 0.46];
const LASH: V3 = [0.16, 0.09, 0.06];
const HAIR: V3 = [0.17, 0.1, 0.06];
const NOSE: V3 = [0.87, 0.6, 0.5];
const LIP: V3 = [0.64, 0.25, 0.25];
const MOUTH: V3 = [0.24, 0.05, 0.06];
const TEETH: V3 = [0.93, 0.92, 0.88];
const WHITE: V3 = [0.93, 0.93, 0.9];
const IRIS: V3 = [0.25, 0.15, 0.07];
const PUPIL: V3 = [0.02, 0.02, 0.02];
const WOOD: V3 = [0.58, 0.4, 0.23];

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const ramp = (from: number, to: number, x: number): number => { const t = clamp01((x - from) / (to - from)); return t * t * (3 - 2 * t); };
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const unitOr = (a: V3, fallback: V3): V3 => { const l = Math.hypot(...a); return l > 0 ? scale(a, 1 / l) : fallback; };
const rad = (deg: number): number => (deg * Math.PI) / 180;
const onSphere = (v: number, u: number): V3 => [Math.sin(v) * Math.sin(u), Math.cos(v), Math.sin(v) * Math.cos(u)];

const jawness = (p: V3): number => ramp(1.603, 1.589, p[1]) * ramp(-0.03, 0.03, p[2]);
const skinWeights = (p: V3): [Bone, number][] => {
  const j = jawness(p);
  return j >= 1 ? [['jaw', 1]] : j <= 0 ? [['head', 1]] : [['jaw', j], ['head', 1 - j]];
};
const jawDelta = (p: V3): V3 => [0, -CHIN_DROP * jawness(p), 0];
const surfaceZ = (x: number, y: number): number =>
  CENTER[2] + RADII[2] * Math.sqrt(Math.max(0, 1 - ((x - CENTER[0]) / RADII[0]) ** 2 - ((y - CENTER[1]) / RADII[1]) ** 2)) + SHEAR * Math.max(0, CENTER[1] - y);

function faceVert(p: V3, c: V3, out: V3, d: Partial<Record<Target, V3>> = {}): FaceVert {
  return { p, c, w: skinWeights(p), d: { jaw: jawDelta(p), ...d }, out };
}

function sphereTris(rings: number, segments: number): number[] {
  const ring = (i: number, j: number): number => 1 + (i - 1) * segments + (j % segments);
  const bottom = 1 + (rings - 1) * segments;
  const tris: number[] = [];
  for (let j = 0; j < segments; j++) {
    tris.push(0, ring(1, j), ring(1, j + 1));
    for (let i = 1; i < rings - 1; i++) tris.push(ring(i, j), ring(i + 1, j), ring(i, j + 1), ring(i, j + 1), ring(i + 1, j), ring(i + 1, j + 1));
    tris.push(ring(rings - 1, j), bottom, ring(rings - 1, j + 1));
  }
  return tris;
}
function sphereDirs(rings: number, segments: number): V3[] {
  const dirs: V3[] = [[0, 1, 0]];
  for (let i = 1; i < rings; i++) for (let j = 0; j < segments; j++) dirs.push(onSphere((Math.PI * i) / rings, (2 * Math.PI * j) / segments));
  dirs.push([0, -1, 0]);
  return dirs;
}
function gridTris(rows: number, cols: number, wrapCols: boolean): number[] {
  const at = (i: number, j: number): number => i * cols + (j % cols);
  const tris: number[] = [];
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < (wrapCols ? cols : cols - 1); j++) tris.push(at(i, j), at(i + 1, j), at(i, j + 1), at(i, j + 1), at(i + 1, j), at(i + 1, j + 1));
  return tris;
}

function headPart(): Part {
  const dirs = sphereDirs(22, 32);
  const verts = dirs.map((d) => {
    const y = CENTER[1] + RADII[1] * d[1];
    const p: V3 = [CENTER[0] + RADII[0] * d[0], y, CENTER[2] + RADII[2] * d[2] + SHEAR * Math.max(0, CENTER[1] - y)];
    const hair = d[1] > 0.55 + 0.25 * d[2] || (d[2] < -0.45 && d[1] > -0.35);
    return faceVert(p, hair ? HAIR : SKIN, [d[0] / RADII[0], d[1] / RADII[1], d[2] / RADII[2]]);
  });
  return { verts, tris: sphereTris(22, 32) };
}

function eyePart(x: number): Part {
  const c: V3 = [x, 1.685, 0.072];
  const verts = sphereDirs(10, 16).map((d) => faceVert(add(c, scale(d, 0.012)), d[2] > 0.95 ? PUPIL : d[2] > 0.84 ? IRIS : WHITE, d));
  return { verts, tris: sphereTris(10, 16) };
}

function lidPart(x: number): Part {
  const c: V3 = [x, 1.685, 0.072];
  const rows = 9, cols = 17;
  const verts: FaceVert[] = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const s = i / (rows - 1);
    const u = rad(-110 + (220 * j) / (cols - 1));
    const open = onSphere(rad(5 + 75 * s), u);
    const closed = onSphere(rad(5 + 160 * s), u);
    const p = add(c, scale(open, 0.0168));
    verts.push(faceVert(p, i === rows - 1 ? LASH : LID, open, { blink: sub(add(c, scale(closed, 0.0168)), p) }));
  }
  return { verts, tris: gridTris(rows, cols, false) };
}

function boxPart(lo: V3, hi: V3, color: V3): Part {
  const b = boxVerts(lo, hi, () => [['head', 1]]);
  return { verts: b.verts.map((v) => faceVert(v.p, color, v.n)), tris: b.tris, n: b.verts.map((v) => v.n) };
}

const MOUTH_Y = 1.604;
const MOUTH_A = 0.021;
const MOUTH_B = 0.0055;
interface MouthShape { smile: V3; mouth_open: V3; mouth_round: V3; mouth_wide: V3 }
function mouthShapes(phi: number): MouthShape {
  const k = Math.abs(Math.cos(phi)) ** 4;
  const side = Math.sign(Math.cos(phi));
  const lower = Math.max(0, -Math.sin(phi));
  const upper = Math.max(0, Math.sin(phi));
  const x = MOUTH_A * Math.cos(phi);
  return {
    smile: [side * 0.004 * k, 0.007 * k, -0.002 * k],
    mouth_open: [0, -0.013 * lower ** 0.7 + 0.003 * upper, 0],
    mouth_round: [-0.45 * x, 0.003 * Math.sin(phi), 0.007],
    mouth_wide: [0.25 * x, -0.002 * Math.sin(phi), 0],
  };
}

function lipsPart(): Part {
  const around = 28, tube = 8, r = 0.0042;
  const verts: FaceVert[] = [];
  for (let i = 0; i < around; i++) {
    const phi = (2 * Math.PI * i) / around;
    const x = MOUTH_A * Math.cos(phi), y = MOUTH_Y + MOUTH_B * Math.sin(phi);
    const q: V3 = [x, y, surfaceZ(x, y) - 0.001];
    const inPlane = unitOr([Math.cos(phi) / MOUTH_A, Math.sin(phi) / MOUTH_B, 0], [1, 0, 0]);
    const shapes = mouthShapes(phi);
    for (let j = 0; j < tube; j++) {
      const psi = (2 * Math.PI * j) / tube;
      const off = add(scale(inPlane, r * Math.cos(psi)), [0, 0, r * Math.sin(psi)]);
      verts.push(faceVert(add(q, off), LIP, off, { ...shapes }));
    }
  }
  const tris: number[] = [];
  const at = (i: number, j: number): number => (i % around) * tube + (j % tube);
  for (let i = 0; i < around; i++) for (let j = 0; j < tube; j++) tris.push(at(i, j), at(i + 1, j), at(i, j + 1), at(i, j + 1), at(i + 1, j), at(i + 1, j + 1));
  return { verts, tris };
}

function cavityPart(): Part {
  const around = 28;
  const middle: MouthShape = { smile: [0, 0, 0], mouth_open: [0, -0.006, 0], mouth_round: [0, 0, 0.006], mouth_wide: [0, 0, 0] };
  const onFace = (x: number, y: number): V3 => [x, y, surfaceZ(x, y) + 0.0012];
  const verts: FaceVert[] = [faceVert(onFace(0, MOUTH_Y), MOUTH, [0, 0, 1], { ...middle })];
  for (const f of [0.5, 1]) for (let i = 0; i < around; i++) {
    const phi = (2 * Math.PI * i) / around;
    const edge = mouthShapes(phi);
    const shapes = Object.fromEntries((Object.keys(middle) as (keyof MouthShape)[]).map((k) => [k, add(scale(middle[k], 1 - f), scale(edge[k], f))]));
    verts.push(faceVert(onFace(f * MOUTH_A * Math.cos(phi), MOUTH_Y + f * MOUTH_B * Math.sin(phi)), MOUTH, [0, 0, 1], shapes));
  }
  const ring = (r: number, i: number): number => 1 + r * around + (i % around);
  const tris: number[] = [];
  for (let i = 0; i < around; i++) tris.push(0, ring(0, i), ring(0, i + 1), ring(0, i), ring(1, i), ring(0, i + 1), ring(0, i + 1), ring(1, i), ring(1, i + 1));
  return { verts, tris };
}

function orient(verts: FaceVert[], tris: number[]): number[] {
  const out: number[] = [];
  for (let k = 0; k < tris.length; k += 3) {
    const [a, b, c] = [tris[k]!, tris[k + 1]!, tris[k + 2]!];
    const n = cross(sub(verts[b]!.p, verts[a]!.p), sub(verts[c]!.p, verts[a]!.p));
    const outward = add(add(verts[a]!.out, verts[b]!.out), verts[c]!.out);
    out.push(...(dot3(n, outward) >= 0 ? [a, b, c] : [a, c, b]));
  }
  return out;
}
function smoothNormals(verts: FaceVert[], tris: number[]): V3[] {
  const sum = verts.map((): V3 => [0, 0, 0]);
  for (let k = 0; k < tris.length; k += 3) {
    const [a, b, c] = [tris[k]!, tris[k + 1]!, tris[k + 2]!];
    const n = cross(sub(verts[b]!.p, verts[a]!.p), sub(verts[c]!.p, verts[a]!.p));
    for (const v of [a, b, c]) sum[v] = add(sum[v]!, n);
  }
  return sum.map((n, v) => unitOr(n, unitOr(verts[v]!.out, [0, 0, 1])));
}

interface Built { verts: FaceVert[]; normals: V3[]; tris: number[] }
function assemble(parts: Part[]): Built {
  const out: Built = { verts: [], normals: [], tris: [] };
  for (const part of parts) {
    const base = out.verts.length;
    const tris = orient(part.verts, part.tris);
    out.normals.push(...(part.n ?? smoothNormals(part.verts, tris)));
    out.verts.push(...part.verts);
    out.tris.push(...tris.map((i) => i + base));
  }
  return out;
}

function faceParts(): Part[] {
  const mouthZ = surfaceZ(0, MOUTH_Y);
  return [
    headPart(), eyePart(-0.03), eyePart(0.03), lidPart(-0.03), lidPart(0.03),
    boxPart([-0.044, 1.704, 0.071], [-0.016, 1.709, 0.077], HAIR), boxPart([0.016, 1.704, 0.071], [0.044, 1.709, 0.077], HAIR),
    boxPart([-0.008, 1.632, 0.088], [0.008, 1.662, 0.104], NOSE),
    boxPart([-0.011, 1.6055, mouthZ + 0.0004], [0.011, 1.61, mouthZ + 0.0022], TEETH),
    lipsPart(), cavityPart(),
  ];
}

const yawPitch = (yaw: number, pitch: number): Q => {
  const a = quat([0, 1, 0], yaw), b = quat([1, 0, 0], pitch);
  return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
};

export const TALK_TIMES = [0, 1, 2, 3, 4];
export const IDLE_TIMES = [0, 1.9, 2, 2.15, 4];
export const IDLE_BLINK = [0, 0, 1, 0, 0];

export function faceGlb(): Buffer {
  const { verts, normals, tris } = assemble(faceParts());
  const w = new GlbWriter();
  const slot: Record<Bone, number> = { head: 0, jaw: 1 };
  const attributes = {
    POSITION: w.accessor(verts.map((v) => v.p), 'VEC3', 5126, true),
    NORMAL: w.accessor(normals, 'VEC3'),
    COLOR_0: w.accessor(verts.map((v) => v.c), 'VEC3'),
    JOINTS_0: w.accessor(verts.map((v) => [0, 1, 2, 3].map((k) => (v.w[k] ? slot[v.w[k]![0]] : 0))), 'VEC4', 5121),
    WEIGHTS_0: w.accessor(verts.map((v) => [0, 1, 2, 3].map((k) => v.w[k]?.[1] ?? 0)), 'VEC4'),
  };
  const targets = TARGETS.map((t) => ({ POSITION: w.accessor(verts.map((v) => v.d[t] ?? [0, 0, 0]), 'VEC3', 5126, true) }));
  const indices = w.accessor(tris.map((i) => [i]), 'SCALAR', 5125);
  const jawLocal = sub(JAW_AT, HEAD_AT);
  w.json.nodes = [
    { name: 'head', translation: HEAD_AT, children: [1] },
    { name: 'jaw', translation: jawLocal },
    { name: 'face', mesh: 0, skin: 0 },
  ];
  w.json.scenes = [{ nodes: [0, 2] }];
  w.json.materials = [{ name: 'skin, eyes and mouth', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.6 } }];
  w.json.meshes = [{ name: 'face', primitives: [{ attributes, indices, material: 0, mode: 4, targets }], extras: { targetNames: [...TARGETS] } }];
  w.json.skins = [{ name: 'face', joints: [0, 1], skeleton: 0, inverseBindMatrices: w.accessor([invertAffine(translate(HEAD_AT)), invertAffine(translate(JAW_AT))], 'MAT4') }];
  const sampler = (times: number[], values: number[][], type: string): JsonSampler => ({ input: w.accessor(times.map((t) => [t]), 'SCALAR', 5126, true), output: w.accessor(values, type), interpolation: 'LINEAR' });
  const talk = [
    sampler(TALK_TIMES, [[0, 0], [12, -6], [-8, 5], [10, -4], [0, 0]].map(([y, p]) => yawPitch(y!, p!)), 'VEC4'),
    sampler(TALK_TIMES, [0, 0.01, -0.01, 0.005, 0].map((x) => [HEAD_AT[0] + x, HEAD_AT[1], HEAD_AT[2]]), 'VEC3'),
    sampler(TALK_TIMES, [0, 3, 0, 2, 0].map((d) => quat([1, 0, 0], d)), 'VEC4'),
  ];
  const idle = [
    sampler(TALK_TIMES, [[0, 0], [5, -2], [0, 0], [-5, 2], [0, 0]].map(([y, p]) => yawPitch(y!, p!)), 'VEC4'),
    sampler(IDLE_TIMES, IDLE_BLINK.flatMap((b) => TARGETS.map((t) => [t === 'blink' ? b : 0])), 'SCALAR'),
  ];
  w.json.animations = [
    { name: 'talk', samplers: talk, channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }, { sampler: 1, target: { node: 0, path: 'translation' } }, { sampler: 2, target: { node: 1, path: 'rotation' } }] },
    { name: 'idle', samplers: idle, channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }, { sampler: 1, target: { node: 2, path: 'weights' } }] },
  ];
  w.json.asset.generator = 'deepbuild acceptance 528 bounds: a skinned face';
  return w.bytes();
}
interface JsonSampler { input: number; output: number; interpolation: string }

export function lidBoxGlb(): Buffer {
  const lo: V3 = [-0.08, 0, -0.06], hi: V3 = [0.08, 0.1, 0.06];
  const box = boxVerts(lo, hi, () => []);
  const w = new GlbWriter();
  const attributes = {
    POSITION: w.accessor(box.verts.map((v) => v.p), 'VEC3', 5126, true),
    NORMAL: w.accessor(box.verts.map((v) => v.n), 'VEC3'),
    COLOR_0: w.accessor(box.verts.map(() => WOOD), 'VEC3'),
  };
  const lid = w.accessor(box.verts.map((v) => (v.p[1] === hi[1] && v.p[2] === hi[2] ? [0, LID_OPEN, 0] : [0, 0, 0])), 'VEC3', 5126, true);
  const indices = w.accessor(box.tris.map((i) => [i]), 'SCALAR', 5125);
  w.json.nodes = [{ name: 'lidbox', mesh: 0 }];
  w.json.scenes = [{ nodes: [0] }];
  w.json.materials = [{ name: 'wood', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.7 } }];
  w.json.meshes = [{ name: 'lidbox', primitives: [{ attributes, indices, material: 0, mode: 4, targets: [{ POSITION: lid }] }], extras: { targetNames: ['lid'] } }];
  w.json.asset.generator = 'deepbuild acceptance 528 bounds: a box whose lid opens by a morph target';
  return w.bytes();
}

export interface Morphs { base: V3[]; deltas: Record<string, V3[]> }
export function morphsOf(g: Glb): Morphs {
  const mesh = g.json.meshes[0] as { primitives: { attributes: Record<string, number>; targets: Record<string, number>[] }[]; extras: { targetNames: string[] } };
  const prim = mesh.primitives[0]!;
  return {
    base: readAccessor(g, prim.attributes['POSITION']!) as V3[],
    deltas: Object.fromEntries(mesh.extras.targetNames.map((name, k) => [name, readAccessor(g, prim.targets[k]!['POSITION']!) as V3[]])),
  };
}
export const morphed = (m: Morphs, weights: Record<string, number>): V3[] =>
  m.base.map((p, v) => Object.entries(weights).reduce<V3>((q, [name, wt]) => add(q, scale(m.deltas[name]![v]!, wt)), [p[0], p[1], p[2]]));
export const movedBy = (m: Morphs, name: string): Set<number> => new Set(m.deltas[name]!.flatMap((d, v) => (d.some((x) => x !== 0) ? [v] : [])));

export interface FaceRig { g: Glb; skin: Skin; morphs: Morphs }
export function faceRig(glb: Buffer): FaceRig {
  const g = readGlb(glb);
  return { g, skin: skinOf(g), morphs: morphsOf(g) };
}
export interface Posed { vertices: V3[]; bindPoseBounds: [V3, V3] }
export function faceAt(rig: FaceRig, t: number, jaw: number, item: Matrix = IDENTITY): Posed {
  const pal = palettes(rig.skin, worldsAt(rig.g, channelsOf(rig.g, 'talk'), t), item);
  return { vertices: skinned({ ...rig.skin, positions: morphed(rig.morphs, { jaw }) }, pal), bindPoseBounds: boundsFrom(boneBoxes(rig.skin), pal) };
}
export const boxAt = (m: Morphs, lid: number, at: V3): V3[] => morphed(m, { lid }).map((p) => applyPoint(translate(at), p));
