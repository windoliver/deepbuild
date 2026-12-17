import { GlbWriter, animationNamed, axisAngle, multiply, positionOf, quatMultiply, readAccessor, readGlb, worldMatrices, type Matrix, type Quat, type Vec3 } from '../1988/glb.ts';

type Curve = [number, number][];
type Side = 'l' | 'r';

export const CYCLE_S = 1.1;
export const STANCE = 0.62;
export const SPAN_S = 2.4;
const SPEED = 1.35;
const STRIDE = SPEED * CYCLE_S;
const KEYS_PER_S = 60;
const FIRST_RIGHT_STRIKE_S = 16 / 30;

const THIGH = 0.43;
const SHIN = 0.425;
const ANKLE_Y = 0.08;
const HIP_X = 0.09;
const HIPS_Y = 0.96;
const HIP_Y = ANKLE_Y + SHIN + THIGH;
const HEEL = { y: 0.0375, z: -0.0275 };
const BALL = { y: 0.025, z: 0.125 };
const TIP = { y: 0.018, z: 0.18 };

const GAIT = {
  hipsY: [0.9305, 0.0164, 0.2432, 0, 0.0023],
  hipsZ: [-0.3212, 0.0139, -0.0437],
  heelUp: [[0, -19.2], [0.04, -7], [0.08, 0], [0.29, 0], [0.36, 1.9], [0.42, 7], [0.48, 19.9], [0.54, 41.1], [0.59, 57.9], [0.64, 76], [0.69, 67.2], [0.75, 52.1], [0.81, 18.3], [0.87, -3.2], [0.93, -15.9], [1, -19.2]] as Curve,
  toeShare: [[0, 1], [0.5, 1], [0.62, 0.26], [0.78, 0.13], [0.88, 0], [1, 0]] as Curve,
  liftY: [-0.004, -0.148, 0.152, 0.213],
  liftZ: [-0.061, 0.19, 0.303, -0.291],
};

function curve(keys: readonly (readonly number[])[], x: number, value = 1): number {
  const n = keys.length;
  if (x <= keys[0]![0]!) return keys[0]![value]!;
  if (x >= keys[n - 1]![0]!) return keys[n - 1]![value]!;
  const slope = (i: number): number => (keys[i + 1]![value]! - keys[i]![value]!) / (keys[i + 1]![0]! - keys[i]![0]!);
  const tangent = (i: number): number => {
    if (i === 0 || i === n - 1) return 0;
    const [a, b] = [slope(i - 1), slope(i)];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const k = keys.findIndex((_, i) => keys[i + 1]![0]! >= x);
  const h = keys[k + 1]![0]! - keys[k]![0]!;
  return hermite((x - keys[k]![0]!) / h, keys[k]![value]!, tangent(k) * h, keys[k + 1]![value]!, tangent(k + 1) * h);
}
const hermite = (s: number, p0: number, v0: number, p1: number, v1: number): number =>
  p0 * (1 + 2 * s) * (1 - s) ** 2 + v0 * s * (1 - s) ** 2 + p1 * s * s * (3 - 2 * s) + v1 * s * s * (s - 1);

const RAD = Math.PI / 180;
const turn = (phase: number): number => Math.cos(2 * Math.PI * phase);
const pitched = (degrees: number, y: number, z: number): [number, number] => {
  const [c, s] = [Math.cos(degrees * RAD), Math.sin(degrees * RAD)];
  return [y * c - z * s, y * s + z * c];
};
const chained = (...qs: Quat[]): Quat => qs.reduce(quatMultiply);
const inverse = ([x, y, z, w]: Quat): Quat => [-x, -y, -z, w];
const rotated = (q: Quat, [x, y, z]: Vec3): Vec3 => chained(q, [x, y, z, 0], inverse(q)).slice(0, 3) as Vec3;

const heelUpAt = (phase: number): number => curve(GAIT.heelUp, phase);
const toeBendAt = (phase: number): number => Math.max(0, heelUpAt(phase)) * curve(GAIT.toeShare, phase);

function plantedAnkle(phase: number): [number, number] {
  const up = heelUpAt(phase);
  if (up <= 0) {
    const [y, z] = pitched(up, HEEL.y - ANKLE_Y, HEEL.z);
    return [HEEL.y - y, HEEL.z + HEEL.y * up * RAD - z];
  }
  const toeUp = up - toeBendAt(phase);
  const [tipY, tipZ] = pitched(toeUp, TIP.y - BALL.y, TIP.z - BALL.z);
  const [y, z] = pitched(up, BALL.y - ANKLE_Y, BALL.z);
  return [TIP.y - tipY - y, TIP.z + TIP.y * toeUp * RAD - tipZ - z];
}

function ankleAt(phase: number): { y: number; z: number; travel: number } {
  if (phase <= STANCE) { const [y, z] = plantedAnkle(phase); return { y, z, travel: 0 }; }
  const swing = 1 - STANCE;
  const s = (phase - STANCE) / swing;
  const e = 1e-4;
  const [from, before, to] = [plantedAnkle(STANCE), plantedAnkle(STANCE - e), plantedAnkle(0)];
  const carried = (c: 0 | 1): number => hermite(s, from[c], ((from[c] - before[c]) / e) * swing, to[c], 0);
  const lift = (keys: number[]): number => (4 * s * (1 - s)) ** 2 * keys.reduceRight((sum, key) => sum * (2 * s - 1) + key, 0);
  return { y: carried(0) + lift(GAIT.liftY), z: carried(1), travel: STRIDE * hermite(s, 0, 0, 1, 0) + lift(GAIT.liftZ) };
}

const JOINTS: [string, string | null, Vec3][] = [
  ['hips', null, [0, HIPS_Y, 0]], ['spine', 'hips', [0, 1.07, -0.01]], ['chest', 'spine', [0, 1.22, -0.01]],
  ['neck', 'chest', [0, 1.47, -0.015]], ['head', 'neck', [0, 1.55, 0]],
  ...(['l', 'r'] as const).flatMap((side): [string, string | null, Vec3][] => {
    const x = side === 'l' ? 1 : -1;
    return [
      [`upper_arm_${side}`, 'chest', [0.175 * x, 1.41, -0.01]], [`forearm_${side}`, `upper_arm_${side}`, [0.175 * x, 1.11, -0.01]],
      [`hand_${side}`, `forearm_${side}`, [0.175 * x, 0.86, -0.01]],
      [`thigh_${side}`, 'hips', [HIP_X * x, HIP_Y, 0]], [`shin_${side}`, `thigh_${side}`, [HIP_X * x, ANKLE_Y + SHIN, 0]],
      [`foot_${side}`, `shin_${side}`, [HIP_X * x, ANKLE_Y, 0]], [`toes_${side}`, `foot_${side}`, [HIP_X * x, BALL.y, BALL.z]],
    ];
  }),
];
const jointIndex = (name: string): number => JOINTS.findIndex(([n]) => n === name);

export const cycleOf = (side: Side, t: number): number => (t - FIRST_RIGHT_STRIKE_S) / CYCLE_S + (side === 'l' ? 0.5 : 0);

interface Pose { hips: Vec3; turns: Record<string, Quat> }

function poseAt(t: number): Pose {
  const right = cycleOf('r', t);
  const [y0, yBob, yTop] = GAIT.hipsY as [number, number, number];
  const [z0, zSway, zLead] = GAIT.hipsZ as [number, number, number];
  const hips: Vec3 = [-0.02 * turn(right - 0.3), y0 + yBob * turn(2 * (right - yTop)) + GAIT.hipsY[3]! * turn(4 * right) + GAIT.hipsY[4]! * turn(4 * right - 0.25), STRIDE * right + z0 + zSway * turn(2 * (right - zLead))];
  const yaw = 5 * turn(right);
  const list = -4 * turn(right - 0.15);
  const pelvis = chained(axisAngle('Y', yaw), axisAngle('Z', list), axisAngle('X', 7));
  const spine = chained(axisAngle('Z', -0.2 * list), axisAngle('X', 3));
  const chest = chained(axisAngle('Y', -yaw), axisAngle('Z', -0.3 * list), axisAngle('X', 5));
  const neck = axisAngle('X', 10);
  const turns: Record<string, Quat> = {
    hips: pelvis, spine: chained(inverse(pelvis), spine), chest: chained(inverse(spine), chest),
    neck: chained(inverse(chest), neck), head: chained(inverse(neck), axisAngle('X', 2)),
  };
  for (const side of ['l', 'r'] as const) {
    const x = side === 'l' ? 1 : -1;
    const step = Math.floor(cycleOf(side, t));
    const phase = cycleOf(side, t) - step;
    turns[`upper_arm_${side}`] = chained(axisAngle('Z', 7 * x), axisAngle('X', 2 + 18 * turn(phase)));
    turns[`forearm_${side}`] = axisAngle('X', -21 + 9 * turn(phase - 0.06));
    turns[`hand_${side}`] = axisAngle('X', -6);
    const hip = rotated(pelvis, [HIP_X * x, HIP_Y - HIPS_Y, 0]).map((v, c) => v + hips[c]!) as Vec3;
    const ankle = ankleAt(phase);
    const heading = axisAngle('Y', 5 * x);
    const ahead = STRIDE * (step - (side === 'l' ? 0.5 : 0)) + ankle.travel - hip[2];
    const d = rotated(inverse(heading), [0.05 * x - hip[0], ankle.y - hip[1], ahead]).map((v, c) => v + (c === 2 ? ankle.z : 0)) as Vec3;
    const reach = Math.min(Math.hypot(...d), 0.9995 * (THIGH + SHIN));
    const bend = Math.acos((reach ** 2 - THIGH ** 2 - SHIN ** 2) / (2 * THIGH * SHIN)) / RAD;
    const lead = Math.acos((reach ** 2 + THIGH ** 2 - SHIN ** 2) / (2 * THIGH * reach)) / RAD;
    const thigh = chained(heading, axisAngle('Z', Math.atan2(d[0], -d[1]) / RAD), axisAngle('X', -Math.atan2(d[2], Math.hypot(d[0], d[1])) / RAD - lead));
    const shin = chained(thigh, axisAngle('X', bend));
    turns[`thigh_${side}`] = chained(inverse(pelvis), thigh);
    turns[`shin_${side}`] = axisAngle('X', bend);
    turns[`foot_${side}`] = chained(inverse(shin), heading, axisAngle('X', heelUpAt(phase)));
    turns[`toes_${side}`] = axisAngle('X', -toeBendAt(phase));
  }
  return { hips, turns };
}

const SKIN: Vec3 = [0.55, 0.27, 0.16];
const HAIR: Vec3 = [0.045, 0.022, 0.014];
const SHIRT: Vec3 = [0.75, 0.13, 0.05];
const SLEEVE: Record<Side, Vec3> = { r: [0.75, 0.13, 0.05], l: [0.9, 0.42, 0.12] };
const TROUSERS: Record<Side, Vec3> = { r: [0.02, 0.045, 0.13], l: [0.08, 0.22, 0.42] };
const SHOE: Record<Side, Vec3> = { r: [0.012, 0.012, 0.014], l: [0.25, 0.25, 0.27] };

interface Part { along: 'y' | 'z'; keys: number[][]; caps: [number, number]; square?: number; color: Vec3; left?: Vec3; bones: [string, number, number][] }

const PARTS: Part[] = [
  { along: 'y', keys: [[0.93, 0, -0.004, 0.17, 0.126], [1, 0, 0, 0.161, 0.118], [1.1, 0, 0.004, 0.146, 0.106], [1.2, 0, 0.006, 0.155, 0.112], [1.32, 0, 0.006, 0.174, 0.122], [1.4, 0, -0.004, 0.18, 0.104], [1.45, 0, -0.012, 0.152, 0.082], [1.485, 0, -0.016, 0.09, 0.066], [1.505, 0, -0.016, 0.064, 0.06]], caps: [0.012, 0.02], square: 2.3, color: SHIRT, bones: [['hips', 0, 0], ['spine', 1.05, 0.07], ['chest', 1.2, 0.07]] },
  { along: 'y', keys: [[0.79, 0, -0.008, 0.14, 0.096], [0.88, 0, -0.01, 0.166, 0.114], [1, 0, -0.004, 0.152, 0.108]], caps: [0.08, 0.04], color: TROUSERS.r, left: TROUSERS.l, bones: [['hips', 0, 0]] },
  { along: 'y', keys: [[1.4, 0, -0.018, 0.058, 0.06], [1.5, 0, -0.012, 0.052, 0.056], [1.6, 0, 0, 0.052, 0.056]], caps: [0.02, 0.02], color: SKIN, bones: [['chest', 0, 0], ['neck', 1.47, 0.03], ['head', 1.55, 0.03]] },
  { along: 'y', keys: [[1.525, 0, 0.045, 0.04, 0.045], [1.56, 0, 0.03, 0.058, 0.068], [1.62, 0, 0.014, 0.07, 0.088], [1.68, 0, 0.006, 0.074, 0.094], [1.745, 0, 0, 0.07, 0.09]], caps: [0.02, 0.07], color: SKIN, bones: [['head', 0, 0]] },
  { along: 'y', keys: [[1.575, 0, -0.05, 0.06, 0.045], [1.62, 0, -0.034, 0.077, 0.07], [1.69, 0, -0.014, 0.08, 0.094], [1.76, 0, -0.004, 0.078, 0.1]], caps: [0.03, 0.075], color: HAIR, bones: [['head', 0, 0]] },
  { along: 'y', keys: [[1.6, 0, 0.102, 0.014, 0.02], [1.66, 0, 0.09, 0.009, 0.014]], caps: [0.015, 0.045], color: SKIN, bones: [['head', 0, 0]] },
  ...(['l', 'r'] as const).flatMap((side): Part[] => {
    const x = side === 'l' ? 1 : -1;
    const [arm, leg] = [0.175 * x, HIP_X * x];
    return [
      { along: 'y', keys: [[1.6, 0.074 * x, 0.004, 0.01, 0.011], [1.665, 0.08 * x, 0, 0.012, 0.019]], caps: [0.03, 0.02], color: SKIN, bones: [['head', 0, 0]] },
      { along: 'y', keys: [[1.646, 0.032 * x, 0.09, 0.011, 0.007], [1.662, 0.032 * x, 0.09, 0.011, 0.007]], caps: [0.008, 0.008], color: HAIR, bones: [['head', 0, 0]] },
      { along: 'y', keys: [[0.85, arm, -0.01, 0.031, 0.033], [1.03, arm, -0.01, 0.039, 0.041], [1.11, arm, -0.01, 0.04, 0.042], [1.25, arm, -0.01, 0.047, 0.05], [1.35, arm, -0.01, 0.054, 0.058], [1.452, arm * 0.9, -0.012, 0.056, 0.056]], caps: [0.015, 0.075], color: SLEEVE[side], bones: [[`forearm_${side}`, 0, 0], [`upper_arm_${side}`, 1.11, 0.045], ['chest', 1.44, 0.05]] },
      { along: 'y', keys: [[0.7, arm - 0.008 * x, 0.016, 0.014, 0.024], [0.77, arm, 0.004, 0.018, 0.037], [0.82, arm, -0.006, 0.019, 0.032], [0.89, arm, -0.01, 0.022, 0.025]], caps: [0.03, 0.02], color: SKIN, bones: [[`hand_${side}`, 0, 0], [`forearm_${side}`, 0.86, 0.02]] },
      { along: 'y', keys: [[0.745, arm - 0.014 * x, 0.048, 0.01, 0.011], [0.82, arm - 0.004 * x, 0.016, 0.013, 0.016]], caps: [0.02, 0.02], color: SKIN, bones: [[`hand_${side}`, 0, 0]] },
      { along: 'y', keys: [[0.07, leg, -0.006, 0.048, 0.054], [0.2, leg, -0.008, 0.05, 0.056], [0.34, leg, -0.012, 0.058, 0.066], [0.46, leg, -0.002, 0.056, 0.062], [0.52, leg, 0.002, 0.06, 0.066], [0.68, leg, 0.002, 0.074, 0.082], [0.84, leg, -0.006, 0.083, 0.102], [0.98, leg * 0.85, -0.008, 0.077, 0.1]], caps: [0.012, 0.08], color: TROUSERS[side], bones: [[`shin_${side}`, 0, 0], [`thigh_${side}`, 0.505, 0.06], ['hips', 0.94, 0.06]] },
      { along: 'z', keys: [[-0.065, leg, 0.0375, 0.034, 0.0375], [-0.0275, leg, 0.0375, 0.037, 0.0375], [0.03, leg, 0.045, 0.039, 0.045], [0.08, leg, 0.034, 0.044, 0.034], [0.125, leg, 0.025, 0.047, 0.025], [0.18, leg, 0.018, 0.042, 0.018], [0.198, leg, 0.018, 0.036, 0.018]], caps: [0.0375, 0.018], square: 2.8, color: SHOE[side], bones: [[`foot_${side}`, 0, 0], [`toes_${side}`, 0.125, 0.015]] },
    ];
  }),
];

const AROUND = 28;
const CAP_RINGS = 7;
const RING_M = 0.012;

function ringsOf(part: Part): [number, number][] {
  const [from, to] = [part.keys[0]![0]!, part.keys.at(-1)![0]!];
  const [low, high] = part.caps;
  const round = Array.from({ length: CAP_RINGS }, (_, k) => ((k + 1) * Math.PI) / 2 / CAP_RINGS);
  const steps = Math.ceil((to - high - from - low) / RING_M);
  return [
    ...round.map((a): [number, number] => [from + low * (1 - Math.cos(a)), Math.sin(a)]),
    ...Array.from({ length: steps - 1 }, (_, k): [number, number] => [from + low + ((k + 1) * (to - high - from - low)) / steps, 1]),
    ...round.toReversed().map((a): [number, number] => [to - high * (1 - Math.cos(a)), Math.sin(a)]),
  ];
}

function weightsAt(part: Part, s: number): [number[], number[]] {
  const shares = part.bones.map(([, at, half], i) => (i === 0 ? 1 : ((u) => u * u * (3 - 2 * u))(Math.min(1, Math.max(0, (s - at + half) / (2 * half))))));
  const weights = shares.map((w, i) => shares.slice(i + 1).reduce((rest, next) => rest * (1 - next), w));
  const padded = (values: number[]): number[] => [0, 1, 2, 3].map((i) => values[i] ?? 0);
  return [padded(part.bones.map(([bone], i) => (weights[i]! > 0 ? jointIndex(bone) : 0))), padded(weights)];
}

interface Surface { positions: Vec3[]; joints: number[][]; weights: number[][]; colors: Vec3[]; triangles: Vec3[] }

function surfaceOf(parts: Part[]): Surface {
  const out: Surface = { positions: [], joints: [], weights: [], colors: [], triangles: [] };
  for (const part of parts) {
    const put = (s: number, a: number, b: number): number => {
      const [p, q] = [curve(part.keys, s, 1) + a, curve(part.keys, s, 2) + b];
      const [joints, weights] = weightsAt(part, s);
      out.joints.push(joints); out.weights.push(weights); out.colors.push(p > 0 && part.left ? part.left : part.color);
      return out.positions.push(part.along === 'y' ? [p, s, q] : [p, q, s]) - 1;
    };
    const rounded = (v: number): number => Math.sign(v) * Math.abs(v) ** (2 / (part.square ?? 2));
    const first = put(part.keys[0]![0]!, 0, 0);
    const rings = ringsOf(part).map(([s, grown]) => Array.from({ length: AROUND }, (_, k) => {
      const angle = (2 * Math.PI * k) / AROUND;
      return put(s, grown * curve(part.keys, s, 3) * rounded(Math.cos(angle)), grown * curve(part.keys, s, 4) * rounded(Math.sin(angle)));
    }));
    const last = put(part.keys.at(-1)![0]!, 0, 0);
    const face = (a: number, b: number, c: number): void => { out.triangles.push(part.along === 'y' ? [a, b, c] : [a, c, b]); };
    for (let k = 0; k < AROUND; k++) {
      const next = (k + 1) % AROUND;
      face(first, rings[0]![k]!, rings[0]![next]!);
      face(last, rings.at(-1)![next]!, rings.at(-1)![k]!);
      for (let r = 0; r + 1 < rings.length; r++) {
        const [low, high] = [rings[r]!, rings[r + 1]!];
        face(low[k]!, high[k]!, high[next]!); face(low[k]!, high[next]!, low[next]!);
      }
    }
  }
  return out;
}

function normalsOf(positions: Vec3[], triangles: readonly number[][]): Vec3[] {
  const sums = positions.map((): Vec3 => [0, 0, 0]);
  for (const corners of triangles) {
    const [a, b, c] = corners.map((i) => positions[i]!) as [Vec3, Vec3, Vec3];
    const [u, v] = [b, c].map((p) => p.map((x, k) => x - a[k]!)) as [Vec3, Vec3];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const i of corners) n.forEach((x, k) => { sums[i]![k]! += x; });
  }
  return sums.map((n) => n.map((x) => x / Math.hypot(...n)) as Vec3);
}

export function walkingPerson(): Buffer {
  const w = new GlbWriter();
  const { positions, joints, weights, colors, triangles } = surfaceOf(PARTS);
  const attributes = {
    POSITION: w.accessor(positions, 'VEC3', 5126, true), NORMAL: w.accessor(normalsOf(positions, triangles), 'VEC3'),
    COLOR_0: w.accessor(colors, 'VEC3'), JOINTS_0: w.accessor(joints, 'VEC4', 5123), WEIGHTS_0: w.accessor(weights, 'VEC4'),
  };
  const indices = w.accessor(triangles.flat().map((i) => [i]), 'SCALAR', 5125);
  const inverseBindMatrices = w.accessor(JOINTS.map(([, , [x, y, z]]) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1]), 'MAT4');
  w.json.nodes = [
    ...JOINTS.map(([name, parent, at], i) => {
      const from = parent === null ? [0, 0, 0] : JOINTS[jointIndex(parent)]![2];
      const children = JOINTS.flatMap(([, p], k) => (p === JOINTS[i]![0] ? [k] : []));
      return { name, translation: at.map((v, c) => v - from[c]!), ...(children.length ? { children } : {}) };
    }),
    { name: 'person', mesh: 0, skin: 0 },
  ];
  w.json.scenes = [{ nodes: [0, JOINTS.length] }];
  w.json.materials = [{ name: 'cloth and skin', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.75 } }];
  w.json.meshes = [{ name: 'person', primitives: [{ attributes, indices, material: 0, mode: 4 }] }];
  w.json.skins = [{ name: 'person', joints: JOINTS.map((_, i) => i), inverseBindMatrices, skeleton: 0 }];
  const times = Array.from({ length: Math.round(SPAN_S * KEYS_PER_S) + 1 }, (_, k) => k / KEYS_PER_S);
  const poses = times.map(poseAt);
  const input = w.accessor(times.map((t) => [t]), 'SCALAR', 5126, true);
  const samplers = [
    { input, output: w.accessor(poses.map((p) => p.hips), 'VEC3'), interpolation: 'LINEAR' },
    ...JOINTS.map(([name]) => ({ input, output: w.accessor(poses.map((p) => p.turns[name]!), 'VEC4'), interpolation: 'LINEAR' })),
  ];
  const channels = samplers.map((_, i) => ({ sampler: i, target: i === 0 ? { node: 0, path: 'translation' } : { node: i - 1, path: 'rotation' } }));
  w.json.animations = [{ name: 'walk', samplers, channels }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 526 redraft ac15: a walking person' };
  return w.bytes();
}

interface Posed { bones: Record<string, Vec3>; positions: Vec3[] }
interface Posing { at: (t: number) => Posed; soles: Record<Side, number[]> }

export function posing(glb: Buffer): Posing {
  const g = readGlb(glb);
  const clip = animationNamed(g, 'walk')!;
  const skin = g.json.skins[0];
  const { POSITION, JOINTS_0, WEIGHTS_0 } = g.json.meshes[0].primitives[0].attributes;
  const [rest, joints, weights, bind] = [POSITION, JOINTS_0, WEIGHTS_0, skin.inverseBindMatrices].map((i) => readAccessor(g, i)) as [number[][], number[][], number[][], Matrix[]];
  const sole = (x: number): number[] => rest.flatMap((p, v) => (p[1]! < ANKLE_Y / 2 && p[0]! * x > 0 ? [v] : []));
  const at = (t: number): Posed => {
    const worlds = worldMatrices(g, clip, t);
    const palette = (skin.joints as number[]).map((node, j) => multiply(worlds.get(node)!, bind[j]!));
    return {
      bones: Object.fromEntries(JOINTS.map(([name], i) => [name, positionOf(worlds.get(i)!)])),
      positions: rest.map((p, v) => [0, 1, 2].map((r) => joints[v]!.reduce((sum, j, k) => {
        const m = palette[j]!;
        return sum + weights[v]![k]! * (m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!);
      }, 0)) as Vec3),
    };
  };
  return { at, soles: { l: sole(1), r: sole(-1) } };
}
