import { expect } from 'vitest';
import {
  DOC, Pool, lockPlay, macOnly, openHub, ownPlay, playtestSpec, putPiece, ranNoStep, runCheck, shown, valuesOf,
  type CheckResult, type Hub, type Obj, type Played,
} from '../556/helpers.ts';
import { FORM, HERO, LEVEL, SEED, entriesOf, routePolicy, sidePlay } from './fixtures.ts';
import { runOf, sidePiece, word, type Run, type SidePiece } from './helpers.ts';
import type { Controller } from './programs.ts';
import type { Put } from './rules.ts';

export { lockPlay, macOnly, ownPlay, playtestSpec, ranNoStep, runCheck, shown, legalSpec, reachSpec, Pool } from '../556/helpers.ts';
export type { Hub, Obj, Played } from '../556/helpers.ts';

export const REQUIREMENT = 'REQ-939-PLAYTEST';
export const GATE_PLANT = 'side-pos-takes-vec3';
export const POS = `${HERO}.pos`;
export const PATHS = [POS, `${HERO}.won`, `${HERO}.alive`, `${HERO}.facing`];

export interface Measure { steps: number; want: number }
export interface Feel { rate: number; measures: Record<'to_run' | 'to_stop' | 'coyote' | 'buffer', Measure> }
export type Result = CheckResult & { feel?: Feel };

const DOCS = Object.values(DOC);
const kept = new Map<string, string>();
export function keep(o: SidePiece): string {
  const key = JSON.stringify([o.rate, o.controller ?? 'none', o.pos ?? 'vec2']);
  const known = kept.get(key);
  if (known) return known;
  expect(kept.size, 'this suite keeps at most as many pieces as the hub\'s grant names documents').toBeLessThan(DOCS.length);
  const at = putPiece(DOCS[kept.size]!, sidePiece(o));
  kept.set(key, at);
  return at;
}
export const keepSide = (rate: number, controller: Controller = 'none'): string => keep({ rate, controller });

export interface Stage { pool: Pool; hub: Hub; play: Obj }
let staged: Promise<Stage> | undefined;
export function stage(): Promise<Stage> {
  macOnly();
  return (staged ??= (async () => {
    const pool = await Pool.open(2, { keep: PATHS });
    return { pool, hub: await openHub(pool), play: await lockPlay(sidePlay()) };
  })());
}
export async function planted(plant: string): Promise<Pool> {
  try {
    return await Pool.open(1, { plant, keep: PATHS });
  } catch (e) {
    return expect.fail(`the replica takes the plant ${plant} (DEEP_DRIVE_PLANT, the env-plants build): ${String((e as Error)?.message ?? e).slice(0, 400)}`);
  }
}

export const routeInput = (piece: string, play: Obj, more: Obj = {}): Obj =>
  ({ piece, bots: [routePolicy()], runs: 2, seed: SEED, span: { steps: 360 }, goals: [{ name: 'exit', when: 'won >= 1', each: true }], play, ...more });
export const feelInput = (piece: string, play: Obj): Obj => ({ piece, bots: [routePolicy()], runs: 1, seed: SEED, span: 4, play });
export const feelSpec = (input: Obj): Obj => ({ ...playtestSpec(input), kind: 'side.feel', feel: { playtest: REQUIREMENT } });
export const runFeel = (hub: Hub, piece: string, play: Obj): Promise<Result> => runCheck(hub, feelSpec(feelInput(piece, play))) as Promise<Result>;

export const since = (pool: Pool, from: number): Played[] => pool.log.slice(from);
export const stepped = (plays: readonly Played[]): Played[] => plays.filter((p) => !ranNoStep(p));

export async function played(pool: Pool, at: string, rate: number, steps: number, puts: readonly Put[], more: Obj = {}): Promise<Run> {
  const reply = await ownPlay(pool, at, { seed: SEED, span: { steps }, track: entriesOf(puts, rate), values: PATHS, frames: [], ...more });
  expect(reply['steps'], `this suite's own play of ${at} ran ${steps} steps`).toBe(steps);
  return runOf((name, k) => valuesOf(reply, `${HERO}.${name}`)[k] as never, steps, `this suite's own play of ${at}`);
}

export function refusedBeforeAnyRun(r: CheckResult, plays: readonly Played[], what: string): string {
  expect(r.outcome, `${what} doesn't pass: ${shown(r)}`).not.toBe('passed');
  expect(r.testsRun, `${what} counts no run: ${shown(r)}`).toBe(0);
  expect(stepped(plays).map((p) => p.call), `${what}: no replica call played a step`).toEqual([]);
  expect(r.failures.length, `${what} says why: ${shown(r)}`).toBeGreaterThan(0);
  return r.failures.map((f) => f.message).join(' | ');
}
export const NAMES_FORM = /(^|[^0-9A-Za-z_.])side (form|interface)($|[^0-9A-Za-z_])/;
export const namesBot = (message: string, bot: string): boolean => word(bot).test(message);

export function failureOf(r: Result, test: string, what: string): string {
  const f = r.failures.find((x) => x.test === test && x.message.startsWith('side.feel:'));
  expect(f, `${what}: side.feel fails ${test} with a message that starts side.feel: ${shown(r)}`).toBeDefined();
  expect(word(test).test(f!.message), `the failure names ${test}: ${f!.message}`).toBe(true);
  return f!.message;
}
export function measuresOf(r: Result, what: string): Feel {
  const f = r.feel;
  expect(f !== undefined && typeof f.rate === 'number' && typeof f.measures === 'object' && f.measures !== null, `${what}: the result carries feel {rate, measures}: ${shown(r)}`).toBe(true);
  for (const m of ['to_run', 'to_stop', 'coyote', 'buffer'] as const) {
    expect([typeof f!.measures[m]?.steps, typeof f!.measures[m]?.want], `${what}: feel.measures.${m} is {steps, want}: ${JSON.stringify(f!.measures)}`).toEqual(['number', 'number']);
  }
  return f!;
}
export const FORM_OF = { form: FORM, level: LEVEL };
