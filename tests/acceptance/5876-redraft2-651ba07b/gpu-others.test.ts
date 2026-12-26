import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  LOAD_NAME, benchmark, brief, buildDeepShow, buildLoad, drewPastTheLine, expectAFrameCostReply, freshFolder, inconclusive, isTimeOrRowNumber,
  numbersIn, offTheReferenceMac, readFrameCost, readsInconclusive, removeFolder, running, startLoadOutsideTheTree, stopLoad, stringsIn, throttle,
  waitUntilTheLoadDraws, type Load,
} from './helpers.ts';

let bin = '';
let deepShow = '';
let loadBin = '';
let load: Load | null = null;
beforeAll(() => {
  bin = freshFolder('bin');
  deepShow = buildDeepShow(bin);
  loadBin = buildLoad(bin);
}, 3_600_000);
afterAll(() => {
  stopLoad(load);
  removeFolder(bin);
});

describe('AC5 a frame_cost read with other processes on the GPU', () => {
  it('AC5 a frame_cost read on a GPU other processes left alone carries the frame\'s measured GPU time, so a read that is always INCONCLUSIVE fails', async () => {
    const { gpuMark, gpuOthersSince } = await throttle();
    const { GPU_OTHERS_LINE } = await benchmark();
    const mark = gpuMark();
    const read = readFrameCost(deepShow);
    const others = gpuOthersSince(mark);
    const reply = expectAFrameCostReply(read);
    const off = await offTheReferenceMac();
    if (off) inconclusive(`the read is judged only on a reference Mac: ${off}`);
    if (typeof others.share !== 'number') inconclusive(`the GPU's other users weren't read over the read: ${brief(others)}`);
    if (others.share > GPU_OTHERS_LINE) inconclusive(`other processes used ${others.share.toFixed(3)} of the GPU over the read, past the line of ${GPU_OTHERS_LINE}, most by ${others.top?.command}`);
    console.log(`AC5 quiet read: gpu_others ${others.share.toFixed(3)}; reply ${brief(reply, 1200)}`);
    expect(readsInconclusive(reply), `a read with gpu_others ${others.share.toFixed(3)}, under the line of ${GPU_OTHERS_LINE}, isn't INCONCLUSIVE: ${brief(reply, 2000)}`).toBe(false);
    const gpuTimes = numbersIn(reply.frame).filter(({ path, value }) => /gpu_ms/.test(path) && Number.isFinite(value) && value > 0);
    expect(gpuTimes.length, `the read's frame carries its measured gpu_ms: ${brief(reply.frame)}`).toBeGreaterThan(0);
  }, 900_000);

  it('AC5 with another process drawing on the GPU past the frame budget check\'s line through the read, the frame_cost read is INCONCLUSIVE, names that process and carries no number', async () => {
    const { gpuMark, gpuOthersSince } = await throttle();
    const { GPU_OTHERS_LINE } = await benchmark();
    const off = await offTheReferenceMac();
    try {
      let before = null;
      if (!off) {
        load = startLoadOutsideTheTree(loadBin);
        before = await waitUntilTheLoadDraws(load);
      }
      const mark = gpuMark();
      const read = readFrameCost(deepShow);
      const others = gpuOthersSince(mark);
      const drawingAtTheEnd = load !== null && running(load.pid);
      const reply = expectAFrameCostReply(read);
      if (off) inconclusive(`the read is judged only on a reference Mac: ${off}`);
      if (!drewPastTheLine(others, GPU_OTHERS_LINE) || !drawingAtTheEnd)
        inconclusive(`the load (${LOAD_NAME}, deep-gpu's calibrate) didn't draw past the line of ${GPU_OTHERS_LINE} through the read: before it ${brief(before)}, over it ${brief(others)}, still running at its end ${drawingAtTheEnd}`);
      console.log(`AC5 loaded read: gpu_others ${others.share?.toFixed(3)} most by ${others.top?.command}; reply ${brief(reply, 1200)}`);
      expect(readsInconclusive(reply), `with ${LOAD_NAME} at ${others.share?.toFixed(3)} of the GPU over the read, the read is INCONCLUSIVE: ${brief(reply, 2000)}`).toBe(true);
      expect(stringsIn(reply).some((s) => s.includes(LOAD_NAME)), `the INCONCLUSIVE read names why, the process on the GPU (${LOAD_NAME}): ${brief(reply, 2000)}`).toBe(true);
      expect(numbersIn(reply).filter(isTimeOrRowNumber), `the INCONCLUSIVE read carries no time or row number: ${brief(reply, 2000)}`).toEqual([]);
    } finally {
      stopLoad(load);
      load = null;
    }
  }, 900_000);
});
