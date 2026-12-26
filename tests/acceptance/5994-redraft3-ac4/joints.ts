import { obj, type JsonObject, type V3 } from '../5994/helpers.ts';
import { PERSON_MAP } from '../5994/person.ts';

const FORWARD: V3 = [0, 0, 1];
const BACKWARD: V3 = [0, 0, -1];
const UPWARD: V3 = [0, 1, 0];

export type Fold = { toward: V3; min: number; max: number };
type Range = { swing: [number, number]; twist: [number, number] } | { hinge: Fold };
interface Joint { range: Range; tone: number; hz: number }
const cone = (swing: number, twist: number): Range => ({ swing: [swing, swing], twist: [-twist, twist] });

export const JOINTS_OF_A_PERSON: Record<string, Joint> = {
  hips: { range: cone(10, 10), tone: 0, hz: 0 },
  spine: { range: cone(25, 15), tone: 22.5, hz: 3 },
  chest: { range: cone(25, 25), tone: 22.5, hz: 3 },
  neck: { range: cone(25, 35), tone: 2, hz: 3 },
  head: { range: cone(25, 40), tone: 1.5, hz: 3 },
  upper_arm: { range: cone(90, 60), tone: 3.5, hz: 2 },
  forearm: { range: { hinge: { toward: FORWARD, min: 0, max: 145 } }, tone: 2.5, hz: 2 },
  thigh: { range: cone(50, 35), tone: 15, hz: 2 },
  shin: { range: { hinge: { toward: BACKWARD, min: 0, max: 140 } }, tone: 10, hz: 2 },
  foot: { range: { hinge: { toward: UPWARD, min: -50, max: 20 } }, tone: 5, hz: 3 },
};
export const jointOf = (bone: string): Joint => JOINTS_OF_A_PERSON[bone.replace(/_[lr]$/, '')]!;

const sizeOf = (bone: string): JsonObject => {
  const { radius, length, mass } = obj(PERSON_MAP[bone], bone);
  return { radius: radius!, ...(length === undefined ? {} : { length }), mass: mass! };
};
export const LIVING_MAP: JsonObject = Object.fromEntries(Object.keys(PERSON_MAP).map((bone) => {
  const { range, tone, hz } = jointOf(bone);
  return [bone, { ...sizeOf(bone), ...range, mode: tone === 0 ? 'free' : { driven: { hz, damping_ratio: 1, max_torque: tone } } }];
}));
