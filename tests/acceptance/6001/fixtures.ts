import { createHash } from 'node:crypto';
import type { JsonObject } from '../190/helpers.ts';
import { ACTIONS, HERO, UNITS, levelBytes } from '../939/fixtures.ts';
import { DEFAULT_CLIMB, DEFAULT_FEEL, type Box, type Form, type Row } from '../939/rules.ts';
import type { Mover } from './programs.ts';

export { CONTROLS, FLICKS, FULL, HERO, PAD, entriesOf } from '../939/fixtures.ts';
export type { Box, Form, Put, Row } from '../939/rules.ts';

export const SEED = 6001;
export const RUNS = 20;
export const PLANT_RUNS = 2;
export const HALF = 0.25;
export const SPAN_S = 6;
export const WITHIN_S = 3;
export const BUDGET = 400;
export const ENTER_BY_S = 0.58;
export const CLEAR_S = 2.5 / 6;
export const REACH_S = 1.2;
export const FORM: Form = { run: 6, jump: 2.5, climb: DEFAULT_CLIMB, feel: DEFAULT_FEEL };
export const POS = `${HERO}.pos`;
export const HP = `${HERO}.hp`;
export const BOXES = `${HERO}.boxes`;
export const LIVE = `${HERO}.live`;
export const SPARE = `${HERO}.spare`;
export const UNPUBLISHED = `${HERO}.lasers`;

export const PLANTS = {
  absent: 'jumper-ignores-hazards',
  now: 'jumper-starts-now',
  keeps: 'jumper-keeps-copy',
  budget: 'jumper-ignores-budget',
  unhazarded: 'jumper-copies-unhazarded',
} as const;

export interface Level { name: string; rate: number; rows: Row[]; start: [number, number]; regions: Record<string, Box>; movers: Mover[]; spare: number }

const A: Row = { x0: 0, y0: -1, x1: 13, y1: 0, class: 'solid' };
const B: Row = { x0: 13, y0: -1, x1: 40, y1: 0, class: 'solid' };
const CORRIDOR = { rows: [A, B], start: [4, HALF] as [number, number], regions: { mid: { x0: 7, y0: 0, x1: 9, y1: 1 }, past: { x0: 16, y0: 0, x1: 20, y1: 1 } } };
export const BEAM: Box = { x0: 11, y0: 0, x1: 13, y1: 3 };
export const CRUSHER_UP: Box = { x0: 11, y0: 1, x1: 12, y1: 2 };
export const CRUSHER_DOWN: Box = { x0: 11, y0: 0, x1: 12, y1: 1 };

export const beamLevel = (rate: number): Level => ({ name: `beam ${rate} Hz`, rate, ...CORRIDOR, movers: [{ kind: 'switch', box: BEAM, period: 2 * rate, off: rate }], spare: 0 });
export const neverOffLevel = (rate: number): Level => ({ name: `never-off beam ${rate} Hz`, rate, ...CORRIDOR, movers: [{ kind: 'switch', box: BEAM, period: 1, off: 0 }], spare: 0 });
export const crusherLevel = (rate: number): Level => ({
  name: `crusher ${rate} Hz`, rate, ...CORRIDOR, movers: [{ kind: 'drop', up: CRUSHER_UP, down: CRUSHER_DOWN, period: 2 * rate, from: rate, to: 1.5 * rate }], spare: 0,
});
export const spareLevel = (rate: number): Level => ({ ...beamLevel(rate), name: `beam ${rate} Hz with a spare list`, spare: 2 });

const FLOOR: Row = { x0: -10, y0: -1, x1: 50, y1: 0, class: 'solid' };
const PIT: Row = { x0: -10, y0: 0, x1: 50, y1: 0.3, class: 'hazard' };
export const TAKE_OFF: Row = { x0: 0, y0: 2.8, x1: 6, y1: 3, class: 'one_way' };
export const LEDGE: Row = { x0: 13, y0: 2.8, x1: 17, y1: 3, class: 'one_way' };
export const BEYOND: Row = { x0: 17, y0: 2.8, x1: 30, y1: 3, class: 'one_way' };
export const GUARD = { w: 0.5, h: 1, speed: 1.5, startAt: 15 };
export const guardLevel = (rate: number): Level => {
  const lo = LEDGE.x0 + GUARD.w / 2, hi = LEDGE.x1 - GUARD.w / 2, v = GUARD.speed / rate;
  const half = Math.round((hi - lo) / v);
  return {
    name: `guard ${rate} Hz`, rate, rows: [FLOOR, TAKE_OFF, LEDGE, BEYOND, PIT], start: [1, TAKE_OFF.y1 + HALF],
    regions: { past: { x0: 20, y0: 3, x1: 26, y1: 4 } },
    movers: [{ kind: 'patrol', y0: LEDGE.y1, y1: LEDGE.y1 + GUARD.h, w: GUARD.w, lo, hi, v, half, period: 2 * half, phase: Math.round((GUARD.startAt - lo) / v) }],
    spare: 0,
  };
};

export const bytesOf = (l: Level): Buffer => levelBytes(l.rows);
export const levelIdOf = (l: Level): string => createHash('sha256').update(bytesOf(l)).digest('hex');
export const spanSteps = (l: Level): number => SPAN_S * l.rate;

export function sideIface(l: Level, hazards: JsonObject | null = { boxes: BOXES, live: LIVE }): JsonObject {
  return {
    side: {
      units: UNITS(), regions: l.regions as unknown as JsonObject, body: { w: 2 * HALF, h: 2 * HALF },
      run: FORM.run, jump: FORM.jump, climb: FORM.climb, level: levelIdOf(l), feel: { ...FORM.feel },
      ...(hazards ? { hazards } : {}),
    },
    values: { past: `${HERO}.past`, health: HP },
    actions: ACTIONS,
    legal: { rows: `${HERO}.rows`, count: `${HERO}.count` },
  };
}

export const UNHURT = 'unhurt';
export const jumperBot = (l: Level, band: boolean): JsonObject => ({ jumper: { to: Object.keys(l.regions), skill: { jitter: 0 } }, ...(band ? { share: { [UNHURT]: [1, 1] } } : {}) });
export function hazardInput(at: string, l: Level, play: JsonObject, o: { band?: boolean; runs?: number } = {}): JsonObject {
  return {
    piece: at, bots: [jumperBot(l, o.band ?? true)], runs: o.runs ?? RUNS, seed: SEED, span: { steps: spanSteps(l) },
    stuck: { measure: POS, by: 1, within: WITHIN_S },
    goals: [{ name: UNHURT, when: 'past >= 1 && health >= 1' }],
    always: [{ name: 'unharmed', when: 'health >= 1' }],
    play,
  };
}
