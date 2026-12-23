import { expect } from 'vitest';
import { bakeOf, onHost, type JsonObject, type JsonValue } from '../190/helpers.ts';
import { series } from '../1805/helpers.ts';
import { Pool, driveBin, macOnly, runSeed } from '../184/helpers.ts';
import { encode, type Graph } from './graph.ts';
import { moduleOf, regionsOf, story, storyPiece } from './helpers.ts';
import { HEAD, VILLAGE_CONTROLS, VILLAGE_READS, villageProgram, villageWrites } from './programs.ts';
import { OPENING, SIZE } from './village.ts';

export const VILLAGE_ITEM = 'village', SEED = 6004, RUNS = 20, STEPS = 1800;
export const EXPLORER: JsonObject = { explorer: { every: 1 } };
const path = (name: string): string => `${VILLAGE_ITEM}.${name}`;
export const PLAY: JsonObject = {
  grid: { cells: path('grid'), size: [SIZE, SIZE], shape: 'square', moves: 4, classes: { open: [0], blocked: [1] } },
  units: { cell: path('cell'), self: 0 },
  turn: path('turn'),
  values: { over: path('over') },
  actions: { move: { control: 'aim', args: 'cell' }, say: { control: 'say' } },
  legal: { rows: path('legal'), count: path('nlegal') },
};
export const RULE: JsonObject = { runs: RUNS, seed: SEED, play: PLAY, bot: EXPLORER };

export function villagePiece(graph: Graph): JsonObject {
  const writes = villageWrites(), bytes = encode(graph);
  story();
  const program = villageProgram(moduleOf('reference'), OPENING, bytes.length, 60, regionsOf(writes, VILLAGE_READS, VILLAGE_CONTROLS));
  return { ...storyPiece({ id: VILLAGE_ITEM, program, writes, use: 'reference', graph: bytes, rate: 60, seed: SEED, reads: VILLAGE_READS, controls: VILLAGE_CONTROLS }), class: 'figure' };
}

export interface VillageRun { entered: number[][]; endings: number[][]; objectives: number[][]; ended: number[] }
let pool: Promise<Pool> | undefined;
export async function explorerRuns(piece: JsonObject): Promise<VillageRun[]> {
  macOnly();
  pool ??= Pool.open([{ bin: driveBin('debug') }]);
  const replica = await pool;
  const out: VillageRun[] = [];
  for (let i = 0; i < RUNS; i++) {
    const seed = runSeed(SEED, i);
    const played = await replica.replicas[0]!.call({ call: 'play', piece, play: PLAY, bot: EXPLORER, seed, piece_seed: 'run', span: { steps: STEPS }, values: [], frames: [] });
    expect(played['ok'], `the replica plays run ${i}: ${JSON.stringify(played).slice(0, 1500)}`).toBe(true);
    const arrays = ['entered', 'endings', 'objectives', 'head'].map(path);
    const b = bakeOf(onHost([{ call: 'bake', piece: { ...piece, seed }, track: played['entries'] as JsonValue, steps: STEPS, arrays }])[0]!, `run ${i} from its entries`);
    expect(b.traps, `run ${i}: no trap`).toEqual([]);
    out.push({ entered: series(b, path('entered')).map(flags), endings: series(b, path('endings')).map(flags), objectives: series(b, path('objectives')), ended: series(b, path('head')).map((h) => h[HEAD.ended]!) });
  }
  return out;
}
function flags(words: number[]): number[] {
  const b = Buffer.alloc(4 * words.length);
  words.forEach((w, i) => b.writeInt32LE(w, 4 * i));
  return [...b.keys()].filter((i) => b[i] === 1);
}
