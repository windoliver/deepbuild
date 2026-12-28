import test from 'node:test';
import { fixtures484, forestCall, gpuBinary, gpuRun, metalMac, tempDir, underLease } from './drive.mjs';
import { AC, clickProblems, drawnOf, flagProblems, indirectDrawProblems, settle } from './judge.mjs';

const TAG = `AC1 ${AC[1]}`;
const BATCHES = 2;
const UNBOUNDED = 'draw_count_unbounded';

test(`${TAG} the app's device reports no indirect validation: read back from the instance, VALIDATION_INDIRECT_CALL is off on the Metal device that draws a frame of the forest by indirect draws`, { timeout: 12 * 60_000 }, async () => {
  metalMac('the instance\'s flags');
  const bin = gpuBinary();
  const dir = tempDir('flag');
  try {
    const what = 'frame 0 of the forest';
    const [adapter, view] = await underLease(what, async () => gpuRun(bin, dir.dir, [{ call: 'adapter' }, await forestCall(dir.dir, { counts: true })], { what: 'deep-gpu run (adapter, then frame 0 of the forest)' }));
    const { frames, problems } = drawnOf(view, what);
    settle(TAG, [...flagProblems(adapter, 'the app\'s device'), ...problems, ...indirectDrawProblems(frames[0], 'trees', 'view', BATCHES, what)]);
  } finally { dir.remove(); }
});

test(`${TAG} a frame of the forest encodes no validation pass: under the planted draw that takes the count unbounded (--planted ${UNBOUNDED}) every tree draw's count is past its rows, and the trees still draw`, { timeout: 12 * 60_000 }, async () => {
  metalMac('the forest\'s frame');
  const bin = gpuBinary();
  const { forest, CROWN_TREE } = await fixtures484();
  const [x, y] = forest().crownPixel;
  const crown = { at: [x, y], names: `trees#${CROWN_TREE}`, why: `where the crown of trees#${CROWN_TREE} enters frame 0`, ifNot: 'the trees\' draws, whose counts are past their rows, drew nothing there, as draws a validation pass zeroed don\'t' };
  const dir = tempDir('unvalidated');
  try {
    const what = `frame 0 of the forest under --planted ${UNBOUNDED}`;
    const call = await forestCall(dir.dir, { counts: true, clicks: [{ frame: 0, at: [x + 0.5, y + 0.5] }] });
    const [view] = await underLease(what, () => gpuRun(bin, dir.dir, [call], { planted: UNBOUNDED, what: `deep-gpu run --planted ${UNBOUNDED} (frame 0 of the forest)` }));
    const { frames, problems } = drawnOf(view, what);
    settle(TAG, [...problems, ...indirectDrawProblems(frames[0], 'trees', 'view', BATCHES, what), ...clickProblems(frames[0], [crown], what)]);
  } finally { dir.remove(); }
});
