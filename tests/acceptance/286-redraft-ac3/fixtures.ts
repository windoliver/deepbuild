import { GlbWriter, axisAngle, multiply, quatMultiply, trs, type Matrix, type Quat } from '../1988/glb.ts';
import { applyPoint, cross, dot3, invertAffine, sub, translate, unit, type V3 } from '../526/evaluation/rig.ts';
import type { JsonObject } from '../526/gpu/helpers.ts';

export type { Matrix, V3 };

const rad = (deg: number): number => (deg * Math.PI) / 180;
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

interface Vert { p: V3; n: V3; w: [number, number][] }
interface Shape { verts: Vert[]; tris: number[] }
interface Joint { name: string; at: V3; parent: number | null }
interface Track { joint: number; path: 'translation' | 'rotation'; times: number[]; values: number[][] }

function outward(verts: Vert[], tris: number[]): number[] {
  const out: number[] = [];
  for (let k = 0; k < tris.length; k += 3) {
    const [a, b, c] = [tris[k]!, tris[k + 1]!, tris[k + 2]!];
    const face = cross(sub(verts[b]!.p, verts[a]!.p), sub(verts[c]!.p, verts[a]!.p));
    const n = [0, 1, 2].map((i) => verts[a]!.n[i]! + verts[b]!.n[i]! + verts[c]!.n[i]!);
    out.push(...(dot3(face, n) >= 0 ? [a, b, c] : [a, c, b]));
  }
  return out;
}
function gridTris(rows: number, cols: number, wrap: boolean): number[] {
  const at = (i: number, j: number): number => i * cols + (j % cols);
  const tris: number[] = [];
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < (wrap ? cols : cols - 1); j++) tris.push(at(i, j), at(i + 1, j), at(i, j + 1), at(i, j + 1), at(i + 1, j), at(i + 1, j + 1));
  return tris;
}
function skinnedGlb(name: string, joints: Joint[], shape: Shape, clip: string, tracks: Track[], extra: (w: GlbWriter) => Record<string, number> = () => ({})): Buffer {
  const w = new GlbWriter();
  const attributes = {
    POSITION: w.accessor(shape.verts.map((v) => v.p), 'VEC3', 5126, true),
    NORMAL: w.accessor(shape.verts.map((v) => v.n), 'VEC3'),
    JOINTS_0: w.accessor(shape.verts.map((v) => [0, 1, 2, 3].map((k) => v.w[k]?.[0] ?? 0)), 'VEC4', 5121),
    WEIGHTS_0: w.accessor(shape.verts.map((v) => [0, 1, 2, 3].map((k) => v.w[k]?.[1] ?? 0)), 'VEC4'),
    ...extra(w),
  };
  const indices = w.accessor(outward(shape.verts, shape.tris).map((i) => [i]), 'SCALAR', 5125);
  w.json.nodes = [
    ...joints.map((j, i) => {
      const children = joints.flatMap((c, k) => (c.parent === i ? [k] : []));
      return { name: j.name, translation: j.parent === null ? j.at : sub(j.at, joints[j.parent]!.at), ...(children.length ? { children } : {}) };
    }),
    { name, mesh: 0, skin: 0 },
  ];
  w.json.scenes = [{ nodes: [...joints.flatMap((j, i) => (j.parent === null ? [i] : [])), joints.length] }];
  w.json.materials = [{ name, pbrMetallicRoughness: { baseColorFactor: [0.8, 0.6, 0.5, 1], metallicFactor: 0, roughnessFactor: 0.6 } }];
  w.json.meshes = [{ name, primitives: [{ attributes, indices, material: 0, mode: 4 }] }];
  w.json.skins = [{ name, joints: joints.map((_, i) => i), skeleton: 0, inverseBindMatrices: w.accessor(joints.map((j) => invertAffine(translate(j.at))), 'MAT4') }];
  w.json.animations = [{
    name: clip,
    samplers: tracks.map((t) => ({ input: w.accessor(t.times.map((x) => [x]), 'SCALAR', 5126, true), output: w.accessor(t.values, t.path === 'rotation' ? 'VEC4' : 'VEC3'), interpolation: 'LINEAR' })),
    channels: tracks.map((t, i) => ({ sampler: i, target: { node: t.joint, path: t.path } })),
  }];
  w.json.asset.generator = 'deepbuild acceptance 286 redraft ac3';
  return w.bytes();
}

export const step = (op: string, args: JsonObject = {}): JsonObject => ({ op, args });
const vector = (value: number[]): JsonObject => step('const@1', { value, type: `vec${value.length}` });
const bindOperator = (about: string, inputs: JsonObject, steps: JsonObject, outputs: JsonObject, params: JsonObject = {}): JsonObject =>
  ({ kind: 'gpu.material@1', params: { kind: 'material', origin: 'composed', about, vertex_space: 'bind', inputs, steps, outputs, cost: { ns_per_px: 50 }, ...params } });

export const ARM = 'arm';
export const BEND = 'bend';
export const FOREARM = 'forearm';
export const ELBOW: V3 = [0, 1.12, 0];
export const BENDS = [{ t: 0, deg: 0 }, { t: 1, deg: 45 }, { t: 2, deg: 90 }] as const;
export const BEND_SPAN_S = 3;
export const DISC_RADIUS = 0.02;
const WRIST_Y = 0.86;
const SHOULDER_Y = 1.42;
const RINGS = 136;
const RING_GAP = 0.005;
const AROUND = 48;
const DISC_Y = 1;
const PROFILE: [number, number][] = [
  [1.42, 0], [1.4, 0.034], [1.34, 0.047], [1.24, 0.044], [1.12, 0.037], [1.05, 0.041], [0.98, 0.036], [0.86, 0.025], [0.83, 0.028], [0.79, 0.031], [0.76, 0.024], [0.745, 0],
];

function armRadius(y: number): number {
  const k = Math.min(PROFILE.length - 2, Math.max(0, PROFILE.findIndex(([at]) => at <= y + 1e-9) - 1));
  const slope = (i: number): number => {
    const a = PROFILE[Math.max(0, i - 1)]!, b = PROFILE[Math.min(PROFILE.length - 1, i + 1)]!;
    return (b[1] - a[1]) / (b[0] - a[0]);
  };
  const [y0, r0] = PROFILE[k]!, [y1, r1] = PROFILE[k + 1]!;
  const h = y1 - y0, s = (y - y0) / h;
  return Math.max(0, (2 * s ** 3 - 3 * s ** 2 + 1) * r0 + (s ** 3 - 2 * s ** 2 + s) * h * slope(k) + (3 * s ** 2 - 2 * s ** 3) * r1 + (s ** 3 - s ** 2) * h * slope(k + 1));
}
function armShape(): Shape {
  const verts: Vert[] = [];
  for (let i = 0; i < RINGS; i++) {
    const y = SHOULDER_Y - i * RING_GAP;
    const r = armRadius(y);
    const lean = (armRadius(Math.max(0.745, y - 1e-4)) - armRadius(Math.min(SHOULDER_Y, y + 1e-4))) / 2e-4;
    const s = clamp01((ELBOW[1] + 0.04 - y) / 0.08);
    const lower = s * s * (3 - 2 * s);
    for (let j = 0; j < AROUND; j++) {
      const a = (2 * Math.PI * j) / AROUND;
      verts.push({ p: [r * Math.sin(a), y, r * Math.cos(a)], n: unit([Math.sin(a), lean, Math.cos(a)]), w: lower >= 1 ? [[1, 1]] : lower <= 0 ? [[0, 1]] : [[1, lower], [0, 1 - lower]] });
    }
  }
  return { verts, tris: gridTris(RINGS, AROUND, true) };
}
const arm = armShape();
export const DISC_CENTRE_VERTEX = Math.round((SHOULDER_Y - DISC_Y) / RING_GAP) * AROUND;
const DISC_CENTRE = arm.verts[DISC_CENTRE_VERTEX]!.p;
export const armGlb = (): Buffer => skinnedGlb(ARM, [{ name: 'upper_arm', at: [0, SHOULDER_Y, 0], parent: null }, { name: FOREARM, at: ELBOW, parent: 0 }], arm, BEND, [
  { joint: 1, path: 'rotation', times: [...BENDS.map((b) => b.t), BEND_SPAN_S], values: [...BENDS.map((b) => b.deg), BENDS.at(-1)!.deg].map((deg) => axisAngle('Z', deg)) },
]);
export const discOperator = (skin: V3, ink: V3): JsonObject => bindOperator('Paints a disc on the forearm where the bind position lies within 2 cm of a point on its skin.', {
  bind_at: { from: { bind: 'position' }, type: 'vec3' },
}, {
  centre: vector(DISC_CENTRE), away: step('distance@1', { a: 'bind_at', b: 'centre' }), inside: step('lt@1', { a: 'away', b: DISC_RADIUS }),
  skin: vector(skin), ink: vector(ink), paint: step('select@1', { f: 'skin', t: 'ink', cond: 'inside' }),
}, { base_color: 'paint' });

export interface Spot { vertex: number; bind: V3; normal: V3; fromCentre: number; inDisc: boolean }
const EDGE = 0.001;
const FACING = 0.5;
export const forearmSpots: Spot[] = arm.verts.flatMap((v, vertex) => {
  const fromCentre = Math.hypot(...sub(v.p, DISC_CENTRE));
  const judged = v.w.length === 1 && v.w[0]![0] === 1 && v.p[1] >= WRIST_Y && v.n[2] >= FACING && Math.abs(fromCentre - DISC_RADIUS) > EDGE;
  return judged ? [{ vertex, bind: v.p, normal: v.n, fromCentre, inDisc: fromCentre < DISC_RADIUS }] : [];
});
export const posedOnForearm = (world: Matrix, bind: V3): V3 => applyPoint(world, sub(bind, ELBOW));
export const elbowDegrees = (world: Matrix): number => (Math.atan2(world[1]!, world[0]!) * 180) / Math.PI;

export const EYE = 'eye';
export const CLOSE = 'close';
export const HEAD = 'head';
export const LID_CONTROL = 'lid_control';
export const HEAD_AT: V3 = [0, 0, 0];
export const LID_CONTROL_AT: V3 = [0, 0.1, 0];
export const HEAD_TURN = quatMultiply(axisAngle('Y', 40), axisAngle('Z', 20)) as Quat;
export const CLOSURES = [{ t: 0, closure: 0 }, { t: 1, closure: 0.5 }, { t: 2, closure: 1 }] as const;
export const CLOSE_SPAN_S = 3;
const BALL_AT: V3 = [0.03, 0.06, 0.08];
const RADII: V3 = [0.012, 0.01, 0.011];
const LID_SCALE = 1.1;
const LID_BACK = -60;
const LID_EDGE = 45;
const LOWER_LID: [number, number] = [135, 200];
const LASH_FROM = 40.5;
export const HEAD_POSE: Matrix = trs(HEAD_AT, HEAD_TURN, [1, 1, 1]);
export const EYE_POSED_AT: V3 = applyPoint(HEAD_POSE, BALL_AT);

const onBall = (q: V3): V3 => [0, 1, 2].map((i) => BALL_AT[i]! + RADII[i]! * q[i]!) as V3;
const ballNormal = (q: V3): V3 => unit([q[0] / RADII[0], q[1] / RADII[1], q[2] / RADII[2]]);
const aboutX = (lat: number, turn: number): V3 => [Math.sin(rad(lat)), Math.cos(rad(lat)) * Math.cos(rad(turn)), Math.cos(rad(lat)) * Math.sin(rad(turn))];
interface LidShape extends Shape { lid: number[] }
function patch(from: number, to: number, rows: number, weight: (turn: number) => number): LidShape {
  const cols = 33;
  const out: LidShape = { verts: [], tris: gridTris(rows, cols, false), lid: [] };
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const turn = from + ((to - from) * i) / (rows - 1);
    const q = aboutX(-88 + (176 * j) / (cols - 1), turn);
    out.verts.push({ p: onBall([q[0] * LID_SCALE, q[1] * LID_SCALE, q[2] * LID_SCALE]), n: ballNormal(q), w: [[0, 1]] });
    out.lid.push(weight(turn));
  }
  return out;
}
function ball(): LidShape {
  const rows = 49, cols = 64;
  const out: LidShape = { verts: [], tris: gridTris(rows, cols, true), lid: [] };
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const v = (Math.PI * i) / (rows - 1), u = (2 * Math.PI * j) / cols;
    const q: V3 = [Math.sin(v) * Math.sin(u), Math.cos(v), Math.sin(v) * Math.cos(u)];
    out.verts.push({ p: onBall(q), n: ballNormal(q), w: [[0, 1]] });
    out.lid.push(0);
  }
  return out;
}
function eyelidShape(): LidShape {
  const out: LidShape = { verts: [], tris: [], lid: [] };
  for (const part of [ball(), patch(LID_BACK, LID_EDGE, 22, (turn) => clamp01((turn - LID_BACK) / -LID_BACK)), patch(LOWER_LID[0], LOWER_LID[1], 14, () => 0)]) {
    const base = out.verts.length;
    out.verts.push(...part.verts);
    out.lid.push(...part.lid);
    out.tris.push(...part.tris.map((i) => i + base));
  }
  return out;
}
export function eyelidGlb(): Buffer {
  const shape = eyelidShape();
  const held = [0, CLOSE_SPAN_S];
  return skinnedGlb(EYE, [{ name: HEAD, at: HEAD_AT, parent: null }, { name: LID_CONTROL, at: LID_CONTROL_AT, parent: 0 }], shape, CLOSE, [
    { joint: 0, path: 'rotation', times: held, values: held.map(() => HEAD_TURN) },
    { joint: 1, path: 'translation', times: [...CLOSURES.map((c) => c.t), CLOSE_SPAN_S], values: [...CLOSURES.map((c) => c.closure), CLOSURES.at(-1)!.closure].map((c) => [LID_CONTROL_AT[0] + c, LID_CONTROL_AT[1], LID_CONTROL_AT[2]]) },
  ], (w) => ({ _lid: w.accessor(shape.lid.map((x) => [x]), 'SCALAR') }));
}
export const closureOf = (head: Matrix, control: Matrix): number => multiply(invertAffine(head), control)[12]! - (LID_CONTROL_AT[0] - HEAD_AT[0]);

export const eyelidOperator = (): JsonObject => bindOperator('Closes an eyelid over an ellipsoid eyeball: turns it about the horizontal axis in the ball\'s normalized space, normals with it, and paints the eye by its bind position.', {
  bind_at: { from: { bind: 'position' }, type: 'vec3' },
  bind_facing: { from: { bind: 'normal' }, type: 'vec3' },
  lid: { from: { attribute: { name: '_lid', domain: 'point' } }, type: 'f32' },
  control: { from: { bone: { of: `${EYE}#${LID_CONTROL}`, what: 'rest_relative' } }, type: 'mat4x4' },
}, {
  ball_at: vector(BALL_AT), radii: vector(RADII), origin: vector([0, 0, 0, 1]),
  moved: step('mul@1', { a: 'control', b: 'origin' }), closure: step('split@1', { x: 'moved', pick: 'x' }), share: step('mul@1', { a: 'closure', b: 'lid' }), angle: step('mul@1', { a: 'share', b: Math.PI / 2 }),
  cosine: step('cos@1', { x: 'angle' }), sine: step('sin@1', { x: 'angle' }),
  from_ball: step('sub@1', { a: 'bind_at', b: 'ball_at' }), unit_at: step('div@1', { a: 'from_ball', b: 'radii' }),
  ux: step('split@1', { x: 'unit_at', pick: 'x' }), uy: step('split@1', { x: 'unit_at', pick: 'y' }), uz: step('split@1', { x: 'unit_at', pick: 'z' }),
  uy_cos: step('mul@1', { a: 'uy', b: 'cosine' }), uz_sin: step('mul@1', { a: 'uz', b: 'sine' }), uy_sin: step('mul@1', { a: 'uy', b: 'sine' }), uz_cos: step('mul@1', { a: 'uz', b: 'cosine' }),
  turned_y: step('sub@1', { a: 'uy_cos', b: 'uz_sin' }), turned_z: step('add@1', { a: 'uy_sin', b: 'uz_cos' }), turned: step('compose@1', { x: 'ux', y: 'turned_y', z: 'turned_z' }),
  turned_m: step('mul@1', { a: 'turned', b: 'radii' }), offset: step('sub@1', { a: 'turned_m', b: 'from_ball' }),
  radii_mm: vector(RADII.map((r) => r * 1000)), sphere_n: step('mul@1', { a: 'bind_facing', b: 'radii_mm' }),
  nx: step('split@1', { x: 'sphere_n', pick: 'x' }), ny: step('split@1', { x: 'sphere_n', pick: 'y' }), nz: step('split@1', { x: 'sphere_n', pick: 'z' }),
  ny_cos: step('mul@1', { a: 'ny', b: 'cosine' }), nz_sin: step('mul@1', { a: 'nz', b: 'sine' }), ny_sin: step('mul@1', { a: 'ny', b: 'sine' }), nz_cos: step('mul@1', { a: 'nz', b: 'cosine' }),
  facing_y: step('sub@1', { a: 'ny_cos', b: 'nz_sin' }), facing_z: step('add@1', { a: 'ny_sin', b: 'nz_cos' }), facing_unit: step('compose@1', { x: 'nx', y: 'facing_y', z: 'facing_z' }),
  facing: step('div@1', { a: 'facing_unit', b: 'radii_mm' }),
  white: vector([0.9, 0.89, 0.86]), iris: vector([0.13, 0.3, 0.42]), pupil: vector([0.015, 0.015, 0.02]), skin: vector([0.8, 0.56, 0.44]), lash: vector([0.1, 0.05, 0.04]),
  in_iris: step('gt@1', { a: 'uz', b: 0.86 }), in_pupil: step('gt@1', { a: 'uz', b: 0.965 }),
  out_by: step('length@1', { x: 'unit_at' }), on_lid: step('gt@1', { a: 'out_by', b: (1 + LID_SCALE) / 2 }),
  lash_plane: vector([0, -Math.sin(rad(LASH_FROM)), Math.cos(rad(LASH_FROM))]), past_lash: step('dot@1', { a: 'unit_at', b: 'lash_plane' }),
  near_edge: step('gt@1', { a: 'past_lash', b: 0 }), upper: step('gt@1', { a: 'uy', b: 0 }), in_lash: step('and@1', { a: 'near_edge', b: 'upper' }),
  eye_1: step('select@1', { f: 'white', t: 'iris', cond: 'in_iris' }), eye_2: step('select@1', { f: 'eye_1', t: 'pupil', cond: 'in_pupil' }),
  lid_paint: step('select@1', { f: 'skin', t: 'lash', cond: 'in_lash' }), paint: step('select@1', { f: 'eye_2', t: 'lid_paint', cond: 'on_lid' }),
}, { vertex_offset: 'offset', vertex_normal: 'facing', base_color: 'paint' }, { offset_max: 0.02 });
