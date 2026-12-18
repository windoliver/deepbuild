import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { axisAngle, quatMultiply, type Quat, type Vec3 } from '../1988/glb.ts';
import { ANKLE_Y, ARM_OUT, HIP_X, LEG_OUT, SHIN, SIDES, THIGH, TOE_JOINT, sign, type Side } from './body.ts';
import { ease, type Curve } from './field.ts';

type Rows = Record<string, number[]>;
export const GAIT = JSON.parse(readFileSync(join(import.meta.dirname, 'gait.json'), 'utf8')) as { measured: Rows; captured: Rows };

export const CYCLE_S = 1.07;
export const TOE_OFF = 0.6;
const HALF_STEP_WIDTH = 0.05;
const TOE_OUT = 7;
const ARM_IN = 3;
const ARM_BACK = 4.5;
const ELBOW_EASED = 4;
const RAD = Math.PI / 180;

function periodic(percent: number[], values: number[]): Curve {
  const wraps = percent.at(-1)! - percent[0]! === 100;
  const x = wraps ? percent.slice(0, -1) : percent;
  const y = wraps ? [(values[0]! + values.at(-1)!) / 2, ...values.slice(1, -1)] : values;
  const n = x.length;
  const gap = x.map((v, i) => (i + 1 < n ? x[i + 1]! : x[0]! + 100) - v);
  const slope = y.map((v, i) => (y[(i + 1) % n]! - v) / gap[i]!);
  const rows = y.map((_, i) => {
    const before = (i + n - 1) % n;
    const row = new Array<number>(n + 1).fill(0);
    row[before]! += gap[before]!; row[i]! += 2 * (gap[before]! + gap[i]!); row[(i + 1) % n]! += gap[i]!; row[n] = 6 * (slope[i]! - slope[before]!);
    return row;
  });
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) if (i !== k) { const f = rows[i]![k]! / rows[k]![k]!; for (let j = k; j <= n; j++) rows[i]![j]! -= f * rows[k]![j]!; }
  const bend = rows.map((row, i) => row[n]! / row[i]!);
  return (phase) => {
    const at = x[0]! + ((((phase * 100 - x[0]!) % 100) + 100) % 100);
    let i = n - 1;
    while (x[i]! > at) i--;
    const [h, next] = [gap[i]!, (i + 1) % n];
    const b = (at - x[i]!) / h; const a = 1 - b;
    return a * y[i]! + b * y[next]! + (((a ** 3 - a) * bend[i]! + (b ** 3 - b) * bend[next]!) * h * h) / 6;
  };
}
const curvesOf = (rows: Rows): Record<string, Curve> => Object.fromEntries(Object.keys(rows).filter((k) => Array.isArray(rows[k]) && k !== 'percent').map((k) => [k, periodic(rows['percent']!, rows[k]!)]));
const measured = curvesOf(GAIT.measured);
const captured = curvesOf(GAIT.captured);

interface Leg { thigh: number; knee: number; ankle: number; pitch: number }
export function measuredLeg(phase: number): Leg {
  const thigh = measured['hip_flexion']!(phase) - measured['pelvic_tilt']!(phase);
  const [knee, ankle] = [measured['knee_flexion']!(phase), measured['ankle_dorsiflexion']!(phase)];
  return { thigh, knee, ankle, pitch: knee - thigh - ankle };
}
export const measuredArm = (side: Side, phase: number): { forward: number; out: number; elbow: number } => {
  const read = (what: string): number => captured[`${side === 'l' ? 'left' : 'right'}_${what}`]!(phase);
  const forward = read('arm_forward');
  return { forward: forward - ARM_BACK, out: read('arm_out') - ARM_IN, elbow: read('elbow') - ELBOW_EASED * ease(forward / 18) };
};

const pitched = (degrees: number, y: number, z: number): [number, number] => {
  const [c, s] = [Math.cos(degrees * RAD), Math.sin(degrees * RAD)];
  return [y * c - z * s, y * s + z * c];
};
const swap = (phase: number, f: Curve, by: 1 | -1): number => (f(phase) + by * f(phase + 0.5)) / 2;
const TILT = GAIT.measured['pelvic_tilt']!.slice(1).reduce((a, b) => a + b) / 25;
const pelvisAt = (phase: number): { turned: number; raised: number; tipped: number } => ({
  turned: swap(phase, measured['pelvic_rotation']!, -1), raised: swap(phase, measured['pelvic_obliquity']!, -1), tipped: swap(phase, measured['pelvic_tilt']!, 1) - TILT,
});

const HEEL = { y: 0.03, z: -0.041 };
const TIP = { y: 0.014, z: 0.195 };
const TOES_BEND = 43;
const flat = (phase: number): number => ease((phase - 0.04) / 0.08) * (1 - ease((phase - 0.3) / 0.14));
const clearing = (phase: number): number => ease((phase - 0.74) / 0.14) * (1 - ease((phase - 0.91) / 0.09));
const pitchAt = (phase: number): number => measuredLeg(phase).pitch * (1 - flat(phase)) - 3 * clearing(phase);
function bendAt(phase: number): number {
  if (phase > TOE_OFF) return bendAt(TOE_OFF) * (1 - 0.75 * ease((phase - TOE_OFF) / 0.16) - 0.25 * ease((phase - 0.84) / 0.16));
  const up = Math.max(0, pitchAt(phase));
  const near = Math.max(14 - Math.abs(up - TOES_BEND), 0) / 14;
  return phase < 0.3 ? 0 : Math.min(up, TOES_BEND) - near * near * 3.5;
}
function plantedAnkle(phase: number): [number, number] {
  const up = pitchAt(phase);
  if (up <= 0) {
    const [y, z] = pitched(up, ANKLE_Y - HEEL.y, -HEEL.z);
    return [HEEL.y + y, HEEL.z + HEEL.y * up * RAD + z];
  }
  const tipped = up - bendAt(phase);
  const [ballY, ballZ] = pitched(tipped, TOE_JOINT.y - TIP.y, TOE_JOINT.z - TIP.z);
  const [y, z] = pitched(up, ANKLE_Y - TOE_JOINT.y, -TOE_JOINT.z);
  return [TIP.y + ballY + y, TIP.z + TIP.y * tipped * RAD + ballZ + z];
}
export const PATH = { stride: 1.34, height: [0.92106, -0.01295, -0.00367, 0.00089, 0.0009, -0.00006, 0.00099, -0.00057, 0.00045], travel: [-0.31379, -0.0028, -0.00323, -0.0006, -0.00213, -0.00007, -0.0004] };
const waves = (series: number[], phase: number): number => series.reduce((sum, a, i) => sum + a * (i % 2 ? Math.cos : Math.sin)(4 * Math.PI * Math.ceil(i / 2) * phase + (i === 0 ? Math.PI / 2 : 0)), 0);
const swayAt = (phase: number): number => -0.018 * Math.cos(2 * Math.PI * (phase - 0.3));
const hipsAt = (phase: number): Vec3 => [swayAt(phase), waves(PATH.height, phase), PATH.stride * phase + waves(PATH.travel, phase)];

export const chained = (...qs: Quat[]): Quat => qs.reduce(quatMultiply);
export const inverse = ([x, y, z, w]: Quat): Quat => [-x, -y, -z, w];
const turnedBy = (q: Quat, [x, y, z]: Vec3): Vec3 => chained(q, [x, y, z, 0], inverse(q)).slice(0, 3) as Vec3;

export function reached([x, y, z]: Vec3): { aside: number; lean: number; bend: number } {
  const reach = Math.min(Math.hypot(x, y, z), 0.99998 * (THIGH + SHIN));
  const lead = Math.acos((reach ** 2 + THIGH ** 2 - SHIN ** 2) / (2 * THIGH * reach)) / RAD;
  return { aside: Math.atan2(x, -y) / RAD, lean: Math.atan2(z, Math.hypot(x, y)) / RAD + lead, bend: Math.acos((reach ** 2 - THIGH ** 2 - SHIN ** 2) / (2 * THIGH * SHIN)) / RAD };
}

const pelvisTurn = (phase: number): Quat => { const p = pelvisAt(phase); return chained(axisAngle('Y', p.turned), axisAngle('Z', -p.raised), axisAngle('X', p.tipped)); };
const KNEES_OUT = 0.6 * TOE_OUT;
type LegPose = ReturnType<typeof reached>;
function standing(phase: number): LegPose {
  const hip = turnedBy(pelvisTurn(phase), [-HIP_X, 0, 0]).map((v, c) => v + hipsAt(phase)[c]!) as Vec3;
  const [y, z] = plantedAnkle(phase);
  const ankle = turnedBy(axisAngle('Y', -TOE_OUT), [0, y, z]);
  const leg = reached(turnedBy(axisAngle('Y', KNEES_OUT), [ankle[0] - HALF_STEP_WIDTH - hip[0], ankle[1] - hip[1], ankle[2] - hip[2]]));
  const loaded = measuredLeg(phase).knee + 1.5 * (1 - ease(phase / 0.1));
  const given = (loaded - leg.bend) * (1 - ease((phase - 0.07) / 0.09));
  return { aside: leg.aside, lean: leg.lean + (given * SHIN) / (THIGH + SHIN), bend: leg.bend + given };
}
const owed = (phase: number): LegPose => { const { thigh, knee } = measuredLeg(phase); const leg = standing(phase); return { aside: leg.aside, lean: leg.lean - thigh, bend: leg.bend - knee }; };
const [LEAVING, BEFORE, LANDING] = [owed(TOE_OFF), owed(TOE_OFF - 1e-3), owed(0)];
function legAt(phase: number): LegPose {
  if (phase <= TOE_OFF) return standing(phase);
  const since = phase - TOE_OFF;
  const [gone, near, aired] = [ease(since / 0.14), ease((phase - 0.84) / 0.16), since / (1 - TOE_OFF)];
  const rest = (k: keyof LegPose): number => (LEAVING[k] + (LEAVING[k] - BEFORE[k]) * 1e3 * since) * (1 - gone) + LANDING[k] * near;
  const { thigh, knee } = measuredLeg(phase);
  return { aside: LEAVING.aside + (LANDING.aside - LEAVING.aside) * ease(aired) - 1.2 * Math.sin(Math.PI * aired) ** 2, lean: thigh + rest('lean') + 2.5 * clearing(phase), bend: Math.max(0, knee + rest('bend') + 2.5 * clearing(phase)) };
}

const halved = ([x, y, z, w]: Quat): Quat => { const n = Math.hypot(x, y, z, 1 + w); return [x / n, y / n, z / n, (1 + w) / n]; };

export const phaseOf = (side: Side, right: number): number => { const cycle = right + (side === 'l' ? 0.5 : 0); return cycle - Math.floor(cycle); };
export interface Pose { hips: Vec3; turns: Record<string, Quat> }
export function poseAt(right: number): Pose {
  const hips = hipsAt(right);
  const pelvis = pelvisTurn(right);
  const lean = captured['trunk_lean_forward']!(right); const aside = captured['trunk_lean_right']!(right);
  const counter = -4 * Math.cos(2 * Math.PI * (right - 0.04));
  const chest = chained(axisAngle('Y', counter), axisAngle('Z', -aside), axisAngle('X', lean));
  const spine = chained(pelvis, halved(chained(inverse(pelvis), chest)));
  const head = chained(axisAngle('Y', 0.15 * counter), axisAngle('Z', -0.2 * aside), axisAngle('X', 1 + 0.15 * lean));
  const neck = chained(chest, halved(chained(inverse(chest), head)));
  const turns: Record<string, Quat> = { hips: pelvis, spine: chained(inverse(pelvis), spine), chest: chained(inverse(spine), chest), neck: chained(inverse(chest), neck), head: chained(inverse(neck), head) };
  for (const side of SIDES) {
    const x = sign(side);
    const arm = measuredArm(side, right);
    const hang = axisAngle('Z', (-ARM_OUT / RAD) * x);
    const girdle = chained(chest, axisAngle('Y', -0.15 * (arm.forward + 2.5) * x));
    turns[`clavicle_${side}`] = chained(inverse(chest), girdle);
    const upper = chained(axisAngle('Z', arm.out * x), axisAngle('X', -arm.forward), axisAngle('Y', -18 * x));
    const reaching = (q: number): number => { const a = measuredArm(side, q); return a.forward + a.elbow; };
    const trail = -0.7 * (reaching(right + 0.01) - reaching(right - 0.01));
    turns[`upper_arm_${side}`] = chained(inverse(girdle), upper, hang);
    turns[`forearm_${side}`] = chained(inverse(hang), axisAngle('X', -arm.elbow), hang);
    turns[`hand_${side}`] = chained(inverse(hang), axisAngle('Z', -2 * x), axisAngle('X', -trail), hang);

    const phase = phaseOf(side, right);
    const heading = axisAngle('Y', TOE_OUT * x);
    const leg = legAt(phase);
    const stand = axisAngle('Z', (-LEG_OUT / RAD) * x);
    const thigh = chained(axisAngle('Y', KNEES_OUT * x), axisAngle('Z', -leg.aside * x), axisAngle('X', -leg.lean));
    const shin = chained(thigh, axisAngle('X', leg.bend));
    turns[`thigh_${side}`] = chained(inverse(pelvis), thigh, stand);
    turns[`shin_${side}`] = chained(inverse(stand), axisAngle('X', leg.bend), stand);
    turns[`foot_${side}`] = chained(inverse(chained(shin, stand)), heading, axisAngle('X', pitchAt(phase)));
    turns[`toes_${side}`] = axisAngle('X', -bendAt(phase));
    for (const [half, whole] of [['shoulder', 'upper_arm'], ['elbow', 'forearm'], ['hip', 'thigh'], ['knee', 'shin']]) turns[`${half}_${side}`] = halved(turns[`${whole}_${side}`]!);
  }
  return { hips, turns };
}
