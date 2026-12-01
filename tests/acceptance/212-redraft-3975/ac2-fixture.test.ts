import { describe, expect, it } from 'vitest';
import {
  bakeCall, bakedInTheWebPlayer, bakedOf, everyBlockRanProblems, expectNoProblems, expectProblemsNaming, firstDifferingByte, hostProblems, logicAnswers, logicDebug,
  parallelOf, pieceOf, prebuild, sameBitsProblems, titlePrefix, type Baked, type Host, type JsonObject, type Startup, type Verdict,
} from './helpers.ts';
import { STEER, programOf, runBlockByBlockInNode, runWithNothingRestoredInNode, steerParallel } from '../212/programs.ts';

prebuild(logicDebug);
const ID = titlePrefix(2);
const ITEM = 'crowd';
const STEPS = 600;
const ONE_STEP = 1;
const TWO_STEPS = 2;
const SHUFFLE_SEED = 212_002;
const RUN_LIMIT_MS = 14 * 60_000;
const TEST_LIMIT_MS = 16 * 60_000;
const OUT_REGIONS = { at: STEER.npos, bytes: 2 * STEER.blocks * STEER.stride };
const PEEKS: JsonObject[] = [{ item: ITEM, at: OUT_REGIONS.at, len: OUT_REGIONS.bytes }, { item: ITEM, at: STEER.scratch, len: STEER.scratchBytes }];

const crowd = (checkpointEvery: number): JsonObject => pieceOf({
  [ITEM]: {
    program: programOf('steer'), writes: { pos: { type: 'vec2', count: STEER.agents } }, budget: { fuel: STEER.budgetFuel }, checkpoint: { every: checkpointEvery },
    parallel: parallelOf(STEER.blocks, [['npos_at', STEER.stride], ['nvel_at', STEER.stride]], [['scratch_at', STEER.scratchBytes]], STEER.blockFuel),
  },
}, { class: 'showpiece' });

function bakesUnder(startup: Startup, hosts: Host[], steps: number, checkpointEvery: number): Baked[] {
  const calls = hosts.map((host) => bakeCall(crowd(checkpointEvery), steps, host, { arrays: [], peek: PEEKS }));
  const who = [startup.verdict, startup.planted].filter(Boolean).join(', ');
  return logicAnswers(calls, startup, RUN_LIMIT_MS).map((reply, i) => bakedOf(reply, `the fixture (${who}; ${JSON.stringify(hosts[i])})`));
}
function ranAsAskedProblems(baked: Baked, verdict: Verdict, host: Host, steps: number): string[] {
  const order = host.block_order ?? 'ascending';
  return [
    ...hostProblems(baked, { verdict, form: verdict, threads: host.threads ?? null, block_order: order }),
    ...everyBlockRanProblems(baked, ITEM, steps, STEER.blocks, order),
    ...baked.traps.map((trap) => `${baked.what}: ${trap.item} trapped ${trap.kind} at step ${trap.step}`),
  ];
}
function whereTheBytesPart(reference: Baked, other: Baked): string | null {
  if (reference.peeks.length !== PEEKS.length || other.peeks.length !== PEEKS.length) return `${other.what}: the bakes hold ${reference.peeks.length} and ${other.peeks.length} peeks, not the ${PEEKS.length} asked for`;
  const inOuts = firstDifferingByte(reference.peeks[0]!, other.peeks[0]!);
  if (inOuts !== null) return `the first byte of the out regions that differs is byte ${OUT_REGIONS.at + inOuts} of memory, in block ${Math.floor((inOuts % (STEER.blocks * STEER.stride)) / STEER.stride)}'s slice`;
  const inScratch = firstDifferingByte(reference.peeks[1]!, other.peeks[1]!);
  return inScratch === null ? null : `the first byte that differs is byte ${STEER.scratch + inScratch} of memory, in the scratch region`;
}
function bitsProblems(reference: Baked, other: Baked, steps: number): string[] {
  const hashes = sameBitsProblems(reference, other, ITEM, steps);
  const bytes = whereTheBytesPart(reference, other);
  if (bytes === null) return hashes;
  return hashes.length ? hashes.map((problem) => `${problem}; ${bytes}`) : [`${other.what}: every hash equals ${reference.what}'s, and ${bytes}`];
}

function fixtureProblems(): string[] {
  const kept = { at: OUT_REGIONS.at, bytes: OUT_REGIONS.bytes, steps: [0] };
  const forward = runWithNothingRestoredInNode(programOf('steer'), steerParallel(), 1, [0, 1, 2, 3, 4, 5, 6, 7], kept).get(0)!;
  const backward = runWithNothingRestoredInNode(programOf('steer'), steerParallel(), 1, [7, 6, 5, 4, 3, 2, 1, 0], kept).get(0)!;
  const right = runBlockByBlockInNode(programOf('steer'), steerParallel(), 1, kept).get(0)!;
  const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString('hex');
  const out: string[] = [];
  if (firstDifferingByte(hex(forward), hex(backward)) === null) out.push('INVALID: the fixture\'s blocks write the same bytes in either order with nothing restored between them, so no order could show');
  if (firstDifferingByte(hex(forward), hex(right)) === null) out.push('INVALID: the fixture\'s blocks write the same bytes with nothing restored between them as they write each on the state the step left');
  return out;
}
function againstNodeProblems(baked: Baked, steps: number): string[] {
  const kept = { at: OUT_REGIONS.at, bytes: OUT_REGIONS.bytes, steps: [steps - 1] };
  const want = Buffer.from(runBlockByBlockInNode(programOf('steer'), steerParallel(), steps, kept).get(steps - 1)!).toString('hex');
  const at = firstDifferingByte(want, baked.peeks[0] ?? '');
  return at === null ? [] : [`${baked.what}: after ${steps} steps byte ${OUT_REGIONS.at + at} of memory, in block ${Math.floor((at % (STEER.blocks * STEER.stride)) / STEER.stride)}'s slice, isn't the byte the program leaves when Node's own engine runs each block on the state the step left`];
}

const HOSTS: Record<Verdict, Host[]> = {
  one_instance: [{ threads: 1 }, { threads: 4 }, { threads: 1, block_order: 'descending' }, { threads: 1, block_order: { shuffle: SHUFFLE_SEED } }],
  worker_buffers: [{ threads: 1 }, { threads: 4 }, { threads: 4, block_order: 'descending' }, { threads: 4, block_order: { shuffle: SHUFFLE_SEED } }],
};
const ranUnder = new Map<Verdict, Baked[]>();
function sixHundredStepsUnder(verdict: Verdict): Baked[] {
  if (!ranUnder.has(verdict)) ranUnder.set(verdict, bakesUnder({ verdict }, HOSTS[verdict], STEPS, 60));
  return ranUnder.get(verdict)!;
}

describe(`${ID} the 8,000-agent fixture with 8 blocks gives the same bits on any threads, in any block order, in both forms and in the web player`, () => {
  it(`${ID} in one instance: the same step hashes and deep hashes over 600 steps on 1 thread, on 4, in reverse and in a seeded shuffled order, and the bytes Node's engine leaves block by block`, () => {
    expectNoProblems(fixtureProblems(), 'the fixture, run in Node\'s own engine');
    const runs = sixHundredStepsUnder('one_instance');
    expectNoProblems(runs.flatMap((run, i) => ranAsAskedProblems(run, 'one_instance', HOSTS.one_instance[i]!, STEPS)), 'each bake ran the document\'s 8 blocks as asked');
    expectNoProblems(againstNodeProblems(runs[0]!, STEPS), 'the fixture on 1 thread in one instance');
    expectNoProblems(runs.slice(1).flatMap((run) => bitsProblems(runs[0]!, run, STEPS)), 'one instance, against its run on 1 thread in ascending order');
  }, TEST_LIMIT_MS);

  it(`${ID} worker_buffers: the same step hashes and deep hashes over 600 steps on 1 thread, on 4, in reverse and in a seeded shuffled order, as one instance gives`, () => {
    const reference = sixHundredStepsUnder('one_instance')[0]!;
    const runs = sixHundredStepsUnder('worker_buffers');
    expectNoProblems(runs.flatMap((run, i) => ranAsAskedProblems(run, 'worker_buffers', HOSTS.worker_buffers[i]!, STEPS)), 'each bake ran the document\'s 8 blocks as asked');
    expectNoProblems(runs.flatMap((run) => bitsProblems(reference, run, STEPS)), 'worker_buffers, against one instance on 1 thread in ascending order');
  }, TEST_LIMIT_MS);

  it(`${ID} the web player: the same step hashes and deep hashes over 600 steps as the app gives`, async () => {
    const reference = sixHundredStepsUnder('one_instance')[0]!;
    const [web] = await bakedInTheWebPlayer([{ piece: crowd(60), steps: STEPS, more: { peek: PEEKS }, what: 'the fixture' }], RUN_LIMIT_MS);
    expectNoProblems(everyBlockRanProblems(web!, ITEM, STEPS, STEER.blocks, 'ascending'), 'the web player ran the document\'s 8 blocks, one after another');
    expectNoProblems(bitsProblems(reference, web!, STEPS), 'the web player, against one instance on 1 thread in ascending order');
  }, TEST_LIMIT_MS);

  it(`${ID} a planted stepper that runs blocks in one instance without restoring S between them fails the shuffled comparison, naming the step and the first byte`, () => {
    const [ascending, shuffled] = bakesUnder({ verdict: 'one_instance', planted: 'blocks_run_without_restore' }, [{ threads: 1 }, { threads: 1, block_order: { shuffle: SHUFFLE_SEED } }], TWO_STEPS, 1);
    const problems = bitsProblems(ascending!, shuffled!, TWO_STEPS);
    expectProblemsNaming(problems, [], 'blocks_run_without_restore');
    expect(problems[0], 'the shuffled comparison names the step and the first byte').toMatch(/, step \d+: its (step|deep) hash is .*byte \d+ of memory/);
  }, TEST_LIMIT_MS);

  it(`${ID} a planted worker_buffers form that shares one scratch buffer between two blocks fails, naming the block and the byte`, () => {
    const [right] = bakesUnder({ verdict: 'one_instance' }, [{ threads: 1 }], ONE_STEP, 1);
    const [shared] = bakesUnder({ verdict: 'worker_buffers', planted: 'worker_buffers_share_scratch' }, [{ threads: 4 }], ONE_STEP, 1);
    expectProblemsNaming(bitsProblems(right!, shared!, ONE_STEP), ['byte ', 'in block 1\'s slice'], 'worker_buffers_share_scratch');
  }, TEST_LIMIT_MS);
});
