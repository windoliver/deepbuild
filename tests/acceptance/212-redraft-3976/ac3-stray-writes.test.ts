import { describe, it } from 'vitest';
import {
  VERDICTS, arrayProblems, bakeCall, bakedOf, brief, expectNoProblems, int32sOf, logicAnswers, logicDebug, parallelOf, pieceOf, prebuild, titlePrefix,
  type Baked, type BlockOrder, type JsonObject, type Verdict,
} from './helpers.ts';
import { PAGE, STRAYS, WEAVE, pairWrites, programOf, runBlockByBlockInNode, weaveParallel, weaveWrites, type ProgramName, type Stray } from '../212/programs.ts';

prebuild(logicDebug);
const ID = titlePrefix(3);
const TEST_LIMIT_MS = 10 * 60_000;
const STEPS = 8;
const WRITTEN = { at: WEAVE.out, bytes: WEAVE.tail + 16 - WEAVE.out };
const FIRST_STRAY_STORE: Record<Stray, { step: number; block: number; offset: number }> = {
  neighbour: { ...STRAYS.neighbour, offset: STRAYS.neighbour.offset + 3 },
  heap: STRAYS.heap,
  two: STRAYS.two,
};

const pieceWith = (program: ProgramName): JsonObject => pieceOf({
  weave: { program: programOf(program), writes: weaveWrites, checkpoint: { every: 1 }, parallel: parallelOf(WEAVE.blocks, [['out_at', WEAVE.stride]], [['scratch_at', WEAVE.scratchBytes]], 500_000) },
  tally: { program: programOf('ping'), writes: pairWrites },
});
function bakedUnder(verdict: Verdict, program: ProgramName, order: BlockOrder): Baked {
  const [reply] = logicAnswers([bakeCall(pieceWith(program), STEPS, { threads: verdict === 'worker_buffers' ? 4 : 1, block_order: order })], { verdict });
  return bakedOf(reply!, `${program} (${verdict}, blocks ${brief(order)})`);
}
function goodStepsInNode(stray: Stray): { cells: number[][]; tail: number[][] } {
  const regions = runBlockByBlockInNode(programOf(`weave_${stray}`), weaveParallel(), STRAYS[stray].step, WRITTEN);
  const words = [...regions.values()].map(int32sOf);
  return { cells: words.map((w) => w.slice(0, 128)), tail: words.map((w) => w.slice(128)) };
}
function strayProblems(baked: Baked, stray: Stray): string[] {
  const want = FIRST_STRAY_STORE[stray];
  const out: string[] = [];
  const named = baked.traps.map((t) => ({ item: t.item, kind: t.kind, step: t.step, block: t.block, offset: t.offset }));
  const expected = [{ item: 'weave', kind: 'block_write', step: want.step, block: want.block, offset: want.offset }];
  if (JSON.stringify(named) !== JSON.stringify(expected)) out.push(`${baked.what}: the bake's traps are ${brief(named)}, not one block_write naming block ${want.block} and offset ${want.offset} at step ${want.step}`);
  const good = goodStepsInNode(stray);
  const lastGood = { cells: good.cells.at(-1)!, tail: good.tail.at(-1)! };
  const kept = (rows: number[][], last: number[]): number[][] => [...rows, ...Array.from({ length: STEPS - rows.length }, () => last)];
  out.push(...arrayProblems(baked, 'weave.cells', kept(good.cells, lastGood.cells)), ...arrayProblems(baked, 'weave.tail', kept(good.tail, lastGood.tail)));
  for (let k = 0; k < STEPS; k++) {
    const [weave, tally] = [baked.rows.get(k)?.['weave'], baked.rows.get(k)?.['tally']];
    if (weave?.failed !== (k >= want.step)) out.push(`${baked.what}, step ${k}: weave's failed is ${brief(weave?.failed ?? null)}, and its block trapped at step ${want.step}`);
    if (!tally || tally.failed || tally.hash === null) out.push(`${baked.what}, step ${k}: the piece's other item didn't step: ${brief(tally?.raw ?? null)}`);
    const before = baked.arrays.get(k - 1)?.['tally.x'];
    if (k > 0 && JSON.stringify(baked.arrays.get(k)?.['tally.x']) === JSON.stringify(before)) out.push(`${baked.what}, step ${k}: the piece's other item wrote the values of the step before`);
  }
  return out;
}

describe(`${ID} a block that writes outside its slices and scratch traps block_write, and the rest of the piece plays on`, () => {
  it(`${ID} a block that writes its neighbour's slice traps block_write, naming block 3 and the first offset, the item's arrays keep the last good step's and the other item plays on, in both forms`, () => {
    expectNoProblems(VERDICTS.flatMap((verdict) => strayProblems(bakedUnder(verdict, 'weave_neighbour', 'ascending'), 'neighbour')), 'block 3 writes two bytes of block 4\'s slice at step 5');
  }, TEST_LIMIT_MS);

  it(`${ID} a block that allocates from the shared heap traps the same way, naming the allocator's page`, () => {
    const runs = VERDICTS.map((verdict) => bakedUnder(verdict, 'weave_heap', 'ascending'));
    expectNoProblems(runs.flatMap((run) => strayProblems(run, 'heap')), 'block 6 allocates from the heap at step 3');
    const pages = runs.map((run) => (run.traps[0]?.offset === null || run.traps[0]?.offset === undefined ? null : Math.floor(run.traps[0].offset / PAGE)));
    expectNoProblems(pages.filter((page) => page !== Math.floor(WEAVE.heapPointer / PAGE)).map((page) => `the trap names page ${page}, and the allocator keeps its pointer in page ${Math.floor(WEAVE.heapPointer / PAGE)}`), 'the page the trap names');
  }, TEST_LIMIT_MS);

  it(`${ID} with blocks 2 and 5 both writing outside their slices the trap names block 2 in both forms, whichever runs first`, () => {
    const orders: BlockOrder[] = ['ascending', 'descending'];
    expectNoProblems(VERDICTS.flatMap((verdict) => orders.flatMap((order) => strayProblems(bakedUnder(verdict, 'weave_two', order), 'two'))), 'blocks 2 and 5 both write outside their slices at step 4');
  }, TEST_LIMIT_MS);
});
