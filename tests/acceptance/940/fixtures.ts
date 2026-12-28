import { createHash } from 'node:crypto';
import { worldOf, type Solid } from '../271/level.ts';
import type { Level, V3 } from '../273/fixtures.ts';
import type { JsonObject } from '../190/helpers.ts';

export type { JsonObject, V3 };

export const AC = {
  1: '#940.f4bb0826', 2: '#940.453cc2dd', 3: '#940.ef9af600', 4: '#940.e6cc26e5', 5: '#940.3ef81243', 6: '#940.13a5b255', 7: '#940.19fbf130',
} as const;

export const FLICKS = 705_600_000;
export const SEED = 940;
export const RATE = 60;
export const HOLD = 60;
export const FULL = 64;
export const HERO = 'hero';
export const PAD = 'pad';
export const POS = `${HERO}.pos`;
export const YAW = `${HERO}.yaw`;
export const REQUIREMENT = 'REQ-940-PLAYTEST';
export const GRAVITY = 9.81;

export const SPEED = 4;
export const TURN_RATE = 120;
export const JUMP = 1;
export const JUMP_RISE = 1.037;
export const CONVEYOR = 1;
export const START: V3 = [6, 0, 6];
export const HEADING = 90;

const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Solid =>
  ({ half: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] });
const SOLIDS = { floor: slab(0, 12, -0.2, 0, 0, 12) };
export const COURSE: Level = {
  name: 'course940', world: worldOf(SOLIDS), solids: SOLIDS,
  params: { form: 'grid', capsule: { radius: 0.3, height: 1.8 }, climb: 0.35, slope: 45, cell: 0.5 },
  start: START, yaw: HEADING, regions: { far: { min: [10, -0.5, 10], max: [11, 1.5, 11] } },
};

export const JUMP_INDEX = 0;
export function spaceControls(outer?: number): JsonObject {
  return {
    [PAD]: {
      kind: 'actions', class: 'document', label: 'Pad', role: 'application',
      actions: { jump: { keys: ['Space'], pad: ['south'] } },
      contexts: { play: ['jump'] },
      sticks: { left: { dead_zone: 0.2, ...(outer === undefined ? {} : { outer }) }, right: { dead_zone: 0.2 } },
    },
  };
}

export const SPACE_ACTIONS: JsonObject = {
  move: { control: PAD, action: 'left', args: 'stick' },
  turn: { control: PAD, action: 'right', args: 'stick' },
  jump: { control: PAD, action: 'jump', args: 'none' },
};
export function spaceIface(nav: string): JsonObject {
  return {
    space: {
      units: { pos: POS, yaw: YAW, alive: `${HERO}.alive`, side: `${HERO}.side`, hp: `${HERO}.hp`, self: 0 },
      nav, regions: COURSE.regions as unknown as JsonObject, move: 'move', turn: 'turn', rate: TURN_RATE, links: { jump: 'jump' },
    },
    actions: SPACE_ACTIONS,
    legal: { rows: `${HERO}.rows`, count: `${HERO}.count` },
  };
}
export function gridIface(): JsonObject {
  return {
    grid: { cells: `${HERO}.rows`, size: [3, 3], classes: { open: [0], blocked: [1], exit: [2] } },
    actions: SPACE_ACTIONS,
    legal: { rows: `${HERO}.rows`, count: `${HERO}.count` },
  };
}

export const SPACE_EXPECT: JsonObject = {
  move: { speed: SPEED, tol: 0.1, cone: 20 },
  turn: { rate: TURN_RATE, tol: 0.05 },
  jump: { height: JUMP, min: 0.8 },
};
export const agreeFields = (expect: JsonObject = SPACE_EXPECT): JsonObject => ({ playtest: REQUIREMENT, hold: HOLD, expect });

export const SIDE_RUN = 6;
export const SIDE_CLIMB = 2;
export const SIDE_TO_RUN = 0.15;
export const SIDE_TO_STOP = 0.10;
export const HALF = 0.25;
export const LADDER = { x0: 10, y0: 0, x1: 10.6, y1: 3 };
export const SIDE_START: [number, number] = [10.3, HALF];
export const SIDE_POS = `${HERO}.pos`;
interface Row { x0: number; y0: number; x1: number; y1: number; class: number }
const SIDE_ROWS: Row[] = [{ x0: -20, y0: -1, x1: 40, y1: 0, class: 0 }, { ...LADDER, class: 2 }];
export function sideLevelBytes(): Buffer {
  const b = Buffer.alloc(8 + 40 * SIDE_ROWS.length);
  b.write('SLV1', 0, 'latin1');
  b.writeUInt32LE(SIDE_ROWS.length, 4);
  SIDE_ROWS.forEach((r, i) => {
    const at = 8 + 40 * i;
    [r.x0, r.y0, r.x1, r.y1].forEach((v, k) => b.writeDoubleLE(v, at + 8 * k));
    b.writeUInt32LE(r.class, at + 32);
  });
  return b;
}
export const SIDE_LEVEL = sideLevelBytes();
export const SIDE_LEVEL_ID = createHash('sha256').update(SIDE_LEVEL).digest('hex');
export const SIDE_CONTROLS: JsonObject = {
  [PAD]: {
    kind: 'actions', class: 'document', label: 'Pad', role: 'application',
    actions: { jump: { keys: ['Space'], pad: ['south'] } },
    contexts: { play: ['jump'] },
    sticks: { left: { dead_zone: 0.2 } },
  },
};
export function sideIface(): JsonObject {
  return {
    side: {
      units: { pos: SIDE_POS, facing: `${HERO}.facing`, alive: `${HERO}.alive`, side: `${HERO}.side`, hp: `${HERO}.hp`, self: 0 },
      regions: { ladder: { ...LADDER } }, body: { w: 2 * HALF, h: 2 * HALF },
      run: SIDE_RUN, jump: JUMP, climb: SIDE_CLIMB, level: SIDE_LEVEL_ID,
      feel: { coyote: 0.12, buffer: 0.10, to_run: SIDE_TO_RUN, to_stop: SIDE_TO_STOP, turn: 2, air: 0.5 },
    },
    values: { won: `${HERO}.won` },
    actions: {
      move: { control: PAD, action: 'left', args: 'stick' },
      jump: { control: PAD, action: 'jump', args: 'none' },
      climb: { control: PAD, action: 'left', args: 'stick' },
    },
  };
}
export const SIDE_EXPECT: JsonObject = {
  move: { speed: SIDE_RUN, tol: 0.1, cone: 20 },
  jump: { height: JUMP, min: 0.8 },
  climb: { climb: SIDE_CLIMB, tol: 0.1 },
};
