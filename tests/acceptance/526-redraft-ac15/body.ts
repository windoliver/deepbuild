import type { Vec3 } from '../1988/glb.ts';
import { ball, clamp, cone, creases, ease, eased, joined, loft, lying, meshed, mirrored, paired, placed, within, without, worn, type Field, type Surface } from './field.ts';

export type Side = 'l' | 'r';
export const SIDES = ['l', 'r'] as const;
export const sign = (side: Side): number => (side === 'l' ? 1 : -1);

export const THIGH = 0.4288;
export const SHIN = 0.4305;
export const ANKLE_Y = 0.085;
export const HIP_X = 0.0875;
export const SHOULDER: Vec3 = [0.184, 1.412, -0.018];
const UPPER_ARM = 0.3255;
const FOREARM = 0.2555;
export const ARM_OUT = (40 * Math.PI) / 180;
export const LEG_OUT = (6 * Math.PI) / 180;
const HIP_Y = ANKLE_Y + (SHIN + THIGH) * Math.cos(LEG_OUT);
export const TOE_JOINT = { y: 0.022, z: 0.128 };
const HEAD_BACK = 0.022;

const down = (from: Vec3, length: number, outward: number): Vec3 => [from[0] + length * Math.sin(outward), from[1] - length * Math.cos(outward), from[2]];
const HIP: Vec3 = [HIP_X, HIP_Y, 0];
const KNEE = down(HIP, THIGH, LEG_OUT);
const ANKLE = down(KNEE, SHIN, LEG_OUT);
const ELBOW = down(SHOULDER, UPPER_ARM, ARM_OUT);
const WRIST = down(ELBOW, FOREARM, ARM_OUT);

export const JOINTS: { name: string; parent: string | null; at: Vec3 }[] = [
  { name: 'hips', parent: null, at: [0, HIP_Y, 0] },
  { name: 'spine', parent: 'hips', at: [0, 1.06, -0.02] },
  { name: 'chest', parent: 'spine', at: [0, 1.22, -0.025] },
  { name: 'neck', parent: 'chest', at: [0, 1.49, -0.052] },
  { name: 'head', parent: 'neck', at: [0, 1.6, -0.034] },
  ...SIDES.flatMap((side) => {
    const on = ([x, y, z]: Vec3): Vec3 => [x * sign(side), y, z];
    const joint = (name: string, parent: string, at: Vec3) => ({ name: `${name}_${side}`, parent, at: on(at) });
    return [
      joint('clavicle', 'chest', [0.03, 1.43, -0.02]), joint('shoulder', `clavicle_${side}`, SHOULDER), joint('upper_arm', `clavicle_${side}`, SHOULDER), joint('elbow', `upper_arm_${side}`, ELBOW),
      joint('forearm', `upper_arm_${side}`, ELBOW), joint('hand', `forearm_${side}`, WRIST),
      joint('hip', 'hips', HIP), joint('thigh', 'hips', HIP), joint('knee', `thigh_${side}`, KNEE),
      joint('shin', `thigh_${side}`, KNEE), joint('foot', `shin_${side}`, ANKLE), joint('toes', `foot_${side}`, [ANKLE[0], TOE_JOINT.y, TOE_JOINT.z]),
    ];
  }),
];
export const jointIndex = (name: string): number => JOINTS.findIndex((j) => j.name === name);

const SKIN: Vec3 = [0.5, 0.25, 0.155];
const HAIR: Vec3 = [0.035, 0.02, 0.013];
const KNIT: Vec3 = [0.12, 0.2, 0.15];
const DENIM: Vec3 = [0.028, 0.045, 0.085];
const LEATHER: Vec3 = [0.1, 0.045, 0.02];
const SOLE: Vec3 = [0.5, 0.44, 0.34];
const EYE: Vec3 = [0.42, 0.36, 0.32];
const IRIS: Vec3 = [0.025, 0.014, 0.01];

const upright = (f: Field): Field => (x, y, z) => f(x, y, z + HEAD_BACK * clamp((y - 1.44) / 0.14));
const skull = joined(0.03, ball([0, 1.684, -0.004], [0.0755, 0.083, 0.097]), ball([0, 1.66, 0.028], [0.066, 0.08, 0.067]));
const face = joined(0.028,
  skull,
  ball([0, 1.615, 0.034], [0.056, 0.07, 0.056]),
  cone([0, 1.563, 0.067], [0, 1.573, 0.058], 0.019, 0.03),
  ball([0, 1.594, 0.054], [0.032, 0.027, 0.035]),
  cone([0.05, 1.6, 0.004], [0.018, 1.562, 0.066], 0.018, 0.019),
  cone([-0.05, 1.6, 0.004], [-0.018, 1.562, 0.066], 0.018, 0.019));
const throat = joined(0.03,
  cone([0, 1.44, -0.05], [0, 1.61, -0.018], 0.056, 0.049),
  cone([0.018, 1.44, 0.006], [0.046, 1.6, -0.02], 0.013, 0.013),
  cone([-0.018, 1.44, 0.006], [-0.046, 1.6, -0.02], 0.013, 0.013));
const features = joined(0.009,
  joined(0.025, face, throat),
  cone([0, 1.664, 0.0935], [0, 1.6235, 0.1075], 0.007, 0.0108),
  cone([0.0105, 1.6205, 0.0975], [-0.0105, 1.6205, 0.0975], 0.0085, 0.0085),
  cone([0.02, 1.676, 0.084], [0.046, 1.674, 0.07], 0.009, 0.007),
  cone([-0.02, 1.676, 0.084], [-0.046, 1.674, 0.07], 0.009, 0.007),
  paired(0.004, cone([0.019, 1.5915, 0.0835], [0.003, 1.5945, 0.0925], 0.0035, 0.0052)),
  cone([0.013, 1.583, 0.0865], [-0.013, 1.583, 0.0865], 0.0058, 0.0058));
const sockets = paired(0.004, ball([0.0315, 1.657, 0.0965], [0.0175, 0.007, 0.0145]));
const EYEBALL: Vec3 = [0.031, 1.6572, 0.0728];
const ears = paired(0.004, joined(0.006, ball([0.078, 1.65, -0.008], [0.0075, 0.03, 0.017]), ball([0.074, 1.63, 0], [0.007, 0.014, 0.01])));
const head = upright(joined(0.008, without(0.012, features, sockets), ears));

const hairline = eased([[-0.1, 1.594], [-0.07, 1.594], [-0.045, 1.614], [-0.028, 1.645], [-0.01, 1.67], [0.006, 1.664], [0.016, 1.646], [0.026, 1.652], [0.045, 1.692], [0.065, 1.718], [0.1, 1.726]], 1);
const scalp = joined(0.025, face, throat);
const hair = upright((x, y, z) => { const above = y - hairline(z); return scalp(x, y, z) + 0.004 - 0.015 * ease(above / 0.045) + 0.022 * ease(-above / 0.04); });

const arm = worn(loft([
  [-0.572, 0, 0.002, 0.033, 0.036, 0.034], [-0.55, 0, 0.002, 0.034, 0.037, 0.035], [-0.48, 0, 0.002, 0.039, 0.041, 0.039], [-0.39, 0.001, 0.002, 0.045, 0.047, 0.044],
  [-0.3255, 0, -0.002, 0.043, 0.044, 0.047], [-0.24, 0, 0.001, 0.045, 0.048, 0.047], [-0.14, 0.001, 0.002, 0.049, 0.055, 0.052], [-0.06, -0.003, 0, 0.049, 0.056, 0.055],
  [0, -0.011, 0, 0.0415, 0.052, 0.053], [0.03, -0.018, 0, 0.03, 0.04, 0.041],
], 0.012), creases(-0.325, 0.045, 0.036, 0.0018, 0.35, 1), creases(-0.525, 0.04, 0.026, 0.0018, 0.1, 1));
const trunk = worn(loft([
  [0.925, 0, 0, 0.182, 0.107, 0.142], [0.965, 0, 0, 0.18, 0.11, 0.139], [1.02, 0, 0, 0.169, 0.113, 0.118], [1.09, 0, 0, 0.16, 0.117, 0.104], [1.16, 0, 0, 0.159, 0.117, 0.107],
  [1.24, 0, 0, 0.164, 0.114, 0.12], [1.31, 0, 0, 0.169, 0.107, 0.131], [1.37, 0, 0, 0.163, 0.097, 0.136], [1.42, 0, -0.004, 0.14, 0.073, 0.127], [1.46, 0, -0.016, 0.104, 0.05, 0.099],
  [1.5, 0, -0.03, 0.074, 0.045, 0.068], [1.54, 0, -0.03, 0.07, 0.045, 0.068],
], 0.012, 2.3), creases(1.07, 0.06, 0.052, 0.002, 0.15, -1), creases(1.04, 0.05, 0.06, 0.0018, 0.3, 1));
const yoke = paired(0.03, cone([0.035, 1.48, -0.05], [0.16, 1.418, -0.022], 0.037, 0.041));
const pecs = paired(0.05, ball([0.068, 1.35, 0.03], [0.092, 0.085, 0.056]));
const neckline: Field = (_, y, z) => (y - 1.484 + 0.3 * (z + 0.045)) * 0.96;
const top = within(0.01, joined(0.035, joined(0.06, trunk, yoke, pecs), paired(0.01, placed(arm, SHOULDER, ARM_OUT))), neckline);

const leg = worn(loft([
  [-0.84, 0, 0.004, 0.0515, 0.053, 0.054], [-0.8, 0, 0.002, 0.051, 0.0515, 0.054], [-0.72, 0, -0.001, 0.0525, 0.051, 0.057], [-0.62, 0, -0.002, 0.0555, 0.0515, 0.0625], [-0.54, 0, -0.001, 0.0575, 0.054, 0.064],
  [-0.47, 0, 0.001, 0.0595, 0.058, 0.0615], [-0.425, 0, 0.002, 0.0612, 0.0615, 0.0605], [-0.38, 0, 0.002, 0.0635, 0.0655, 0.0615], [-0.3, -0.002, 0.002, 0.069, 0.073, 0.067],
  [-0.18, -0.003, 0, 0.078, 0.082, 0.078], [-0.08, -0.002, -0.003, 0.086, 0.088, 0.088], [0, 0, -0.005, 0.084, 0.086, 0.088], [0.05, -0.008, -0.005, 0.07, 0.075, 0.08],
], 0.01), creases(-0.43, 0.045, 0.036, 0.0016, 0.3, -1), creases(-0.785, 0.045, 0.034, 0.0026, 0.35, 1), creases(-0.77, 0.04, 0.038, 0.0016, -0.3, -1), creases(-0.05, 0.06, 0.045, 0.0028, 0.7, 1), creases(-0.1, 0.05, 0.04, 0.0025, -0.4, -1));
const pelvis = loft([[0.85, 0, -0.01, 0.1, 0.07, 0.1], [0.9, 0, -0.003, 0.158, 0.086, 0.112], [0.945, 0, 0, 0.169, 0.094, 0.118], [1, 0, 0, 0.16, 0.098, 0.108], [1.06, 0, 0, 0.15, 0.098, 0.09]], 0.02, 2.2);
const seat = paired(0.02, ball([0.066, 0.912, -0.05], [0.076, 0.084, 0.078]));
const trousers = joined(0.03, pelvis, seat, paired(0.03, placed(leg, HIP, LEG_OUT)));

const fingers = [[0.0262, 0.071, 0.0084], [0.0092, 0.079, 0.0088], [-0.008, 0.074, 0.0085], [-0.0238, 0.059, 0.0076]].map(([z, long, thick]) => {
  const points: Vec3[] = [[0.001, -0.074, z!]];
  for (const [share, curl] of [[0.46, 12], [0.31, 25], [0.23, 36]] as const) {
    const [x, y, at] = points.at(-1)!;
    points.push([x - share * long! * Math.sin((curl * Math.PI) / 180), y - share * long! * Math.cos((curl * Math.PI) / 180), at - 0.05 * share * z!]);
  }
  return joined(0.0015, ...[0, 1, 2].map((k) => cone(points[k]!, points[k + 1]!, thick! - 0.0007 * k, thick! - 0.0007 * (k + 1))));
});
const thumb = joined(0.006, cone([-0.006, -0.028, 0.022], [-0.018, -0.068, 0.041], 0.0125, 0.0105), cone([-0.018, -0.068, 0.041], [-0.026, -0.098, 0.039], 0.0102, 0.0082));
const palm = loft([[-0.094, -0.002, 0.001, 0.009, 0.034, 0.033], [-0.07, 0, 0.001, 0.0135, 0.036, 0.034], [-0.04, 0, 0.001, 0.016, 0.033, 0.032], [0, 0, 0, 0.0185, 0.0265, 0.0255], [0.035, 0, 0, 0.017, 0.022, 0.022]], 0.01, 2.4);
const hand = joined(0.016, joined(0.02, palm, joined(0.005, ...fingers)), thumb);

const sole = lying(loft([
  [-0.071, 0, 0.026, 0.018, 0.004, 0.006], [-0.064, 0, 0.022, 0.027, 0.004, 0.0155], [-0.05, 0, 0.015, 0.034, 0.011, 0.0155], [-0.035, 0, 0.013, 0.037, 0.013, 0.013], [0.02, 0.001, 0.013, 0.035, 0.013, 0.013],
  [0.08, 0, 0.013, 0.042, 0.013, 0.013], [0.128, -0.001, 0.013, 0.048, 0.013, 0.013], [0.165, -0.004, 0.013, 0.046, 0.013, 0.012], [0.19, -0.007, 0.0145, 0.037, 0.0115, 0.011], [0.205, -0.009, 0.017, 0.025, 0.008, 0.008], [0.211, -0.01, 0.019, 0.014, 0.005, 0.005],
], 0.004, 4));
const upper = joined(0.02,
  lying(loft([
    [-0.066, 0, 0.04, 0.02, 0.022, 0.02], [-0.05, 0, 0.03, 0.031, 0.05, 0.016], [-0.02, 0, 0.025, 0.035, 0.065, 0.013], [0.03, 0.001, 0.02, 0.035, 0.07, 0.009], [0.08, 0, 0.02, 0.04, 0.05, 0.009],
    [0.128, -0.001, 0.02, 0.045, 0.034, 0.009], [0.165, -0.004, 0.02, 0.043, 0.028, 0.009], [0.19, -0.007, 0.021, 0.034, 0.021, 0.008], [0.206, -0.009, 0.021, 0.018, 0.011, 0.006],
  ], 0.008, 2.4)),
  loft([[0.045, 0, -0.012, 0.036, 0.05, 0.044], [0.085, 0, -0.008, 0.036, 0.046, 0.042], [0.13, 0, -0.004, 0.037, 0.041, 0.043], [0.165, 0.002, -0.003, 0.037, 0.041, 0.043]], 0.01));

type Shares = [string, number][];
const along = (at: Vec3, outward: number, [x, y]: Vec3): number => (x - at[0]) * Math.sin(outward) - (y - at[1]) * Math.cos(outward);
const turning = (share: number, before: string, half: string, after: string): Shares => (share < 0.5 ? [[before, 1 - 2 * share], [half, 2 * share]] : [[half, 2 - 2 * share], [after, 2 * share - 1]]);
const chained = (outer: Shares, inner: Shares, held: string): Shares => [...outer.filter(([n]) => n !== held), ...inner.map(([n, w]): [string, number] => [n, w * outer.reduce((sum, [o, v]) => sum + (o === held ? v : 0), 0)])];

const trunkShares = (p: Vec3): Shares => {
  const [low, high, up] = [ease((p[1] - 1.0) / 0.12), ease((p[1] - 1.14) / 0.16), ease((p[1] - 1.46) / 0.07)];
  return [['hips', 1 - low], ['spine', low * (1 - high)], ['chest', low * high * (1 - up)], ['neck', low * high * up]];
};
const armShares = (p: Vec3, s: Side): Shares => {
  const far = along(SHOULDER, ARM_OUT, p);
  const off = Math.hypot(p[0] - SHOULDER[0] - Math.max(0, far) * Math.sin(ARM_OUT), p[1] - SHOULDER[1] + Math.max(0, far) * Math.cos(ARM_OUT), p[2] - SHOULDER[2]);
  const taken = ease((p[0] - 0.1) / 0.13) * (1 - ease((off - 0.065) / 0.06));
  const bent = ease((along(ELBOW, ARM_OUT, p) + 0.05) / 0.1);
  const swung = ease((p[0] - 0.03) / 0.1) * ease((p[1] - 1.3) / 0.1);
  return chained(chained(turning(taken, `clavicle_${s}`, `shoulder_${s}`, `upper_arm_${s}`), [['chest', 1 - swung], [`clavicle_${s}`, swung]], `clavicle_${s}`), turning(bent, `upper_arm_${s}`, `elbow_${s}`, `forearm_${s}`), `upper_arm_${s}`);
};
const legShares = (p: Vec3, s: Side): Shares => {
  const taken = ease((-(p[1] - HIP_Y) * 0.94 + (p[0] - HIP_X) * 0.34 + 0.05) / 0.14);
  const bent = ease((along(KNEE, LEG_OUT, p) + 0.055) / 0.11);
  return chained(turning(taken, 'hips', `hip_${s}`, `thigh_${s}`), turning(bent, `thigh_${s}`, `knee_${s}`, `shin_${s}`), `thigh_${s}`);
};
const scaled = (shares: Shares, by: number): Shares => shares.map(([n, w]) => [n, w * by]);
const bySide = (p: Vec3, seam: number, f: (p: Vec3, s: Side) => Shares): Shares => SIDES.flatMap((s) => scaled(f([p[0] * sign(s), p[1], p[2]], s), seam === 0 ? +(p[0] * sign(s) >= 0) : ease(0.5 + (p[0] * sign(s)) / (2 * seam))));

const topShares = (p: Vec3): Shares => chained(bySide(p, 0, armShares), trunkShares(p), 'chest');
const headShares = (p: Vec3): Shares => { const [low, high] = [ease((p[1] - 1.45) / 0.06), ease((p[1] - 1.52) / 0.08 - 0.25 * ease((p[2] + HEAD_BACK) / 0.05))]; return [['chest', 1 - low], ['neck', low * (1 - high)], ['head', low * high]]; };
const footShares = (s: Side) => (p: Vec3): Shares => { const toes = ease((p[2] - TOE_JOINT.z + 0.045) / 0.045); const shaft = ease((p[1] - 0.095) / 0.05); return [[`foot_${s}`, (1 - toes) * (1 - shaft)], [`shin_${s}`, (1 - toes) * shaft], [`toes_${s}`, toes]]; };

interface Piece { field: Field; low: Vec3; high: Vec3; cell: number; color: (p: Vec3) => Vec3; shares: (p: Vec3) => Shares }
const plain = (c: Vec3) => (): Vec3 => c;
const only = (name: string) => (): Shares => [[name, 1]];
const at = (f: Field, [x0, y0, z0]: Vec3): Field => (x, y, z) => f(x - x0, y - y0, z - z0);

const faceColor = ([x, y, z]: Vec3): Vec3 => {
  const front = z + HEAD_BACK;
  const brow = ease((0.0055 - Math.abs(y - 1.679 + 0.1 * Math.max(0, Math.abs(x) - 0.034))) / 0.003) * ease((Math.abs(x) - 0.012) / 0.006) * ease((0.052 - Math.abs(x)) / 0.006) * ease((front - 0.05) / 0.01);
  const mouth = ease((0.027 - Math.abs(x)) / 0.008) * ease((front - 0.07) / 0.01);
  const lips = ease((0.0095 - Math.abs(y - 1.5885)) / 0.004) * mouth;
  const parting = ease((0.0032 - Math.abs(y - 1.5885 - 0.8 * x * x)) / 0.003) * mouth;
  const toward = (from: Vec3, to: Vec3, share: number): Vec3 => from.map((v, c) => v + (to[c]! - v) * share) as Vec3;
  return toward(toward(toward(SKIN, [0.055, 0.032, 0.02], 0.75 * brow), [0.4, 0.135, 0.095], 0.65 * lips), [0.12, 0.035, 0.028], 0.75 * parting);
};

const PIECES: Piece[] = [
  { field: head, low: [-0.1, 1.44, -0.145], high: [0.1, 1.79, 0.12], cell: 0.0035, color: faceColor, shares: headShares },
  { field: hair, low: [-0.1, 1.56, -0.15], high: [0.1, 1.8, 0.1], cell: 0.005, color: plain(HAIR), shares: headShares },
  { field: top, low: [-0.64, 0.9, -0.17], high: [0.64, 1.54, 0.16], cell: 0.008, color: plain(KNIT), shares: topShares },
  { field: trousers, low: [-0.26, 0.085, -0.16], high: [0.26, 1.08, 0.13], cell: 0.008, color: plain(DENIM), shares: (p) => bySide(p, 0.03, legShares) },
  ...SIDES.flatMap((side): Piece[] => {
    const turned = (f: Field): Field => (side === 'l' ? f : mirrored(f));
    const box = (low: Vec3, high: Vec3): { low: Vec3; high: Vec3 } => (side === 'l' ? { low, high } : { low: [-high[0], low[1], low[2]], high: [-low[0], high[1], high[2]] });
    const [fx, wx, wy] = [ANKLE[0], WRIST[0], WRIST[1]];
    return [
      { field: turned(placed(hand, WRIST, ARM_OUT)), ...box([wx - 0.07, wy - 0.18, -0.08], [wx + 0.16, wy + 0.06, 0.07]), cell: 0.004, color: plain(SKIN), shares: only(`hand_${side}`) },
      { field: turned(at(sole, [fx, 0, 0])), ...box([fx - 0.06, -0.01, -0.085], [fx + 0.06, 0.04, 0.225]), cell: 0.005, color: plain(SOLE), shares: footShares(side) },
      { field: turned(at(upper, [fx, 0, 0])), ...box([fx - 0.06, 0, -0.085], [fx + 0.06, 0.185, 0.225]), cell: 0.005, color: plain(LEATHER), shares: footShares(side) },
      { field: turned(upright(ball(EYEBALL, [0.0122, 0.0122, 0.0122]))), ...box([0.014, 1.64, 0.035], [0.048, 1.673, 0.07]), cell: 0.0015, color: ([x, y]) => (Math.hypot(Math.abs(x) - EYEBALL[0], y - EYEBALL[1]) < 0.0056 ? IRIS : EYE), shares: only('head') },
    ];
  }),
];

export interface Body extends Surface { colors: Vec3[]; joints: number[][]; weights: number[][] }
export function body(pieces = PIECES): Body {
  const out: Body = { positions: [], normals: [], triangles: [], colors: [], joints: [], weights: [] };
  for (const { field, low, high, cell, color, shares } of pieces) {
    const base = out.positions.length;
    const mesh = meshed(field, low, high, cell);
    for (const t of mesh.triangles) out.triangles.push(t.map((i) => i + base) as Vec3);
    mesh.positions.forEach((p, i) => {
      const kept = shares(p).filter(([, w]) => w > 1e-4).toSorted((a, b) => b[1] - a[1]).slice(0, 4);
      const total = kept.reduce((sum, [, w]) => sum + w, 0);
      out.positions.push(p); out.normals.push(mesh.normals[i]!); out.colors.push(color(p));
      out.joints.push([0, 1, 2, 3].map((k) => (kept[k] ? jointIndex(kept[k][0]) : 0)));
      out.weights.push([0, 1, 2, 3].map((k) => (kept[k]?.[1] ?? 0) / total));
    });
  }
  return out;
}
