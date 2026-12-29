export type V3 = [number, number, number];
export type Quat = [number, number, number, number];
export interface Box { min: V3; max: V3 }
export interface Place { pos: V3; heading: number; grade: number }

export const STRAIGHT = 60;
export const BEND_RADIUS = 25;
export const CLIMB = 30;
export const GATE_SIZE = 8;
const GATE_DEPTH = 2;
const STRAIGHT_SPANS = 30;
const BEND_SPANS = 42;

const bendLength = (climb: number): number => Math.PI * Math.hypot(BEND_RADIUS, climb / Math.PI);
export const lapLength = (climb: number): number => 2 * (STRAIGHT + bendLength(climb));

export function loopAt(climb: number, along: number): Place {
  const bend = bendLength(climb);
  const grade = Math.atan(climb / (Math.PI * BEND_RADIUS));
  let s = along;
  if (s < STRAIGHT) return { pos: [0, 0, s], heading: 0, grade: 0 };
  s -= STRAIGHT;
  if (s < bend) {
    const a = (Math.PI * s) / bend;
    return { pos: [BEND_RADIUS - BEND_RADIUS * Math.cos(a), (climb * a) / Math.PI, STRAIGHT + BEND_RADIUS * Math.sin(a)], heading: a, grade };
  }
  s -= bend;
  if (s < STRAIGHT) return { pos: [2 * BEND_RADIUS, climb, STRAIGHT - s], heading: Math.PI, grade: 0 };
  s -= STRAIGHT;
  const a = (Math.PI * s) / bend;
  return { pos: [BEND_RADIUS + BEND_RADIUS * Math.cos(a), climb * (1 - a / Math.PI), -BEND_RADIUS * Math.sin(a)], heading: Math.PI + a, grade: -grade };
}

export function loopLine(climb: number): V3[] {
  const bend = bendLength(climb);
  const points: V3[] = [];
  let from = 0;
  for (const [length, spans] of [[STRAIGHT, STRAIGHT_SPANS], [bend, BEND_SPANS], [STRAIGHT, STRAIGHT_SPANS], [bend, BEND_SPANS]] as const) {
    for (let k = 0; k < spans; k++) points.push(loopAt(climb, from + (length * k) / spans).pos);
    from += length;
  }
  return points;
}

export function gateAt(center: V3, through: 'x' | 'z'): Box {
  const half: V3 = through === 'x' ? [GATE_DEPTH / 2, GATE_SIZE / 2, GATE_SIZE / 2] : [GATE_SIZE / 2, GATE_SIZE / 2, GATE_DEPTH / 2];
  return {
    min: [center[0] - half[0], center[1] - half[1], center[2] - half[2]],
    max: [center[0] + half[0], center[1] + half[1], center[2] + half[2]],
  };
}

export const loopGates = (climb: number): Record<string, Box> => ({
  gate_1: gateAt([0, 0, STRAIGHT / 2], 'z'),
  gate_2: gateAt([0, 0, STRAIGHT], 'z'),
  gate_3: gateAt([BEND_RADIUS, climb / 2, STRAIGHT + BEND_RADIUS], 'x'),
  gate_4: gateAt([2 * BEND_RADIUS, climb, STRAIGHT], 'z'),
  gate_5: gateAt([2 * BEND_RADIUS, climb, STRAIGHT / 2], 'z'),
  gate_6: gateAt([2 * BEND_RADIUS, climb, 0], 'z'),
  gate_7: gateAt([BEND_RADIUS, climb / 2, -BEND_RADIUS], 'x'),
  gate_8: gateAt([0, 0, 0], 'z'),
});

export const RISING_LINE: V3[] = [[0, 0, 0], [0, 60, 240]];
export const RISING_GATES: Record<string, Box> = { gate_1: gateAt([0, 15, 60], 'z') };

export const inBox = (p: V3, b: Box): boolean => p.every((v, k) => v >= b.min[k]! && v <= b.max[k]!);

export function bendInMiddleThird([x, , z]: V3): 1 | 2 | null {
  const angle = z > STRAIGHT ? Math.atan2(z - STRAIGHT, BEND_RADIUS - x) : z < 0 ? Math.atan2(-z, x - BEND_RADIUS) : 0;
  if (angle < Math.PI / 3 || angle > (2 * Math.PI) / 3) return null;
  return z > STRAIGHT ? 1 : 2;
}

export function headingOf([x, y, z, w]: Quat): number {
  return (Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)) * 180) / Math.PI;
}
export const noseHeightOf = ([x, y, z, w]: Quat): number => 2 * (y * z - w * x);
export const leftBankOf = ([x, y, z, w]: Quat): number =>
  (Math.atan2(-2 * (x * y + w * z), 1 - 2 * (x * x + z * z)) * 180) / Math.PI;
