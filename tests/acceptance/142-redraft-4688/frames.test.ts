import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, type TestContext } from 'vitest';
import {
  REPO, TEST_TIMEOUT, blocked, example, gate, isObj, judge, playReading, timedRuns, useFolders, usePinnedLoad, useRelease,
  type Json, type Obj, type Recipe, type Stage,
} from './helpers.ts';

usePinnedLoad();
const gpu = useRelease('deep-gpu');
const folder = useFolders();
const LOOK = join(REPO, 'crates', 'deep-canvas-marks', 'looks', 'clean.json');

function look(): Obj {
  let parsed: Json;
  try {
    parsed = JSON.parse(readFileSync(LOOK, 'utf8')) as Json;
  } catch (e) {
    blocked(`the clean look can't be read at ${LOOK}: ${(e as Error).message}`);
  }
  if (!isObj(parsed)) blocked(`the clean look at ${LOOK} is not an object`);
  return parsed;
}

async function played(ctx: TestContext, recipe: Recipe, stage: Stage): Promise<void> {
  const ex = example(recipe);
  const label = `explain.${recipe}'s example (${ex.seconds} s, ${ex.size.join(' × ')}) on the ${stage} stage, each run one frame_budget call's largest p95 of its five runs`;
  if (!(await gate(ctx, label))) return;
  const bin = gpu();
  const theLook = look();
  const timed = await timedRuns(label, () => playReading(bin, ex, stage, theLook, folder()),
    (p) => `GPU p95 ${p.gpu.toFixed(3)} ms of ${p.gpuLimit}, CPU p95 ${p.cpu.toFixed(3)} ms of ${p.cpuLimit}, the check's own verdict ${p.check}`);
  const first = timed.readings[0]!;
  const same = timed.readings.every((p) => p.gpuLimit === first.gpuLimit && p.cpuLimit === first.cpuLimit);
  if (!same) blocked(`${label}: the frame limits moved between runs: ${timed.readings.map((p) => `${p.gpuLimit}/${p.cpuLimit}`).join(', ')}`);
  await judge(ctx, label, [
    { what: 'GPU frame p95 ms', limit: first.gpuLimit, runs: timed.readings.map((p) => p.gpu) },
    { what: 'CPU frame p95 ms', limit: first.cpuLimit, runs: timed.readings.map((p) => p.cpu) },
  ], timed);
}

describe('#142.3a4bcf6d each explain@1 example plays within the canvas frame budget', () => {
  it('#142.3a4bcf6d explain.dark_math\'s example on the 2d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'dark_math', '2d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.dark_math\'s example on the 3d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'dark_math', '3d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.keynote_ui\'s example on the 2d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'keynote_ui', '2d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.keynote_ui\'s example on the 3d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'keynote_ui', '3d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.chart_story\'s example on the 2d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'chart_story', '2d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.chart_story\'s example on the 3d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'chart_story', '3d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.infographic\'s example on the 2d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'infographic', '2d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.infographic\'s example on the 3d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'infographic', '3d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.evidence_board\'s example on the 2d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'evidence_board', '2d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.evidence_board\'s example on the 3d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'evidence_board', '3d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.whiteboard\'s example on the 2d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'whiteboard', '2d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.whiteboard\'s example on the 3d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'whiteboard', '3d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.storytime\'s example on the 2d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'storytime', '2d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.storytime\'s example on the 3d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'storytime', '3d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.kinetic_type\'s example on the 2d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'kinetic_type', '2d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.kinetic_type\'s example on the 3d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'kinetic_type', '3d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.presenter\'s example on the 2d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'presenter', '2d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.presenter\'s example on the 3d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'presenter', '3d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
  it('#142.3a4bcf6d explain.linear_map\'s example on the 2d stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run\'s idle cores beside a planted load above the cores', (ctx) => played(ctx, 'linear_map', '2d'), TEST_TIMEOUT); // deadline: a release build of deep-gpu queued behind the build slot, then six frame-budget calls of the example
});
