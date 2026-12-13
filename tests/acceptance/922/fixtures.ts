import { gridParams, type Solid } from '../271/level.ts';
import type { JsonObject } from '../2009/helpers.ts';

export type { JsonObject, Solid };
export type V3 = [number, number, number];
export interface Box3 { min: V3; max: V3 }

export const AC = {
  1: '#922.71327612', 2: '#922.a090dbe1', 3: '#922.f6be1e72', 4: '#922.105ee6fe', 5: '#922.5aba796a', 6: '#922.c5eaf20d',
} as const;

export const FLICKS = 705_600_000;
export const SEED = 922;
export const RUNS = 20;
export const ARENA = 'arena';
export const PAD = 'pad';
export const LOOK_RATE = 0.01;
export const EYE = 1.6;
export const CENTRE = 0.9;
export const FOV = 90;
export const RANGE = 50;
export const PATH = {
  pos: `${ARENA}.pos`, yaw: `${ARENA}.yaw`, alive: `${ARENA}.alive`, side: `${ARENA}.side`, hp: `${ARENA}.hp`, rows: `${ARENA}.rows`, count: `${ARENA}.count`,
  wave: `${ARENA}.wave`, enemiesAlive: `${ARENA}.enemies_alive`, shots: `${ARENA}.shots`, shotYaw: `${ARENA}.shot_yaw`,
} as const;

export const CONTROLS: JsonObject = {
  [PAD]: {
    kind: 'actions', class: 'document', label: 'Pad', role: 'application',
    actions: { fire: { keys: ['KeyF'], pad: ['east'] } },
    contexts: { play: ['fire'] },
    sticks: { left: { dead_zone: 0.2 } },
    look: { buttons: ['primary'] },
  },
};
export const FIRE_INDEX = 0;
export const FIRE_ROW = 2;
export const ROWS = 3;

export const PLAYER_HP = 100;
export const ENEMY_HIT = 10;
export const HIT_REACH = 1.5;
export const HIT_EVERY_S = 0.5;
export const CHASE = 3;
export const SHOT_RADIUS = 0.3;
export const WAVES = [4, 6, 8];
export const SPAWN_DISTANCE = 12;
export const SPAWN_ARC = 20;

const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Solid =>
  ({ half: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] });
export const WALL_SOLIDS: Record<string, Solid> = { floor: slab(-10, 14, -0.2, 0, -3, 14), wall: slab(-3, 3, 0, 3, 4.75, 5.25) };
export const MOVED_WALL_SOLIDS: Record<string, Solid> = { floor: slab(-10, 14, -0.2, 0, -3, 14), wall: slab(-2, 4, 0, 3, 4.75, 5.25) };
export const OPEN_SOLIDS: Record<string, Solid> = { floor: slab(-14, 14, -0.2, 0, -4, 14) };
export const NAV_PARAMS: JsonObject = gridParams({ cell: 0.5, shapes: true });
export const POST: Box3 = { min: [-1, -0.5, -1], max: [1, 1.5, 1] };

export interface Arena {
  name: string;
  solids: Record<string, Solid>;
  sightFrom?: Record<string, Solid>;
  rate: number;
  waves: number[];
  spawns: [number, number][];
  appear: number;
  drift: [number, number];
  chase: number;
  enemyHp: number;
  damage: number;
  hurts: boolean;
  unlisted: [number, number] | null;
}

const one = { waves: [1], spawns: [[0, 10]] as [number, number][], chase: 0, enemyHp: 100, damage: 0, hurts: false };
export const wallArena = (rate: number): Arena => ({ ...one, name: `wall_${rate}`, solids: WALL_SOLIDS, rate, appear: 0, drift: [1, 0], unlisted: null });
export const staleArena = (): Arena => ({ ...wallArena(60), name: 'stale', sightFrom: MOVED_WALL_SOLIDS });
export const rangeArena = (o: { appear?: number; unlisted?: [number, number] } = {}): Arena =>
  ({ ...one, name: 'range', solids: OPEN_SOLIDS, rate: 60, appear: o.appear ?? 0, drift: [0, 0], unlisted: o.unlisted ?? null });
const arc = (n: number): [number, number][] => Array.from({ length: n }, (_, j) => {
  const a = ((-SPAWN_ARC + (2 * SPAWN_ARC * j) / (n - 1)) * Math.PI) / 180;
  return [SPAWN_DISTANCE * Math.sin(a), SPAWN_DISTANCE * Math.cos(a)];
});
export const waveArena = (o: { damage?: number; hurts?: boolean } = {}): Arena => ({
  name: 'waves', solids: OPEN_SOLIDS, rate: 60, waves: WAVES, spawns: WAVES.flatMap(arc), appear: 0, drift: [0, 0], chase: CHASE, enemyHp: 40,
  damage: o.damage ?? 10, hurts: o.hurts ?? true, unlisted: null,
});
export const UNLISTED: [number, number] = [200, 260];

export interface Baked { arena: Arena; graph: Buffer; graphSha: string; source: string; shapes: Buffer; shapesSha: string; shapesSource: string }

export const ACTIONS: JsonObject = {
  move: { control: PAD, action: 'left', args: 'stick' },
  turn: { control: PAD, action: 'look', args: 'look' },
  fire: { control: PAD, action: 'fire', args: 'none' },
};
export function arenaIface(b: { graphSha: string; shapesSha: string }, o: { fire?: boolean } = {}): JsonObject {
  return {
    space: {
      units: { pos: PATH.pos, yaw: PATH.yaw, alive: PATH.alive, side: PATH.side, hp: PATH.hp, self: 0 },
      nav: b.graphSha, regions: { post: POST as unknown as JsonObject }, move: 'move', turn: 'turn', rate: LOOK_RATE,
      combat: { ...((o.fire ?? true) ? { fire: 'fire' } : {}), sight: { shapes: b.shapesSha } },
    },
    actions: ACTIONS,
    legal: { rows: PATH.rows, count: PATH.count },
    values: { wave: PATH.wave, enemies_alive: PATH.enemiesAlive },
  };
}

export const fighter = (more: JsonObject = {}, beside: JsonObject = {}): JsonObject => ({ fighter: { to: ['post'], ...more }, ...beside });
export const STRONG: JsonObject = { reaction: 0.25, error: 1.5 };
export const WEAK: JsonObject = { reaction: 1.0, error: 10 };
export const WIN_BAND: [number, number] = [0.7, 1.0];
export const WIN: JsonObject[] = [{ name: 'win', when: 'wave >= 3 && enemies_alive == 0' }];
