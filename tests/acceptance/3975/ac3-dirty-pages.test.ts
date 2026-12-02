import { describe, expect, it } from 'vitest';
import {
  arrayProblems, bakeCall, bakedOf, brief, everyBlockRanProblems, expectNoProblems, expectProblemsNaming, hostProblems, int32sOf, logicDebug, parallelOf, pieceOf, prebuild,
  sameBitsProblems, type Baked, type JsonObject,
} from '../212/helpers.ts';
import { PAGE, runBlockByBlockInNode } from '../212/programs.ts';
import { logicAnswers, syncedPagesOf, titlePrefix, type Startup, type Verdict } from './helpers.ts';
import { DIRTIED_PAGES, DIRTY, DIRTY_AT, dirtyParallel, dirtyWrites, programOf } from './programs.ts';

prebuild(logicDebug);
const ID = titlePrefix(3);
const TEST_LIMIT_MS = 10 * 60_000;
const ITEM = 'dirty';
const STEPS = 12;
const FIRST_JUDGED_STEP = 1;
const MOST_PAGES = 4;
const MOST_BYTES = 256 * 1024;
const WHOLE_MEMORY = DIRTY.memoryPages * PAGE;
const THREADS = [2, 4];

const piece: JsonObject = pieceOf({
  [ITEM]: {
    program: programOf('dirty_4_of_64'), writes: dirtyWrites, budget: { fuel: 1_000_000, memory: 4 }, checkpoint: { every: 1 },
    parallel: parallelOf(DIRTY.blocks, [['out_at', DIRTY.stride]], [['scratch_at', DIRTY.scratchBytes]], 500_000),
  },
}, { class: 'showpiece' });
function bakesUnder(verdict: Verdict, threads: readonly number[], startup: Startup = {}): Baked[] {
  const replies = logicAnswers(threads.map((t) => bakeCall(piece, STEPS, { threads: t })), { verdict, ...startup });
  return replies.map((reply, i) => bakedOf(reply, `4 of 64 pages dirtied (${[verdict, startup.planted].filter(Boolean).join(', ')}; ${threads[i]} threads)`));
}

function pagesEachStepWritesInNode(): number[][] {
  const memory = runBlockByBlockInNode(programOf('dirty_4_of_64'), dirtyParallel(), STEPS, { at: 0, bytes: WHOLE_MEMORY });
  const changed: number[][] = [];
  for (let k = 1; k < STEPS; k++) {
    const [before, after] = [memory.get(k - 1)!, memory.get(k)!];
    changed.push(Array.from({ length: DIRTY.memoryPages }, (_, p) => p).filter((p) => Buffer.compare(Buffer.from(before.subarray(p * PAGE, (p + 1) * PAGE)), Buffer.from(after.subarray(p * PAGE, (p + 1) * PAGE))) !== 0));
  }
  return changed;
}
function tailInNode(): number[][] {
  const regions = runBlockByBlockInNode(programOf('dirty_4_of_64'), dirtyParallel(), STEPS, { at: DIRTY_AT.tail, bytes: 16 });
  return [...regions.values()].map(int32sOf);
}
function syncProblems(baked: Baked, threads: number): string[] {
  const out: string[] = [];
  for (let k = FIRST_JUDGED_STEP; k < STEPS; k++) {
    const row = baked.rows.get(k)?.[ITEM];
    const pages = syncedPagesOf(row);
    if (!pages) { out.push(`${baked.what}, step ${k}: synced_pages is ${brief(row?.raw['synced_pages'] ?? null)}, not one whole count of pages per worker`); continue; }
    if (pages.length !== threads) out.push(`${baked.what}, step ${k}: synced_pages holds ${pages.length} counts, not one for each of the ${threads} workers: ${brief(pages)}`);
    pages.forEach((count, worker) => {
      if (count > MOST_PAGES) out.push(`${baked.what}, step ${k}: worker ${worker} copied ${count} pages (${count * PAGE} bytes${count * PAGE >= WHOLE_MEMORY ? ', the whole 4 MiB memory' : ''}), more than the ${MOST_PAGES} pages (${MOST_BYTES} bytes) step(k) dirtied`);
    });
  }
  return out;
}

describe(`${ID} an item whose step(k) dirties 4 of its 64 pages copies at most 4 pages into each worker's memory a step`, () => {
  it(`${ID} the item's step(k) dirties exactly 4 of its 64 memory pages a step, 4 MiB of memory, read in Node's own engine`, () => {
    expect(WHOLE_MEMORY, 'the item\'s memory is 4 MiB').toBe(4 * 1024 * 1024);
    expect(MOST_PAGES * PAGE, '4 pages are 256 KiB').toBe(MOST_BYTES);
    const changed = pagesEachStepWritesInNode();
    expect(changed.filter((pages) => JSON.stringify(pages) !== JSON.stringify(DIRTIED_PAGES)).map(brief), `INVALID unless every step after the first changes pages ${DIRTIED_PAGES.join(', ')} and no other`).toEqual([]);
  }, TEST_LIMIT_MS);

  it(`${ID} under worker_buffers on 2 and 4 threads, every step after the first reads synced_pages of at most 4 per worker, never the whole 4 MiB, with one_instance's bits`, () => {
    const [one] = bakesUnder('one_instance', [1]);
    const runs = bakesUnder('worker_buffers', THREADS);
    expectNoProblems([
      ...runs.flatMap((run, i) => [
        ...hostProblems(run, { verdict: 'worker_buffers', form: 'worker_buffers', threads: THREADS[i]! }),
        ...everyBlockRanProblems(run, ITEM, STEPS, DIRTY.blocks, 'ascending'),
        ...arrayProblems(run, `${ITEM}.tail`, tailInNode()),
        ...sameBitsProblems(one!, run, ITEM, STEPS),
      ]),
    ], 'the item\'s bakes under worker_buffers ran as asked, with the bytes Node\'s engine leaves block by block');
    expectNoProblems(runs.flatMap((run, i) => syncProblems(run, THREADS[i]!)), 'the pages each worker copied a step');
  }, TEST_LIMIT_MS);

  it(`${ID} a planted sync that copies the whole memory into each worker fails, naming step 1, the worker and the 4 MiB`, () => {
    const [whole] = bakesUnder('worker_buffers', [4], { planted: 'sync_copies_whole_memory' });
    expectProblemsNaming(syncProblems(whole!, 4), [', step 1: worker 0 copied 64 pages', 'the whole 4 MiB memory'], 'sync_copies_whole_memory');
  }, TEST_LIMIT_MS);
});
