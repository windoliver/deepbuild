import { G, firstFall, jumpSteps, landingAfter, rose, speedsOf } from './rules.ts';

const near = (a: number, b: number, tolerance: number): boolean => Math.abs(a - b) <= tolerance;
const show = (v: number): string => String(Math.round(v * 1e6) / 1e6);

export const LEDGE_TOP = 2;
export const LEDGE_UNDER = 1.8;
export const BOX = 0.5;
export const PEAK = 2.53;
export const LANDS = 125;
export const STRUCK_AT = 1.3;
export const STRUCK_STEP = 26;

export function judgeOneWay(bottom: readonly number[], top = LEDGE_TOP, under = LEDGE_UNDER, box = BOX): string[] {
  const out: string[] = [];
  if (!(bottom[0]! + box < under)) out.push(`the box starts with its top at ${show(bottom[0]! + box)} m, not under the ledge's underside at ${under} m`);
  const peak = Math.max(...bottom);
  const at = bottom.indexOf(peak);
  if (!(peak > top)) out.push(`the box never passes up through the ledge: its lowest point peaks at ${show(peak)} m at step ${at}, under the ledge's top at ${top} m`);
  if (!near(peak, PEAK, 0.005)) out.push(`the box's lowest point peaks at ${show(peak)} m at step ${at}, not about ${PEAK} m`);
  const landed = bottom.findIndex((v, k) => k > at && near(v, top, 0.001));
  if (landed < 0) out.push(`the box never lands with its lowest point on the ledge at ${top} m within 1 mm: it ends at ${show(bottom[bottom.length - 1]!)} m`);
  else {
    if (Math.abs(landed - LANDS) > 2) out.push(`the box lands on the ledge at step ${landed}, more than 2 steps from step ${LANDS} (the issue's 126 steps, 1.050 s)`);
    const left = bottom.findIndex((v, k) => k > landed && !near(v, top, 0.001));
    if (left >= 0) out.push(`the box leaves the ledge at step ${left}, its lowest point at ${show(bottom[left]!)} m`);
  }
  return out;
}

export function judgeStruck(bottom: readonly number[]): string[] {
  const out: string[] = [];
  const peak = Math.max(...bottom);
  const at = bottom.findIndex((v) => near(v, STRUCK_AT, 0.001));
  if (!near(peak, STRUCK_AT, 0.001)) out.push(`the box's lowest point peaks at ${show(peak)} m, not stopped at ${STRUCK_AT} m by the ledge's underside`);
  if (at !== STRUCK_STEP) out.push(`the box strikes the ledge's underside at step ${at}, not step ${STRUCK_STEP}`);
  if (!near(bottom[bottom.length - 1]!, 0, 0.001)) out.push(`the box ends with its lowest point at ${show(bottom[bottom.length - 1]!)} m, not back on the floor`);
  return out;
}

export const CLIMB_SPEED = 2;
export const CLIMBS = 240;
export const FALLS = -G / 120;
const climbing = (v: number): boolean => near(v, CLIMB_SPEED, 0.01 * CLIMB_SPEED);
export const stepsClimbed = (speed: readonly number[]): number => { const k = speed.findIndex((v) => !climbing(v)); return k < 0 ? speed.length : k; };

export function judgeLadder(speed: readonly number[]): string[] {
  const out: string[] = [];
  const left = stepsClimbed(speed);
  if (left === 0) return [`the body never rises at ${CLIMB_SPEED} m/s within 1%: its vertical speed at step 0 is ${show(speed[0]!)} m/s`];
  if (left === speed.length) return [`the body never leaves the ladder: it still rises at ${show(speed[speed.length - 1]!)} m/s at step ${speed.length - 1}`];
  if (Math.abs(left - CLIMBS) > 2) out.push(`the body leaves the ladder after ${left} steps, more than 2 from ${CLIMBS}`);
  if (!near(speed[left]!, FALLS, 5e-6)) out.push(`the body's vertical speed on step ${left}, the step after it left the ladder, is ${show(speed[left]!)} m/s, not ${show(FALLS)} m/s`);
  return out;
}

export function judgeFloats(speed: readonly number[]): string[] {
  const left = stepsClimbed(speed);
  if (left === 0 || left + 30 > speed.length) return [`the body left the ladder after ${left} steps of ${speed.length}, so 30 steps after it can't be read`];
  const moved = speed.findIndex((v, k) => k >= left && k < left + 30 && !near(v, 0, 1e-9));
  return moved < 0 ? [] : [`the body's vertical speed at step ${moved} is ${show(speed[moved]!)} m/s, not 0 for the 30 steps after it left the ladder at step ${left - 1}`];
}

export function judgeHold(speed: readonly number[], drift: readonly number[], from: number, steps = 120): string[] {
  if (drift.length < from + steps) return [`the hold is read for ${drift.length - from} steps, not ${steps}`];
  if (stepsClimbed(speed) !== from) return [`the body never climbed onto the ladder for ${from} steps before the hold: it rose at ${CLIMB_SPEED} m/s for ${stepsClimbed(speed)}`];
  const moved = drift.findIndex((v, k) => k >= from && k < from + steps && !near(v, 0, 0.001));
  return moved < 0 ? [] : [`the body's height has moved ${show(drift[moved]!)} m at step ${moved}, more than 1 mm, with climb at 0`];
}

export const RUN_SPEED = 6;
export function judgeSideMove(speed: readonly (readonly [number, number])[], release: number, flip: number): string[] {
  const out: string[] = [];
  const read = (k: number, body: 0 | 1, want: number, what: string): void => {
    const v = speed[k]?.[body];
    if (v === undefined || !near(v, want, 1e-9)) out.push(`${what} the speed reads ${v === undefined ? 'nothing' : show(v)} m/s at step ${k}, not ${show(want)} m/s within 1e-9`);
  };
  read(3, 0, 8 / 3, 'from rest with the stick held right, after 4 steps');
  read(8, 0, RUN_SPEED, 'from rest with the stick held right, after 9 steps');
  read(release - 1, 0, RUN_SPEED, 'on the step before the stick is released');
  read(release + 5, 0, 0, 'released at full speed, after 6 steps');
  if (speed[release + 4] && near(speed[release + 4]![0], 0, 1e-9)) out.push(`released at full speed, the speed already reads 0 at step ${release + 4}, after 5 steps`);
  read(flip - 1, 0, RUN_SPEED, 'on the step before the stick is flipped');
  read(flip + 2, 0, 0, 'flipped at full speed, after 3 steps');
  if (speed[flip + 1] && near(speed[flip + 1]![0], 0, 1e-9)) out.push(`flipped at full speed, the speed already reads 0 at step ${flip + 1}, after 2 steps`);
  read(8, 1, 3, 'in the air from rest, after 9 steps');
  return out;
}

export interface Probe { run: number; fall: number; landing: number }
export function probeOf(x: readonly number[], y: readonly number[], rate: number, startX: number, run: number): Probe {
  const fall = firstFall(y);
  return { run: speedsOf(x, rate, startX).findIndex((v) => v >= run - 1e-6), fall: fall - 1, landing: landingAfter(y, fall) };
}
export function judgeJumped(y: readonly number[], step: number, what: string): string[] {
  const jumps = jumpSteps(y);
  if (!rose(y, step)) return [`${what}: the body doesn't jump at step ${step} (it jumps at ${jumps.length ? `step ${jumps.join(', ')}` : 'no step'})`];
  return jumps.length === 1 ? [] : [`${what}: one press gives ${jumps.length} jumps, at steps ${jumps.join(', ')}`];
}
export function judgeNoJump(y: readonly number[], what: string): string[] {
  const jumps = jumpSteps(y);
  return jumps.length ? [`${what}: the body jumps at step ${jumps.join(', ')}`] : [];
}
