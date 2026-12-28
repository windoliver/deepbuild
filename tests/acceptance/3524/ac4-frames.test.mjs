import test from 'node:test';
import { forestAndCrowdFrames, forestCall, gpuBinary, gpuRun, mergeBaseFrames, referenceMac, tempDir, underLease } from './drive.mjs';
import { AC, controlProblems, sameFramesProblems, settle } from './judge.mjs';

const TAG = `AC4 ${AC[4]}`;
const BY_CENTER = 'gpu_cull_by_center';

async function frameZeroUnder(planted, bin) {
  const dir = tempDir('control');
  try {
    const [view] = await gpuRun(bin, dir.dir, [await forestCall(dir.dir)], { planted, what: `deep-gpu run --planted ${planted} (frame 0 of the forest)` });
    return [view?.frames?.[0]?.pixel_hash ?? null];
  } finally { dir.remove(); }
}

test(`${TAG} #484's forest hashes as on the merge base at each of the 61 frames of its 10 s orbit, and so does its crowd's frame; #484's planted cull that tests element centers (--planted ${BY_CENTER}) fails the same comparison at frame 0`, { timeout: 18 * 60_000 }, async (t) => {
  const machine = await referenceMac('a pixel hash');
  const bin = gpuBinary();
  const { base, planted, drawn } = await underLease('the forest\'s and the crowd\'s frames', async () => {
    const base = await mergeBaseFrames(machine, TAG);
    return { base, planted: await frameZeroUnder(BY_CENTER, bin), drawn: await forestAndCrowdFrames(bin, 'this checkout\'s build') };
  });
  t.diagnostic(`the merge base's frames: ${base.from}`);
  settle(TAG, [
    ...controlProblems(sameFramesProblems('#484\'s forest', base.forest.slice(0, 1), planted), 0, BY_CENTER),
    ...sameFramesProblems('#484\'s forest', base.forest, drawn.forest),
    ...sameFramesProblems('#484\'s crowd', base.crowd, drawn.crowd),
  ]);
});
