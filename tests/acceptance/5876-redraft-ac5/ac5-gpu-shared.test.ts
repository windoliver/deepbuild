import { describe, expect, it } from 'vitest';
import {
  DRAWER, GPU_OTHERS_LINE, TIMEOUT, gpuClients, inconclusive, measuredFrame, namesCommand, outsideUseBetween, readFrameCost, readsInconclusive,
  referenceMacModel, show, startDrawingAllTheTime, stopDrawer, timesCarried, useBuilds, useDrawer, useTemp,
} from './helpers.ts';

const ID = '#5876.651ba07b';
useBuilds(['show']);
const drawer = useDrawer();
const temp = useTemp();

function onReferenceMacOr(read: () => void): string {
  const model = referenceMacModel();
  if (model) return model;
  read();
  return inconclusive(`the GPU's other user here is a Metal drawer and the read is timed only on a reference Mac; this is ${process.platform} and not one`);
}

describe(`${ID} with other processes on the GPU past the frame budget check's line, the frame_cost read is INCONCLUSIVE, naming why, and carries no number`, () => {
  it(`${ID} beside a Metal process drawing all the time outside the read's lease, past the 0.05 line, the read is INCONCLUSIVE, names that process's command and carries no time`, async () => {
    onReferenceMacOr(() => readFrameCost(temp(), 1, 'the frame_cost read off a reference Mac'));
    const started = await startDrawingAllTheTime(drawer());
    let before;
    let after;
    let read;
    try {
      before = gpuClients();
      read = readFrameCost(temp(), 2, 'the frame_cost read beside the drawer');
      after = gpuClients();
    } finally {
      await stopDrawer(started);
    }
    const outside = outsideUseBetween(before, after);
    const drew = outside.byCommand.find((c) => c.command === DRAWER)?.share ?? 0;
    if (!(drew > GPU_OTHERS_LINE)) inconclusive(`the drawer used ${drew} of the read's span by ioreg, not past the line ${GPU_OTHERS_LINE}: ${JSON.stringify(outside.byCommand.slice(0, 4))}`);
    if (outside.byCommand[0]?.command !== DRAWER) inconclusive(`by ioreg ${outside.byCommand[0]?.command} used the most outside the read, not the drawer, so the command to name is not the test's: ${JSON.stringify(outside.byCommand.slice(0, 4))}; run with the display asleep`);
    expect(readsInconclusive(read), `beside the drawer at ${drew} of the GPU the read is INCONCLUSIVE: ${show(read)}`).toBe(true);
    expect(namesCommand(read, DRAWER), `the read names why, the GPU's other user ${DRAWER}: ${show(read)}`).toBe(true);
    expect(timesCarried(read), `the read carries no number in frame, rows or against: ${show(read)}`).toEqual([]);
  }, TIMEOUT);

  it(`${ID} with nothing started and the GPU's other users under the line, the same read is measured and carries the frame's times, so a read that is always INCONCLUSIVE fails`, () => {
    onReferenceMacOr(() => readFrameCost(temp(), 3, 'the frame_cost read off a reference Mac'));
    const before = gpuClients();
    const read = readFrameCost(temp(), 4, 'the frame_cost read with nothing started');
    const after = gpuClients();
    const outside = outsideUseBetween(before, after);
    if (!(outside.total < GPU_OTHERS_LINE)) inconclusive(`the GPU's other users used ${outside.total} of the read's span by ioreg, not under the line ${GPU_OTHERS_LINE}: ${JSON.stringify(outside.byCommand.slice(0, 4))}; run with the display asleep`);
    expect(readsInconclusive(read), `with nothing started the read is not INCONCLUSIVE: ${show(read)}`).toBe(false);
    const frame = measuredFrame(read, 'the read with nothing started');
    expect(frame.cpu.length > 0 && frame.gpu.length > 0, `the measured read carries the frame's CPU and GPU times: ${show(read)}`).toBe(true);
    expect(typeof read['machine'] === 'string' || (typeof read['machine'] === 'object' && read['machine'] !== null), `a measured read names its machine: ${show(read)}`).toBe(true);
  }, TIMEOUT);
});
