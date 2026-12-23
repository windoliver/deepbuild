import { FLICKS } from './judge.ts';
import type { PlayAnswer, RaceField } from './types.ts';

const metres = (v: number): string => v.toFixed(2);

export function raceBroken(answer: PlayAnswer): { code: string; what: string }[] {
  return (answer.race ?? []).flatMap((car) => [
    ...(car.off ? [{ code: 'race.on_course', what: `${car.body}'s chassis centre is ${metres(car.off.by)} m from the line at step ${car.off.step}, past the ${metres(car.off.most)} m that half the course's width less half the car's leaves it` }] : []),
    ...(car.ram ? [{ code: 'race.ram', what: `${car.body} hit ${car.ram.car}, ahead of it and under 1 m/s, at step ${car.ram.step}` }] : []),
  ]);
}

export const lapsOf = (field: RaceField): number => field.laps ?? 1;

function spreadOf(answer: PlayAnswer, laps: number): number | undefined {
  const home = (answer.race ?? []).map((car) => car.laps[laps - 1]);
  if (!home.length || home.some((k) => k === undefined)) return undefined;
  return ((Math.max(...(home as number[])) - Math.min(...(home as number[]))) * answer.step) / FLICKS;
}

export function inField(answer: PlayAnswer, field: RaceField): boolean {
  const spread = spreadOf(answer, lapsOf(field));
  return spread !== undefined && spread >= field.spread[0] && spread <= field.spread[1];
}

export function fieldRead(answer: PlayAnswer, field: RaceField): string {
  const laps = lapsOf(field);
  const spread = spreadOf(answer, laps);
  if (spread !== undefined) return `${metres(spread)} s`;
  const out = (answer.race ?? []).filter((car) => car.laps.length < laps).map((car) => car.body);
  return out.length ? `${out.join(', ')} not home after ${laps} laps` : 'no race';
}
