import type { PlayIface } from '../../../packages/checks/playtest/iface.ts';
import type { Cell, Need, ReachInput } from '../../../packages/checks/playtest/reach.ts';
import type { Play, PlayAnswer, PlaytestInput } from '../../../packages/checks/playtest/types.ts';

export const SIZE = 32;
export const FLOORS = 200;
const CELLS = 'floor.cells';
const OPEN = 0;
const BLOCKED = 1;
const EXIT = 5;
const LOCKS = [10, 11, 12, 13];
const KEYS = [20, 21, 22, 23];
const WALLS = [6, 12, 18, 24];
const SPINES = [0, 7, 13, 19, 25];
const DOOR_ROW = 16;
const KEY_ROW = 2;
const EXIT_CELL: Cell = [25, 31];
export const OPENED: Cell = [6, 15];

export const IFACE: PlayIface = {
  grid: {
    cells: CELLS,
    size: [SIZE, SIZE],
    classes: { open: [OPEN], blocked: [BLOCKED], locked: LOCKS, key: KEYS, exit: [EXIT] },
    locks: Object.fromEntries(LOCKS.map((lock, i) => [String(lock), KEYS[i]!])),
  },
};

export const NEEDS: Need[] = KEYS.map((_, i): Need => ({ goal: 'exit', through: [[SPINES[i]!, KEY_ROW]] }));

export const REACH: ReachInput = { playtest: 'P-floors', starts: [[0, DOOR_ROW]], goals: ['exit'], needs: NEEDS };

export const INPUT: PlaytestInput = { piece: 'floors', bots: [{ policy: {} }], runs: FLOORS, seed: 3263, span: { steps: 1 }, play: IFACE };

function stream(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function floor(seed: number, opened: boolean): number[] {
  const next = stream(seed);
  const cells: number[] = [];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const wall = WALLS.indexOf(x);
      if (wall >= 0) cells.push(y === DOOR_ROW ? LOCKS[wall]! : BLOCKED);
      else if (SPINES.includes(x) || y === DOOR_ROW) cells.push(OPEN);
      else cells.push(next() < 0.3 ? BLOCKED : OPEN);
    }
  }
  KEYS.forEach((key, i) => { cells[KEY_ROW * SIZE + SPINES[i]!] = key; });
  cells[EXIT_CELL[1] * SIZE + EXIT_CELL[0]] = EXIT;
  if (opened) {
    cells[OPENED[1] * SIZE + OPENED[0]] = OPEN;
    cells[OPENED[1] * SIZE + OPENED[0] - 1] = OPEN;
  }
  return cells;
}

function answer(seed: number, steps: number, cells: number[]): PlayAnswer {
  return {
    steps, step: 1, track: `floors ${seed}`, entries: [], values: {}, trap: null, bot_trap: null, step_times: [], fuel: {}, ceilings: {},
    checkpoints: [], final: '', frames: [], changes: { [CELLS]: [{ step: 0, value: cells }] },
  };
}

export function recorded(opened: boolean): Play {
  const kept = new Map<number, PlayAnswer>();
  return async (_piece, run) => {
    const steps = typeof run.span === 'object' ? run.span.steps : 1;
    if (steps === 0) return answer(run.seed, 0, []);
    const known = kept.get(run.seed);
    if (known) return known;
    const made = answer(run.seed, 1, floor(run.seed, opened));
    kept.set(run.seed, made);
    return made;
  };
}
