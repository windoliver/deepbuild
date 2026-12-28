import {
  bakeCall, bakedOf, everyBlockRanProblems, hostProblems, parallelOf, pieceOf, sameBitsProblems, type Baked, type BlockOrder, type Host, type JsonObject,
} from '../212/helpers.ts';
import { STEER, programOf } from '../212/programs.ts';
import { logicAnswers, type Startup, type Verdict } from './helpers.ts';

export const ITEM = 'crowd';
export const SHUFFLE_SEED = 3_975_002;

export const crowd = (checkpointEvery: number): JsonObject => pieceOf({
  [ITEM]: {
    program: programOf('steer'), writes: { pos: { type: 'vec2', count: STEER.agents } }, budget: { fuel: STEER.budgetFuel }, checkpoint: { every: checkpointEvery },
    parallel: parallelOf(STEER.blocks, [['npos_at', STEER.stride], ['nvel_at', STEER.stride]], [['scratch_at', STEER.scratchBytes]], STEER.blockFuel),
  },
}, { class: 'showpiece' });

export function crowdBakes(startup: Startup, hosts: Host[], steps: number, checkpointEvery: number, ms: number, bin?: string): Baked[] {
  const calls = hosts.map((host) => bakeCall(crowd(checkpointEvery), steps, host, { arrays: [] }));
  const who = [startup.verdict, startup.planted].filter(Boolean).join(', ');
  return logicAnswers(calls, startup, ms, bin).map((reply, i) => bakedOf(reply, `the fixture (${who}; ${JSON.stringify(hosts[i])})`));
}

export function ranAsAskedProblems(baked: Baked, verdict: Verdict, host: Host, steps: number): string[] {
  const order: BlockOrder = host.block_order ?? 'ascending';
  return [
    ...hostProblems(baked, { verdict, form: verdict, threads: host.threads ?? null, block_order: order }),
    ...everyBlockRanProblems(baked, ITEM, steps, STEER.blocks, order),
    ...baked.traps.map((trap) => `${baked.what}: ${trap.item} trapped ${trap.kind} at step ${trap.step}`),
  ];
}

export const sameBitsAsProblems = (reference: Baked, other: Baked, steps: number): string[] => sameBitsProblems(reference, other, ITEM, steps);
