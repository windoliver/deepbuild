import { describe, expect, it } from 'vitest';
import {
  VERDICTS, arrayProblems, bakeCall, bakedOf, everyBlockRanProblems, expectNoProblems, expectProblemsNaming, hostProblems, int32sOf, logicAnswers, logicDebug,
  parallelOf, pieceOf, prebuild, sameBitsProblems, titlePrefix, type Baked, type Startup,
} from './helpers.ts';
import { WEAVE, programOf, runBlockByBlockInNode, weaveParallel, weaveWrites } from '../212/programs.ts';

prebuild(logicDebug);
const ID = titlePrefix(4);
const TEST_LIMIT_MS = 10 * 60_000;
const STEPS = 6;
const THREADS = [1, 4];
const WRITTEN = { at: WEAVE.out, bytes: WEAVE.tail + 16 - WEAVE.out };

const piece = pieceOf({
  weave: { program: programOf('weave'), writes: weaveWrites, checkpoint: { every: 1 }, parallel: parallelOf(WEAVE.blocks, [['out_at', WEAVE.stride]], [['scratch_at', WEAVE.scratchBytes]], 500_000) },
}, { class: 'showpiece' });
function onOneAndFourThreads(startup: Startup): Baked[] {
  const replies = logicAnswers(THREADS.map((threads) => bakeCall(piece, STEPS, { threads })), startup);
  return replies.map((reply, i) => bakedOf(reply, `weave (${[startup.verdict, startup.planted].filter(Boolean).join(', ')}; ${THREADS[i]} ${THREADS[i] === 1 ? 'thread' : 'threads'})`));
}
function inNode(): { cells: number[][]; tail: number[][] } {
  const words = [...runBlockByBlockInNode(programOf('weave'), weaveParallel(), STEPS, WRITTEN).values()].map(int32sOf);
  return { cells: words.map((w) => w.slice(0, 128)), tail: words.map((w) => w.slice(128)) };
}

describe(`${ID} the block count is the document's, never the machine's`, () => {
  it(`${ID} the document's block count is what a run on 1 thread and a run on 4 both use, in both forms, with the bytes Node's engine leaves block by block`, () => {
    const want = inNode();
    const problems = VERDICTS.flatMap((verdict) => {
      const runs = onOneAndFourThreads({ verdict });
      return [
        ...runs.flatMap((run, i) => [
          ...hostProblems(run, { verdict, form: verdict, threads: THREADS[i]! }),
          ...everyBlockRanProblems(run, 'weave', STEPS, WEAVE.blocks, 'ascending'),
          ...arrayProblems(run, 'weave.cells', want.cells),
          ...arrayProblems(run, 'weave.tail', want.tail),
        ]),
        ...sameBitsProblems(runs[0]!, runs[1]!, 'weave', STEPS),
      ];
    });
    expectNoProblems(problems, 'weave\'s 8 blocks on 1 thread and on 4');
  }, TEST_LIMIT_MS);

  it(`${ID} a planted stepper that takes its block count from the machine's cores gives a different deep hash on 1 thread and on 4 and fails, naming the step`, () => {
    const [one, four] = onOneAndFourThreads({ verdict: 'worker_buffers', planted: 'block_count_from_threads' });
    expect(one!.checkpoints['weave']?.get(1), 'the planted stepper leaves another deep hash after step 0 on 1 thread than on 4').not.toBe(four!.checkpoints['weave']?.get(1));
    expectProblemsNaming(sameBitsProblems(one!, four!, 'weave', STEPS), [', step 0: its step hash is '], 'block_count_from_threads');
  }, TEST_LIMIT_MS);
});
