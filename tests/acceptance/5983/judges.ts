import type { Box, Home } from './fixtures.ts';
import { word, type Result } from './stage.ts';

type Answer = Pick<Result, 'outcome' | 'testsRun' | 'failures'>;
export const within = (p: readonly number[], b: Box): boolean => p[0]! > b.x0 && p[0]! < b.x1 && p[1]! > b.y0 && p[1]! < b.y1;

export function gateFaults(r: Answer, played: number, name: string): string[] {
  const out: string[] = [];
  if (r.outcome === 'passed' || r.testsRun !== 0 || played !== 0) out.push(`units.self names ${name}, and the check counted ${r.testsRun} runs and played ${played}`);
  if (!r.failures.some((f) => f.message.startsWith('play.missing') && word(name).test(f.message))) out.push(`no play.missing failure names ${name}, which units.self names`);
  return out;
}

export type Homes = readonly Home[];
export type Positions = readonly (readonly (readonly number[])[])[];
export const arrival = (pos: Positions, box: Box, unit: number): number => pos.findIndex((p) => within(p[unit]!, box));
export function everyStep(pos: Positions, homes: Homes, regions: Record<string, Box>): number | undefined {
  const k = pos.findIndex((p) => homes.every((h) => within(p[h.unit]!, regions[h.region]!)));
  return k < 0 ? undefined : k;
}
export function plantedControlledOnly(pos: Positions, me: readonly number[], homes: Homes, regions: Record<string, Box>): number | undefined {
  const k = pos.findIndex((p, step) => homes.some((h) => h.unit === me[step] && within(p[h.unit]!, regions[h.region]!)));
  return k < 0 ? undefined : k;
}
export function goalFaults(goal: string, reported: number | undefined, pos: Positions, homes: Homes, regions: Record<string, Box>): string[] {
  const want = everyStep(pos, homes, regions);
  if (reported === want) return [];
  const away = reported === undefined ? [] : homes.filter((h) => !within(pos[reported]![h.unit]!, regions[h.region]!));
  const where = away.map((h) => `${h.name} (unit ${h.unit}) stands at ${pos[reported!]![h.unit]!.join(', ')}, outside ${h.region}`).join('; ');
  return [`${goal} is reported reached at step ${reported ?? 'none'}, not ${want ?? 'none'}${where ? `: ${where}` : ''}`];
}

export interface SelfFailure { step: number; value: number }
export function selfRead(me: readonly number[], alive: readonly (readonly number[])[]): SelfFailure | undefined {
  const step = me.findIndex((v, k) => !alive[k]![v]);
  return step < 0 ? undefined : { step, value: me[step]! };
}
export const plantedClamp = (me: readonly number[], alive: readonly (readonly number[])[]): SelfFailure | undefined =>
  selfRead(me.map((v, k) => Math.min(v, alive[k]!.length - 1)), alive);
export function selfFaults(messages: readonly string[], want: SelfFailure): string[] {
  const named = messages.some((m) => m.startsWith('play.self') && word(`step ${want.step}`).test(m) && word(String(want.value)).test(m));
  return named ? [] : [`self is ${want.value} at step ${want.step}, and no play.self failure names both`];
}
