import { positionOf, type Matrix, type Vec3 } from '../1988/glb.ts';
import { SIDES, sign, type Side } from './body.ts';
import { GAIT } from './gait.ts';

type Bones = Record<string, Matrix>;
export interface Walk { bonesAt: (t: number) => Bones; strike: Record<Side, number>; cycle: number }
const DEG = 180 / Math.PI;

const along = (bones: Bones, from: string, to: string): Vec3 => positionOf(bones[to]!).map((v, c) => v - positionOf(bones[from]!)[c]!) as Vec3;
const forwardOf = ([, y, z]: Vec3): number => Math.atan2(z, -y) * DEG;
export function legOf(bones: Bones, side: Side): { thigh: number; knee: number; ankle: number; pitch: number } {
  const thigh = forwardOf(along(bones, `thigh_${side}`, `shin_${side}`));
  const shank = forwardOf(along(bones, `shin_${side}`, `foot_${side}`));
  const foot = bones[`foot_${side}`]!;
  const pitch = Math.atan2(-foot[9]!, foot[10]!) * DEG;
  return { thigh, knee: thigh - shank, ankle: -pitch - shank, pitch };
}
export function armOf(bones: Bones, side: Side): { forward: number; out: number; elbow: number } {
  const [upper, lower] = [along(bones, `upper_arm_${side}`, `forearm_${side}`), along(bones, `forearm_${side}`, `hand_${side}`)];
  const dot = upper.reduce((sum, v, c) => sum + v * lower[c]!, 0);
  return { forward: forwardOf(upper), out: Math.atan2(upper[0] * sign(side), -upper[1]) * DEG, elbow: Math.acos(dot / Math.hypot(...upper) / Math.hypot(...lower)) * DEG };
}

const faultsOf = (what: string, gaps: [number, number][], each: number, rms: number): string[] => {
  const root = Math.sqrt(gaps.reduce((sum, [, gap]) => sum + gap * gap, 0) / gaps.length);
  return [
    ...gaps.filter(([, gap]) => !(Math.abs(gap) <= each)).map(([percent, gap]) => `${what} at ${percent}% is ${gap.toFixed(1)} degrees off the measured mean`),
    ...(root <= rms ? [] : [`${what} is ${root.toFixed(1)} degrees off the measured mean by root mean square`]),
  ];
};
export function legFaults({ bonesAt, strike, cycle }: Walk): string[] {
  const { percent, hip_flexion, pelvic_tilt, knee_flexion, ankle_dorsiflexion } = GAIT.measured as Record<string, number[]>;
  return SIDES.flatMap((side) => {
    const gaps = percent!.slice(0, 25).map((p, i) => {
      const got = legOf(bonesAt(strike[side] + (p / 100) * cycle), side);
      const thigh = hip_flexion![i]! - pelvic_tilt![i]!;
      const want = { thigh, knee: knee_flexion![i]!, ankle: ankle_dorsiflexion![i]!, pitch: knee_flexion![i]! - thigh - ankle_dorsiflexion![i]! };
      return { p, thigh: got.thigh - want.thigh, knee: got.knee - want.knee, ankle: got.ankle - want.ankle, pitch: got.pitch - want.pitch };
    });
    return (['thigh', 'knee', 'ankle', 'pitch'] as const).flatMap((k) => faultsOf(`the ${side} ${k === 'pitch' ? "foot's pitch" : k === 'thigh' ? "thigh's lean" : k}`, gaps.map((g) => [g.p, g[k]]), 7, 4));
  });
}
