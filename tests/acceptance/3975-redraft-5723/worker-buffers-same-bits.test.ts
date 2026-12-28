import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  REPO, bakeCall, bakeInHeadlessChrome, bakedOf, brief, everyBlockRanProblems, expectNoProblems, expectProblemsNaming, hostProblems,
  logicAnswers, logicRelease, parallelOf, pieceOf, prebuild, sameBitsProblems, webPlanCall,
  type Baked, type BlockOrder, type Json, type JsonObject, type Verdict,
} from '../212/helpers.ts';
import type { Program } from '../212/programs.ts';

const FIXTURE = join(REPO, 'tests', 'acceptance', '212-redraft-5376');
const ITEM = 'crowd';
const AGENTS = 8_000;
const BLOCKS = 8;
const STEPS = 600;
const STRIDE = 16_000;
const SCRATCH_BYTES = 16_004;
const BUDGET_FUEL = 1_500_000;
const BLOCK_FUEL = 1_000_000;
const CHECKPOINT_EVERY = 60;
const SHUFFLE_SEED = 5723;
const RUN_LIMIT_MS = 30 * 60_000;
const WORKER_BUFFERS = 'worker_buffers' as unknown as Verdict;
const ONE_INSTANCE: Verdict = 'one_instance';
const PLANTED_SYNC = 'sync_skips_dirty_page';

const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
function crowdProgram(): Program {
  const wat = readFileSync(join(FIXTURE, 'crowd.wat'), 'utf8');
  const held = (JSON.parse(readFileSync(join(FIXTURE, 'programs.json'), 'utf8')) as Record<string, { wat_sha256: string; wasm_base64: string }>)['crowd'];
  if (!held || held.wat_sha256 !== sha256(wat)) throw Error('INVALID: tests/acceptance/212-redraft-5376/programs.json holds no bytes assembled from crowd.wat as it stands; this is not a pass');
  const bytes = Buffer.from(held.wasm_base64, 'base64');
  return { name: 'crowd', wat, bytes, b64: held.wasm_base64, sha: sha256(bytes) };
}

const crowd: JsonObject = pieceOf({
  [ITEM]: {
    program: crowdProgram(),
    writes: { pos: { type: 'vec2', count: AGENTS } },
    budget: { fuel: BUDGET_FUEL },
    checkpoint: { every: CHECKPOINT_EVERY },
    parallel: parallelOf(BLOCKS, [['agents_at', STRIDE]], [['scratch_at', SCRATCH_BYTES]], BLOCK_FUEL),
  },
});

interface Run { threads: number; block_order: BlockOrder }
const runInWords = (verdict: Verdict, run: Run, planted?: string): string =>
  `${String(verdict)} on ${run.threads} ${run.threads === 1 ? 'thread' : 'threads'}, blocks ${brief(run.block_order)}${planted ? `, planted ${planted}` : ''}`;
function bakesOfTheCrowd(verdict: Verdict, runs: Run[], planted?: string): Baked[] {
  const replies = logicAnswers(runs.map((run) => bakeCall(crowd, STEPS, run, { arrays: [] })), { verdict, ...(planted ? { planted } : {}) }, RUN_LIMIT_MS, logicRelease());
  return replies.map((reply, i) => bakedOf(reply, runInWords(verdict, runs[i]!, planted)));
}
function soundRunProblems(baked: Baked, verdict: Verdict, run: Run): string[] {
  return [
    ...baked.traps.map((trap) => `${baked.what}: ${trap.item} trapped ${trap.kind} at step ${trap.step}${trap.block === null ? '' : ` in block ${trap.block}`}`),
    ...hostProblems(baked, { form: String(verdict), threads: run.threads, block_order: run.block_order as Json }),
    ...everyBlockRanProblems(baked, ITEM, STEPS, BLOCKS, run.block_order),
  ];
}
function stepHashAndBlockFuelProblems(reference: Baked, other: Baked): string[] {
  const out: string[] = [];
  for (let k = 0; k < STEPS; k++) {
    const [want, got] = [reference.rows.get(k)?.[ITEM], other.rows.get(k)?.[ITEM]];
    if (!want?.hash || got?.hash !== want.hash) out.push(`${other.what}, step ${k}: its step hash is ${got?.hash ?? null}, and ${reference.what} has ${want?.hash ?? null}`);
    if (!want?.blocks || JSON.stringify(got?.blocks ?? null) !== JSON.stringify(want.blocks)) out.push(`${other.what}, step ${k}: its block fuel is ${brief(got?.blocks ?? null)}, and ${reference.what} has ${brief(want?.blocks ?? null)}`);
  }
  return out;
}

const baked = new Map<string, Baked[]>();
const bakedOnce = (key: string, bake: () => Baked[]): Baked[] => {
  if (!baked.has(key)) baked.set(key, bake());
  return baked.get(key)!;
};
const WORKER_RUNS: Run[] = [
  { threads: 1, block_order: 'ascending' },
  { threads: 2, block_order: 'ascending' },
  { threads: 4, block_order: 'ascending' },
  { threads: 8, block_order: 'ascending' },
  { threads: 4, block_order: 'descending' },
  { threads: 4, block_order: { shuffle: SHUFFLE_SEED } },
];
const REFERENCE_RUN: Run = { threads: 1, block_order: 'ascending' };
const PLANTED_RUN: Run = { threads: 4, block_order: 'ascending' };
const workerBuffersBakes = (): Baked[] => bakedOnce('worker_buffers', () => bakesOfTheCrowd(WORKER_BUFFERS, WORKER_RUNS));
const oneInstanceReference = (): Baked => bakedOnce('one_instance', () => bakesOfTheCrowd(ONE_INSTANCE, [REFERENCE_RUN]))[0]!;
const workerBuffersBakeOf = (run: Run): Baked =>
  workerBuffersBakes()[WORKER_RUNS.findIndex((held) => held.threads === run.threads && JSON.stringify(held.block_order) === JSON.stringify(run.block_order))]!;

async function webPlayerBake(): Promise<Baked> {
  const [runner, plan] = logicAnswers([{ call: 'web_runner' }, webPlanCall(crowd, STEPS)], {}, RUN_LIMIT_MS, logicRelease());
  expect(typeof runner!['source'], 'deep-logic serves the web runner').toBe('string');
  expect(plan!['ok'], `web_plan takes the crowd: ${brief(plan)}`).toBe(true);
  const [reply] = await bakeInHeadlessChrome(runner!['source'] as string, [plan!['request']!], RUN_LIMIT_MS);
  return bakedOf(reply!, 'the web player in headless Chrome');
}

describe('worker_buffers on the 8,000-agent crowd of 212-redraft-5376 gives the same bits on any thread count', () => {
  prebuild(logicRelease);

  test('#5723.8ce77f18 worker_buffers on 2, 4 and 8 threads keeps the 1-thread run\'s step hash and block fuel at every one of 600 steps, with no trap', () => {
    const reference = workerBuffersBakeOf(WORKER_RUNS[0]!);
    const problems = soundRunProblems(reference, WORKER_BUFFERS, WORKER_RUNS[0]!);
    for (const threads of [2, 4, 8]) {
      const run: Run = { threads, block_order: 'ascending' };
      const other = workerBuffersBakeOf(run);
      problems.push(...soundRunProblems(other, WORKER_BUFFERS, run), ...stepHashAndBlockFuelProblems(reference, other));
    }
    expectNoProblems(problems, 'worker_buffers on 2, 4 and 8 threads against 1 thread');
  });

  test('#3975.ee809b76 over 600 steps worker_buffers on 1, 2 and 4 threads, reversed and shuffled, and the web player in headless Chrome match one_instance\'s step and deep hashes', async () => {
    const reference = oneInstanceReference();
    const problems = soundRunProblems(reference, ONE_INSTANCE, REFERENCE_RUN);
    for (const run of WORKER_RUNS.filter((held) => held.threads !== 8)) {
      const other = workerBuffersBakeOf(run);
      problems.push(...soundRunProblems(other, WORKER_BUFFERS, run), ...sameBitsProblems(reference, other, ITEM, STEPS));
    }
    problems.push(...sameBitsProblems(reference, await webPlayerBake(), ITEM, STEPS));
    expectNoProblems(problems, 'worker_buffers, its block orders and the web player against one_instance on 1 thread');
  });

  test('#5723.16b7e691 #3975.1b9e42e3 the same-bits judge fails a worker_buffers sync planted to skip a page step(k) dirtied, naming step 1\'s hash', () => {
    const [planted] = bakesOfTheCrowd(WORKER_BUFFERS, [PLANTED_RUN], PLANTED_SYNC);
    expectProblemsNaming(sameBitsProblems(oneInstanceReference(), planted!, ITEM, STEPS), [', step 1:', 'step hash'], `${planted!.what} against one_instance on 1 thread`);
  });
});
