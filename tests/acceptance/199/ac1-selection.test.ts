import { describe, expect, it } from 'vitest';
import { HD, focalPx, select, type Tree, type V3 } from './formula.ts';
import { ITEM, TIMEOUT, channels, chunkRow, failsNaming, frameAt, framesOf, meshItem, none, requireMetal, runGpu, sceneDoc, stepped, useBin, useFolder, viewCall, type GpuPlant, type JsonObject } from './helpers.ts';
import { POSES, THREE_LEVEL, threeLevel, type Stored } from './trees.ts';

const gpu = useBin('deep-gpu');
const folder = useFolder();
const EXPECTED: number[][] = [[0], [1, 2, 3, 4], [1, 2, 13, 14, 15, 16, 17, 18, 19, 20], [1, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20], THREE_LEVEL.leaves];
const STEPS = 10;
const FPS = 10;
const TARGET: V3 = [0, 0, 0];
const FAR = 40_000;
const focal = focalPx(HD);

function flight(): V3[] {
  const out: V3[] = [POSES[0]!];
  for (let leg = 0; leg + 1 < POSES.length; leg++) {
    const [a, b] = [POSES[leg]!, POSES[leg + 1]!];
    for (let k = 1; k <= STEPS; k++) out.push([a[0] + ((b[0] - a[0]) * k) / STEPS, a[1] + ((b[1] - a[1]) * k) / STEPS, a[2] + ((b[2] - a[2]) * k) / STEPS]);
  }
  return [...out, ...out.slice(0, -1).reverse()];
}
const FLIGHT = flight();
const AT_POSE_5 = (POSES.length - 1) * STEPS;

const still = (tree: Stored, pose: V3, n: number): JsonObject => sceneDoc(`three-level-pose-${n}`, { items: { [ITEM]: meshItem(tree.sha) }, eye: pose, target: TARGET, far: FAR });
const flying = (tree: Stored): JsonObject => sceneDoc('three-level-flight', { items: { [ITEM]: meshItem(tree.sha) }, eye: POSES[0]!, target: TARGET, far: FAR, extra: channels(stepped(FPS, FLIGHT)) });

function against(tree: Tree, eye: V3, selected: number[], where: string): string[] {
  const want = select(tree, eye, focal).selected;
  const failures: string[] = [];
  for (const id of selected) if (!want.includes(id)) failures.push(`${where}: chunk ${id} is selected, which the formula doesn't select there (it selects ${want.join(', ')})`);
  for (const id of want) if (!selected.includes(id)) failures.push(`${where}: chunk ${id} isn't selected, which the formula selects there (selected: ${selected.join(', ')})`);
  return failures;
}

function flown(tree: Stored, store: string, planted?: GpuPlant): number[][] {
  const out = folder();
  const [reply] = runGpu(gpu(), out, [viewCall(out, { doc: flying(tree), store, fps: FPS, frames: FLIGHT.length })], planted);
  const frames = framesOf(reply!, 'the flight');
  return FLIGHT.map((_, n) => chunkRow(frameAt(frames, n, 'the flight'), ITEM, `the flight's frame ${n}`).selected);
}
const flightFailures = (tree: Tree, rows: number[][]): string[] => rows.flatMap((selected, n) => against(tree, FLIGHT[n]!, selected, `frame ${n} at [${FLIGHT[n]!.join(', ')}]`));

describe('#199.57d22ae7 selection is the formula', () => {
  it('#199.57d22ae7 through a 60° camera at 1080p, each of the five poses selects exactly the chunks the formula gives', () => {
    requireMetal();
    const [out, store] = [folder(), folder()];
    const tree = threeLevel(store);
    expect(POSES.map((pose) => select(tree.tree, pose, focal).selected), 'the formula at the five poses, at a focal length of 960 ÷ tan 30° px').toEqual(EXPECTED);
    const replies = runGpu(gpu(), out, POSES.map((pose, n) => viewCall(out, { doc: still(tree, pose, n + 1), store, frames: 1 })));
    const failures = POSES.flatMap((pose, n) => {
      const where = `pose ${n + 1} at [${pose.join(', ')}]`;
      const row = chunkRow(frameAt(framesOf(replies[n]!, where), 0, where), ITEM, where);
      console.log(`#199.57d22ae7 ${where}: selected ${row.selected.join(', ')}; the formula ${EXPECTED[n]!.join(', ')}`);
      return [...against(tree.tree, pose, row.selected, where), ...against(tree.tree, pose, row.drawn, `${where}, drawn`)];
    });
    none(failures, 'the selection at the five poses');
  }, TIMEOUT);

  it('#199.57d22ae7 flying from pose 1 to pose 5 and seeking straight to pose 5 select the same chunk IDs, and every frame of the flight out and back selects the formula\'s chunks', () => {
    requireMetal();
    const [out, store] = [folder(), folder()];
    const tree = threeLevel(store);
    const rows = flown(tree, store);
    const [reply] = runGpu(gpu(), out, [viewCall(out, { doc: flying(tree), store, fps: FPS, from: AT_POSE_5, frames: 1 })]);
    const sought = chunkRow(frameAt(framesOf(reply!, 'the seek to pose 5'), AT_POSE_5, 'the seek to pose 5'), ITEM, 'the seek to pose 5').selected;
    expect(rows[AT_POSE_5], 'the flight\'s frame at pose 5 against the seek straight to it').toEqual(sought);
    expect(sought).toEqual(EXPECTED[4]);
    none(flightFailures(tree.tree, rows), 'the selection along the flight');
  }, TIMEOUT);

  it('#199.57d22ae7 the planted selection that keeps the chunks the previous frame selected fails on the flight back to pose 1, naming the chunk', () => {
    requireMetal();
    const store = folder();
    const tree = threeLevel(store);
    const failures = flightFailures(tree.tree, flown(tree, store, 'chunks_keep_previous_selection')).filter((f) => Number(/^frame (\d+)/.exec(f)![1]) > AT_POSE_5);
    failsNaming(failures, 'chunk ', 'the planted selection on the flight back');
  }, TIMEOUT);
});
