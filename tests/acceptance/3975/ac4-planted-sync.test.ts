import { describe, expect, it } from 'vitest';
import { expectNoProblems, expectProblemsNaming, firstDifferingByte, logicDebug, prebuild } from '../212/helpers.ts';
import { PAGE, STEER, programOf, steerParallel } from '../212/programs.ts';
import { crowdBakes, ranAsAskedProblems, sameBitsAsProblems } from './fixture.ts';
import { titlePrefix } from './helpers.ts';

prebuild(logicDebug);
const ID = titlePrefix(4);
const STEPS = 3;
const RUN_LIMIT_MS = 8 * 60_000;
const TEST_LIMIT_MS = 10 * 60_000;
const SKIPPED_PAGE = 10;

type Exports = { memory: WebAssembly.Memory; init(seed: bigint): void; step(k: bigint): void; block(k: bigint, b: number): void; join(k: bigint): void };
function stepOneOutsInNode(staleWorkerPage: number | null): string {
  const ex = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(programOf('steer').bytes)), {}).exports as unknown as Exports;
  const memory = (): Uint8Array => new Uint8Array(ex.memory.buffer);
  const parallel = steerParallel();
  ex.init(0n);
  let workerSaw = memory().slice();
  for (let k = 0; k < 2; k++) {
    ex.step(BigInt(k));
    const state = memory().slice();
    const worker = state.slice();
    if (k > 0 && staleWorkerPage !== null) worker.set(workerSaw.subarray(staleWorkerPage * PAGE, (staleWorkerPage + 1) * PAGE), staleWorkerPage * PAGE);
    const slices: [number, Uint8Array][] = [];
    for (let b = 0; b < parallel.blocks; b++) {
      memory().set(worker);
      for (const scratch of parallel.scratch) memory().fill(0, scratch.at, scratch.at + scratch.bytes);
      ex.block(BigInt(k), b);
      for (const out of parallel.out) slices.push([out.at + b * out.stride, memory().slice(out.at + b * out.stride, out.at + (b + 1) * out.stride)]);
    }
    workerSaw = state;
    memory().set(state);
    for (const [at, bytes] of slices) memory().set(bytes, at);
    ex.join(BigInt(k));
  }
  return Buffer.from(memory().subarray(STEER.npos, STEER.npos + 2 * STEER.blocks * STEER.stride)).toString('hex');
}
function pagesStepWritesInNode(k: number): number[] {
  const ex = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(programOf('steer').bytes)), {}).exports as unknown as Exports;
  ex.init(0n);
  for (let j = 0; j < k; j++) ex.step(BigInt(j));
  const before = new Uint8Array(ex.memory.buffer).slice();
  ex.step(BigInt(k));
  const after = new Uint8Array(ex.memory.buffer);
  return Array.from({ length: after.length / PAGE }, (_, p) => p).filter((p) => Buffer.compare(Buffer.from(before.subarray(p * PAGE, (p + 1) * PAGE)), Buffer.from(after.subarray(p * PAGE, (p + 1) * PAGE))) !== 0);
}

describe(`${ID} a sync that skips a page step(k) dirtied fails criterion 2's comparison on step 1's hash`, () => {
  it(`${ID} the fixture's step(1) dirties page ${SKIPPED_PAGE}, its highest, and blocks that read that page as step 0 left it write other bytes, read in Node's own engine`, () => {
    expect(pagesStepWritesInNode(1).at(-1), 'INVALID unless page 10 is the highest page the fixture\'s step(1) writes').toBe(SKIPPED_PAGE);
    expect(firstDifferingByte(stepOneOutsInNode(null), stepOneOutsInNode(SKIPPED_PAGE)), 'INVALID unless a stale page 10 changes step 1\'s out regions').not.toBeNull();
  }, TEST_LIMIT_MS);

  it(`${ID} a planted worker_buffers sync that leaves out the highest page step(k) dirtied (sync_skips_dirty_page) fails the comparison with one_instance, naming step 1's hash`, () => {
    const [one] = crowdBakes({ verdict: 'one_instance' }, [{ threads: 1 }], STEPS, 1, RUN_LIMIT_MS);
    const [skips] = crowdBakes({ verdict: 'worker_buffers', planted: 'sync_skips_dirty_page' }, [{ threads: 4 }], STEPS, 1, RUN_LIMIT_MS);
    expectNoProblems([...ranAsAskedProblems(one!, 'one_instance', { threads: 1 }, STEPS), ...ranAsAskedProblems(skips!, 'worker_buffers', { threads: 4 }, STEPS)], 'both bakes ran the document\'s 8 blocks as asked');
    expectProblemsNaming(sameBitsAsProblems(one!, skips!, STEPS), [', step 1: its step hash is '], 'sync_skips_dirty_page');
  }, TEST_LIMIT_MS);
});
