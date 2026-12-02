import { createHash } from 'node:crypto';
import type { JsonObject } from '../190/helpers.ts';
import { ACTIONS, FLICKS, FULL, HERO, PAD, UNITS, levelBytes } from '../939/fixtures.ts';
import { DEFAULT_CLIMB, DEFAULT_FEEL, type Box, type Form, type Put, type Row } from '../939/rules.ts';

export { CONTROLS, FLICKS, FULL, HERO, PAD, entriesOf } from '../939/fixtures.ts';
export type { Box, Form, Put, Row } from '../939/rules.ts';

export const AC = { 1: '#1069.ef9de6af', 2: '#1069.df70aa3c', 3: '#1069.87c2a731', 4: '#1069.095e4306' } as const;
export const SEED = 1069;
export const RATE = 60;
export const STEP = FLICKS / RATE;
export const SPAN = 720;
export const RUNS = 20;
export const HALF = 0.25;
export const JITTER = 15;
export const STUCK = { measure: `${HERO}.pos`, by: 1, within: 3 };
export const POS = `${HERO}.pos`;

export const FORM: Form = { run: 6, jump: 2.5, climb: DEFAULT_CLIMB, feel: DEFAULT_FEEL };
export const STILL_AIR: Form = { ...FORM, feel: { ...DEFAULT_FEEL, air: 0 } };

const FLOOR: Row = { x0: -10, y0: -1, x1: 50, y1: 0, class: 'solid' };
const HAZARD: Row = { x0: -10, y0: 0, x1: 50, y1: 0.3, class: 'hazard' };

export interface Course { rows: Row[]; start: [number, number]; regions: Record<string, Box>; form: Form; takeOff: Row; far: Row }

const START: Row = { x0: 0, y0: 2.8, x1: 6, y1: 3, class: 'one_way' };
const FAR: Row = { x0: 13, y0: 2.8, x1: 18, y1: 3, class: 'one_way' };
export const GAP_COURSE: Course = {
  rows: [
    FLOOR, START, FAR,
    { x0: 20, y0: 4.3, x1: 28, y1: 4.5, class: 'one_way' },
    { x0: 26, y0: 4.5, x1: 27, y1: 8, class: 'ladder' },
    { x0: 25.5, y0: 7.8, x1: 30, y1: 8, class: 'one_way' },
    HAZARD,
  ],
  start: [1, 3 + HALF],
  regions: { gap: { x0: 14, y0: 3, x1: 17.5, y1: 4 }, ledge: { x0: 23, y0: 4.5, x1: 27.5, y1: 5.5 }, ladder: { x0: 25.5, y0: 8, x1: 30, y1: 9 } },
  form: FORM,
  takeOff: START,
  far: FAR,
};
const WIDE_FAR: Row = { x0: 16, y0: 2.8, x1: 21, y1: 3, class: 'one_way' };
export const WIDE_COURSE: Course = {
  rows: [FLOOR, START, WIDE_FAR, HAZARD],
  start: [1, 3 + HALF],
  regions: { gap: { x0: 17, y0: 3, x1: 20.5, y1: 4 } },
  form: FORM,
  takeOff: START,
  far: WIDE_FAR,
};
const SHORT: Row = { x0: 0, y0: 2.8, x1: 0.2, y1: 3, class: 'one_way' };
const SHORT_FAR: Row = { x0: 7.2, y0: 2.8, x1: 15, y1: 3, class: 'one_way' };
export const TAKE_OFF_COURSE: Course = {
  rows: [FLOOR, SHORT, SHORT_FAR, HAZARD],
  start: [SHORT.x0 + HALF, 3 + HALF],
  regions: { gap: { x0: 9, y0: 3, x1: 12, y1: 4 } },
  form: STILL_AIR,
  takeOff: SHORT,
  far: SHORT_FAR,
};

export const gapOf = (c: Course): number => c.far.x0 - c.takeOff.x1;
export const bytesOf = (c: Course): Buffer => levelBytes(c.rows);
export const levelIdOf = (c: Course): string => createHash('sha256').update(bytesOf(c)).digest('hex');
export const exitOf = (c: Course): Box => Object.values(c.regions).at(-1)!;
export const levelOf = (c: Course): { rows: Row[]; start: [number, number]; half: number; exit: Box } => ({ rows: c.rows, start: c.start, half: HALF, exit: exitOf(c) });

export function sideIface(c: Course): JsonObject {
  return {
    side: {
      units: UNITS(), regions: c.regions as unknown as JsonObject, body: { w: 2 * HALF, h: 2 * HALF },
      run: c.form.run, jump: c.form.jump, climb: c.form.climb, level: levelIdOf(c), feel: { ...c.form.feel },
    },
    values: Object.fromEntries(Object.keys(c.regions).map((r) => [r, `${HERO}.${r}`])),
    actions: ACTIONS,
    legal: { rows: `${HERO}.rows`, count: `${HERO}.count` },
  };
}
export function spaceIface(c: Course): JsonObject {
  return {
    space: {
      units: { pos: `${HERO}.pos`, yaw: `${HERO}.yaw`, alive: `${HERO}.alive`, side: `${HERO}.side`, hp: `${HERO}.hp`, self: 0 },
      nav: levelIdOf(c), regions: c.regions as unknown as JsonObject, move: 'move', turn: 'turn', rate: 90,
    },
    actions: { move: { control: PAD, action: 'left', args: 'stick' }, turn: { control: PAD, action: 'right', args: 'stick' }, jump: { control: PAD, action: 'jump', args: 'none' } },
  };
}

export const jumper = (jitter: number, to: string[]): JsonObject => ({ jumper: { to, skill: { jitter } } });
export const goalsOf = (names: string[], each = true): JsonObject[] => names.map((name) => ({ name, when: `${name} >= 1`, each }));

export const GAP_ROUTE: Put[] = [{ step: 1, stick: [FULL, 0] }, { step: 57, jump: true }, { step: 176, jump: true }, { step: 254, stick: [0, 0] }, { step: 260, stick: [0, FULL] }];
export const GAP_ROUTE_REACHES = { gap: 136, ledge: 234, ladder: 357 } as const;
export const TAKE_OFF_ROUTE: Put[] = [{ step: 1, stick: [FULL, 0] }, { step: 6, jump: true }];
