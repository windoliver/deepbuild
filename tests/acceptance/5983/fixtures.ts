import { createHash } from 'node:crypto';
import type { JsonObject } from '../190/helpers.ts';
import { ACTIONS, PAD, UNITS, levelBytes } from '../939/fixtures.ts';
import type { Box, Row } from '../939/rules.ts';
import { FORM, GAP_COURSE, HALF, HERO, STEP } from '../1069/fixtures.ts';
import { CAPSULE, CLIMB } from '../183/level.ts';
import { worldOf, type Solid } from '../271/level.ts';

export { FORM, HALF, HERO, POS, RATE, RUNS, SPAN, STEP, STUCK } from '../1069/fixtures.ts';
export { PAD } from '../939/fixtures.ts';
export type { Box } from '../939/rules.ts';

export const AC = {
  1: '#5983.e2fb74e3', 2: '#5983.910adbcf', 3: '#5983.07e50fb1', 4: '#5983.88e11306', 5: '#5983.eec26220', 6: '#5983.3d5b2a27', 7: '#5983.4d58ccb3',
} as const;
export const PLANTS = {
  anyNumber: 'side-self-takes-any-number', jumperUnit0: 'jumper-plans-unit-0', walkerUnit0: 'walker-plans-unit-0', writesSelf: 'jumper-writes-self',
} as const;

export type V2 = [number, number];
export type V3 = [number, number, number];
export const SEED = 5983;
export const ME = `${HERO}.me`;
export const ALIVE = `${HERO}.alive`;
export const JUMP_INDEX = 0;
export const SWITCH_INDEX = 1;
export const SPACE_SPAN = 900;
export const LOOK_RATE = 1;
export const SPEED = 4;

const PAD_ACTIONS: JsonObject = {
  kind: 'actions', class: 'document', label: 'Pad', role: 'application',
  actions: { jump: { keys: ['Space'], pad: ['south'] }, switch: { keys: ['KeyQ'], pad: ['north'] } },
  contexts: { play: ['jump', 'switch'] },
  sticks: { left: { dead_zone: 0.2 } },
};
export const CONTROLS: JsonObject = { [PAD]: PAD_ACTIONS };
export const SPACE_CONTROLS: JsonObject = { [PAD]: { ...PAD_ACTIONS, look: { buttons: ['primary'] } } };
const SWITCH: JsonObject = { control: PAD, action: 'switch', args: 'none' };

export interface Home { region: string; unit: number; name: string }
export interface SideLevel { name: string; rows: Row[]; starts: V2[]; regions: Record<string, Box>; flagged: number | null; switches: boolean }

const PARTY_ROWS: Row[] = [
  { x0: 0, y0: -1, x1: 40, y1: 0, class: 'solid' },
  { x0: 0, y0: 2.8, x1: 26, y1: 3, class: 'one_way' },
  { x0: 33, y0: 2.8, x1: 40, y1: 3, class: 'one_way' },
  { x0: 23.5, y0: 3, x1: 24.5, y1: 7, class: 'ladder' },
  { x0: 23, y0: 6.8, x1: 26, y1: 7, class: 'one_way' },
  { x0: 0, y0: 0, x1: 40, y1: 0.3, class: 'hazard' },
];
const EXITS: Record<string, Box> = {
  red_exit: { x0: 35.25, y0: 3, x1: 36.75, y1: 4 },
  blue_exit: { x0: 23, y0: 7, x1: 26, y1: 8 },
};
export const RED_START: V2 = [2, 3 + HALF];
export const BLUE_START: V2 = [20, 3 + HALF];
export const TWO: SideLevel = { name: 'two units', rows: PARTY_ROWS, starts: [RED_START, BLUE_START], regions: EXITS, flagged: null, switches: true };
export const THREE: SideLevel = { ...TWO, name: 'three units', starts: [RED_START, [10, 3 + HALF], BLUE_START] };
export const COURSE: SideLevel = {
  name: 'the gap course, unit 1', rows: GAP_COURSE.rows, starts: [[3, 3 + HALF], GAP_COURSE.start], regions: GAP_COURSE.regions, flagged: 1, switches: false,
};
export const TWO_HOMES: Home[] = [{ region: 'red_exit', unit: 0, name: 'red' }, { region: 'blue_exit', unit: 1, name: 'blue' }];
export const THREE_HOMES: Home[] = [{ region: 'red_exit', unit: 0, name: 'red' }, { region: 'blue_exit', unit: 2, name: 'blue' }];

export const GOAL = 'home';
export const everyGoal = (homes: readonly Home[]): JsonObject => ({ name: GOAL, when: { every: homes.map(({ region, unit }) => ({ region, unit })) }, each: true });

export const bytesOf = (l: SideLevel): Buffer => levelBytes(l.rows);
export function sideIface(l: SideLevel, self: string | number = ME): JsonObject {
  return {
    side: {
      units: { ...UNITS(), self }, regions: l.regions as unknown as JsonObject, body: { w: 2 * HALF, h: 2 * HALF },
      run: FORM.run, jump: FORM.jump, climb: FORM.climb, level: createHash('sha256').update(bytesOf(l)).digest('hex'), feel: { ...FORM.feel },
      ...(l.switches ? { switch: 'switch' } : {}),
    },
    ...(l.flagged === null ? {} : { values: Object.fromEntries(Object.keys(l.regions).map((r) => [r, `${HERO}.${r}`])) }),
    actions: { ...ACTIONS, ...(l.switches ? { switch: SWITCH } : {}) },
    legal: { rows: `${HERO}.rows`, count: `${HERO}.count` },
  };
}

export interface Box3 { min: V3; max: V3 }
const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Solid =>
  ({ half: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] });
const WALLS: Record<string, Solid> = { wall_south: slab(5.8, 6.2, 0, 2, 0, 2), wall_north: slab(5.8, 6.2, 0, 2, 4, 6) };
export const ROOMS = {
  world: worldOf({ floor: slab(0, 12, -0.2, 0, 0, 6), ...WALLS }),
  walls: Object.values(WALLS).map((s): Box3 => ({
    min: [s.pos[0] - s.half[0], s.pos[1] - s.half[1], s.pos[2] - s.half[2]], max: [s.pos[0] + s.half[0], s.pos[1] + s.half[1], s.pos[2] + s.half[2]],
  })),
  params: { form: 'grid', capsule: { ...CAPSULE }, climb: CLIMB, slope: 45, cell: 0.25 } as JsonObject,
  starts: [[2.125, 0, 1.125], [2.125, 0, 4.875]] as V3[],
  yaw: 90,
  regions: { red_spot: { min: [9, -0.5, 1], max: [10, 1.5, 2] }, blue_spot: { min: [9, -0.5, 4], max: [10, 1.5, 5] } } as Record<string, Box3>,
};
export const ROOM_HOMES: Home[] = [{ region: 'red_spot', unit: 0, name: 'red' }, { region: 'blue_spot', unit: 1, name: 'blue' }];
export function spaceIface(nav: string): JsonObject {
  return {
    space: {
      units: { pos: `${HERO}.pos`, yaw: `${HERO}.yaw`, alive: ALIVE, side: `${HERO}.side`, hp: `${HERO}.hp`, self: ME },
      nav, regions: ROOMS.regions as unknown as JsonObject, move: 'move', turn: 'turn', rate: LOOK_RATE, switch: 'switch',
    },
    actions: { move: { control: PAD, action: 'left', args: 'stick' }, turn: { control: PAD, action: 'look', args: 'look' }, switch: SWITCH },
    legal: { rows: `${HERO}.rows`, count: `${HERO}.count` },
  };
}

export const stepOfEntry = (e: { [key: string]: unknown }): number => Math.round(Number(e['t']) / STEP);
