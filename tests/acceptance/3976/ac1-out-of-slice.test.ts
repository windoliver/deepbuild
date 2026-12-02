import { describe, expect, it } from 'vitest';
import { expectNoProblems, logicDebug, prebuild, type Baked } from '../212/helpers.ts';
import { ITEM, bakesOf, sameTrapProblems, titlePrefix, trapProblems, webBakesOf } from './helpers.ts';
import { EDGE, LATER_LOWER_WRITE, OUT3_END, SCRATCH_END, STRAYS, blockAtStepInNode, programOf, type Stray } from './programs.ts';

prebuild(logicDebug);
const ID = titlePrefix(1);
const TEST_LIMIT_MS = 12 * 60_000;
const PROGRAMS: Record<Stray, string> = { store: 'edge_store', fill: 'edge_fill', copy: 'edge_copy' };

let web: Promise<Baked[]> | undefined;
const inChrome = async (stray: Stray): Promise<Baked> => (await (web ??= webBakesOf(Object.values(PROGRAMS).map((name) => programOf(name)))))[Object.keys(PROGRAMS).indexOf(stray)]!;
async function everyEngineProblems(stray: Stray): Promise<string[]> {
  const native = bakesOf(programOf(PROGRAMS[stray]), [{ verdict: 'worker_buffers', threads: 4 }, { verdict: 'one_instance', threads: 1 }]);
  const runs = [...native, await inChrome(stray)];
  return [...runs.flatMap((run) => trapProblems(run, STRAYS[stray])), ...sameTrapProblems(runs)];
}

describe(`${ID} an out-of-slice write in block 3 traps block_write at its first out-of-slice byte, the same in worker_buffers, one_instance and headless Chrome`, () => {
  it(`${ID} each stray write changes bytes outside block 3's slice and scratch at offset ${OUT3_END} or ${SCRATCH_END} before a later write at ${LATER_LOWER_WRITE}, and the edge writes the step before change none, read in Node's own engine`, () => {
    for (const [stray, program] of Object.entries(PROGRAMS) as [Stray, string][]) {
      const edge = blockAtStepInNode(programOf(program), EDGE.edgeStep, EDGE.block).changedOutsideOwn;
      const stepOfStray = blockAtStepInNode(programOf(program), EDGE.strayStep, EDGE.block).changedOutsideOwn;
      expect(edge, `INVALID unless ${program}'s block 3 writes only its own slice and scratch at step ${EDGE.edgeStep}`).toEqual([]);
      expect(stepOfStray.includes(STRAYS[stray].offset) && stepOfStray.includes(LATER_LOWER_WRITE) && stepOfStray[0] === LATER_LOWER_WRITE, `INVALID unless ${program}'s block 3 changes byte ${STRAYS[stray].offset} and then byte ${LATER_LOWER_WRITE}, the lowest it changes, at step ${EDGE.strayStep}: ${stepOfStray.slice(0, 8).join(', ')}`).toBe(true);
    }
  }, TEST_LIMIT_MS);

  it(`${ID} block 3 storing a word whose last byte lands one byte past out[3], in out[4], traps block_write naming block 3 and offset ${OUT3_END} on worker_buffers on 4 threads, one_instance and the web player in headless Chrome`, async () => {
    expectNoProblems(await everyEngineProblems('store'), `${ITEM}: block 3's i32.store at ${OUT3_END - 3} at step ${EDGE.strayStep}`);
  }, TEST_LIMIT_MS);

  it(`${ID} block 3 running memory.fill from the end of its scratch over the shared heap traps block_write naming block 3 and the heap's first byte, offset ${SCRATCH_END}, on worker_buffers on 4 threads, one_instance and headless Chrome`, async () => {
    expectNoProblems(await everyEngineProblems('fill'), `${ITEM}: block 3's memory.fill of 32 bytes at ${SCRATCH_END - 16} over the heap at ${EDGE.heap}`);
  }, TEST_LIMIT_MS);

  it(`${ID} block 3 running a bulk memory.copy from the end of out[3] into out[4] traps block_write naming block 3 and offset ${OUT3_END} on worker_buffers on 4 threads, one_instance and headless Chrome`, async () => {
    expectNoProblems(await everyEngineProblems('copy'), `${ITEM}: block 3's memory.copy of 32 bytes to ${OUT3_END - 16}`);
  }, TEST_LIMIT_MS);
});
