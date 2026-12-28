import { CAPSULE as CAPSULE_183, CLIMB as CLIMB_183, SOLIDS as SOLIDS_183, START as START_183, GOALS as GOALS_183, gridParams as gridParams183, level as level183, type Solid as Solid183 } from '../183/level.ts';
import { BLOCKS, ON_FLOOR, ON_A, PIT, WALLS, WALL_ON, WALL_START, linkParams, pitParams, wallParams, worldOf, type Solid } from '../271/level.ts';
import type { JsonObject } from '../2009/helpers.ts';

export type { JsonObject };
export type V3 = [number, number, number];
export interface Box3 { min: V3; max: V3 }

export const AC = {
  1: '#273.ade0f97b', 2: '#273.ae0950e0', 3: '#273.25e68850', 4: '#273.a9b8a7db', 5: '#273.96a53610', 6: '#273.fb612753', 7: '#273.53dffa46',
  8: '#273.74261457', 9: '#273.008d12ba', 10: '#273.25c6272b', 11: '#273.6c5d5de0', 12: '#273.9a56394b', 13: '#273.0dd20339',
} as const;

export const FLICKS = 705_600_000;
export const SEED = 273;
export const RATE = 60;
export const STEP = FLICKS / RATE;
export const RUNS = 20;
export const HERO = 'hero';
export const PAD = 'pad';
export const FULL = 64;
export const POS = `${HERO}.pos`;
export const YAW = `${HERO}.yaw`;

export const SPEED = 4;
export const GRAVITY = 9.81;
export const JUMP_HEIGHT = 0.75;
export const STEP_UP = 0.35;
export const HEAD = 1.8;
export const WALL_SPEED = 2;
export const WALL_REACH = 1.0;
export const KILL_LINE = -10;
export const LOOK_RATE = 1;
export const STUCK = { measure: POS, by: 1, within: { steps: 180 } };

export const CONTROLS: JsonObject = {
  [PAD]: {
    kind: 'actions', class: 'document', label: 'Pad', role: 'application',
    actions: { jump: { keys: ['Space'], pad: ['south'] }, wall: { keys: ['KeyE'], pad: ['west'] } },
    contexts: { play: ['jump', 'wall'] },
    sticks: { left: { dead_zone: 0.2 } },
    look: { buttons: ['primary'] },
  },
};
export const JUMP_INDEX = 0;
export const WALL_INDEX = 1;
export const ACTION_NAMES = ['jump', 'wall'];

export interface Level {
  name: string;
  world: JsonObject;
  solids: Record<string, Solid | Solid183>;
  params: JsonObject;
  start: V3;
  yaw: number;
  regions: Record<string, Box3>;
  climbable?: string[];
  edge?: number;
  airJumps?: number;
}

const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Solid =>
  ({ half: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] });
const around = (p: V3, below = 0.5, above = 1.5, half = 0.5): Box3 => ({ min: [p[0] - half, p[1] - below, p[2] - half], max: [p[0] + half, p[1] + above, p[2] + half] });
const flat = (s: Record<string, Solid183>): Record<string, Solid183> => Object.fromEntries(Object.entries(s).filter(([, v]) => !v.rot));

const TWELVE_REGIONS = { first: around(GOALS_183[0]!.at), second: around(GOALS_183[1]!.at), third: around(GOALS_183[2]!.at) };
export const TWELVE: Level = {
  name: 'twelve', world: level183(), solids: flat(SOLIDS_183), params: gridParams183(), start: [...START_183] as V3, yaw: 0, regions: TWELVE_REGIONS,
};
export const HOLE = { x: [9, 10] as [number, number], z: [9, 10] as [number, number] };
const { floor: _floor, ...NO_FLOOR_183 } = SOLIDS_183;
const HOLED_SOLIDS: Record<string, Solid183> = {
  ...NO_FLOOR_183,
  floor_south: slab(0, 12, -0.2, 0, 0, 9),
  floor_north: slab(0, 12, -0.2, 0, 10, 12),
  floor_west: slab(0, 9, -0.2, 0, 9, 10),
  floor_east: slab(10, 12, -0.2, 0, 9, 10),
};
export const HOLED: Level = { ...TWELVE, name: 'holed', world: level183({ solids: HOLED_SOLIDS }), solids: flat(HOLED_SOLIDS) };
export const KILL_Y = -2;

const CORRIDOR_SOLIDS: Record<string, Solid> = { north_arm: slab(1.7, 2.4, -0.2, 0, 0, 5.3), east_arm: slab(1.7, 10, -0.2, 0, 4.6, 5.3) };
export const CORRIDOR: Level = {
  name: 'corridor', world: worldOf(CORRIDOR_SOLIDS), solids: CORRIDOR_SOLIDS, params: gridParams183(), start: [2.05, 0, 1.05], yaw: -90,
  regions: { end: { min: [8.5, -0.5, 4.6], max: [9.5, 1.5, 5.3] } },
};
export const CORRIDOR_ROUTE_X = 2.05;

const LANES_SOLIDS: Record<string, Solid> = { floor: slab(0, 12, -0.2, 0, 0, 30), divider: slab(5.8, 6.2, 0, 2, 0, 24) };
export const LANES: Level = {
  name: 'lanes', world: worldOf(LANES_SOLIDS), solids: LANES_SOLIDS,
  params: { form: 'grid', capsule: { ...CAPSULE_183 }, climb: CLIMB_183, slope: 45, cell: 0.25 }, start: [3.625, 0, 1.125], yaw: 0,
  regions: { east: { min: [8.5, -0.5, 1.5], max: [9.5, 1.5, 2.5] } },
};
export const PUSH = { step: 300, by: [3, 0, 0] as V3 };
export const UNLISTED: [number, number] = [200, 260];

export const BLOCK_LEVEL: Level = {
  name: 'blocks', world: worldOf(BLOCKS), solids: BLOCKS, params: linkParams(), start: [...ON_FLOOR] as V3, yaw: 90,
  regions: { block: { min: [2.5, 0.5, 3], max: [4, 2.5, 5] } },
};
export const BLOCK_FACE_X = 2;
export const WALL_LEVEL: Level = {
  name: 'walls', world: worldOf(WALLS), solids: WALLS, params: wallParams(), start: [...WALL_START] as V3, yaw: -90,
  regions: { wall_top: { min: [2.5, 2.5, 3], max: [4, 4.5, 5] } }, climbable: [...WALL_ON],
};
export const PIT_LEVEL: Level = {
  name: 'pit', world: worldOf(PIT), solids: PIT, params: pitParams(1), start: [...ON_A] as V3, yaw: 90,
  regions: { far: { min: [11, -0.5, 2], max: [13, 1.5, 4] } }, edge: 0.38, airJumps: 1,
};
export const PIT_EDGE_X = 6;
export const BAND: [number, number] = [0.3, 0.9];

const ROAM_PARAMS: JsonObject = { form: 'grid', capsule: { radius: 0.3, height: 1.8 }, climb: STEP_UP, slope: 45, cell: 1 };
const ring = (x0: number, x1: number, z0: number, z1: number, t: number, h: number, id: string): Record<string, Solid> => ({
  [`${id}_w`]: slab(x0 - t, x0, 0, h, z0 - t, z1 + t), [`${id}_e`]: slab(x1, x1 + t, 0, h, z0 - t, z1 + t),
  [`${id}_s`]: slab(x0, x1, 0, h, z0 - t, z0), [`${id}_n`]: slab(x0, x1, 0, h, z1, z1 + t),
});
function trapSolids(wall: number): Record<string, Solid> {
  return {
    floor_s: slab(0, 7, -1, 0, 0, 3), floor_n: slab(0, 7, -1, 0, 4, 7), floor_w: slab(0, 3, -1, 0, 3, 4), floor_e: slab(4, 7, -1, 0, 3, 4),
    pit_bottom: slab(3, 4, -wall - 1, -wall, 3, 4),
    ...ring(1, 6, 1, 6, 1, 2, 'outer'),
  };
}
const trapLevel = (wall: number): Level => {
  const solids = trapSolids(wall);
  return { name: `trap_${wall}`, world: worldOf(solids), solids, params: ROAM_PARAMS, start: [1.5, 0, 1.5], yaw: 0, regions: { corner: { min: [4.5, -0.5, 4.5], max: [5.5, 1.5, 5.5] } } };
};
export const TRAP_DEEP = trapLevel(1.2);
export const TRAP_SHALLOW = trapLevel(0.8);
export const TRAP_CELL: [number, number] = [3, 3];

function roomSolids(walled: boolean): Record<string, Solid> {
  return {
    floor: slab(0, 12, -1, 0, 0, 12),
    ...ring(1, 11, 1, 11, 0.5, 2, 'outer'),
    ...(walled ? { ...ring(5, 7, 5, 7, 0.5, 2, 'room'), post: slab(6.5, 7, 0, 2, 5.5, 6) } : {}),
  };
}
const roomLevel = (walled: boolean): Level => {
  const solids = roomSolids(walled);
  return { name: walled ? 'room' : 'open', world: worldOf(solids), solids, params: { ...ROAM_PARAMS, cell: 0.5 }, start: [1.5, 0, 1.5], yaw: 0, regions: { corner: { min: [9, -0.5, 9], max: [10, 1.5, 10] } } };
};
export const ROOM = roomLevel(true);
export const OPEN = roomLevel(false);
export const ROOM_INSIDE = { x: [5, 7] as [number, number], z: [5, 7] as [number, number] };

export const BOUNDS_TWELVE: Box3 = { min: [-1, -50, -1], max: [13, 50, 13] };
export const BOUNDS_ROAM: Box3 = { min: [0, -5, 0], max: [12, 5, 12] };
export const ROAMER = { cell_m: 1, band_m: 0.5, track: [] as string[], round_steps: 60, trap_rounds: 8 };

export interface Graphed { level: Level; graph: Buffer; graphSha: string; linkKinds: string[] }

export function spaceIface(g: Graphed, o: { pos?: string; grid?: boolean } = {}): JsonObject {
  const walls = (g.level.climbable?.length ?? 0) > 0;
  const actions: JsonObject = {
    move: { control: PAD, action: 'left', args: 'stick' },
    turn: { control: PAD, action: 'look', args: 'look' },
    jump: { control: PAD, action: 'jump', args: 'none' },
    ...(walls ? { wall: { control: PAD, action: 'wall', args: 'none' } } : {}),
  };
  return {
    space: {
      units: { pos: o.pos ?? POS, yaw: YAW, alive: `${HERO}.alive`, side: `${HERO}.side`, hp: `${HERO}.hp`, self: 0 },
      nav: g.graphSha, regions: g.level.regions as unknown as JsonObject, move: 'move', turn: 'turn', rate: LOOK_RATE,
      links: walls ? { jump: 'jump', wall: 'wall', open: `${HERO}.open` } : { jump: 'jump' },
    },
    ...(o.grid ? { grid: { cells: `${HERO}.rows`, size: [3, 4], classes: { open: [0], blocked: [1], exit: [2] } } } : {}),
    actions,
    legal: { rows: `${HERO}.rows`, count: `${HERO}.count` },
  };
}
export const MOVE_ROW = 0;

export const walker = (to: string[], more: JsonObject = {}): JsonObject => ({ walker: { to, ...more } });
export const roamer = (more: Record<string, unknown> = {}): JsonObject => ({ roamer: { ...ROAMER, ...more } as JsonObject });
export const regionGoals = (names: string[]): JsonObject[] => names.map((name) => ({ name, when: { region: name } }));
export const PUBLISHED: JsonObject[] = [{ name: 'published', when: 'alive >= 0' }];
