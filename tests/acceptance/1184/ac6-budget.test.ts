import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BLOCKS, FRAME, LENS_DEFAULTS, REPO, TYPE, arr, blockAtTexel, bookDocument, deskLookForTheGpuLayer, differing, finalOf, fixtureHolds, frameOfTexel, framesOf, freshFolder,
  inconclusive, insideDisc, judgeLimit, load, median, obj, requireGpu, releaseGpuLayer, runGpu, texelOfFrame, useBins, useFolder, validateBudgets, whyNoTimingCountsHere,
  writeJson, xy,
  type JsonObject, type Pt,
} from './helpers.ts';

const ID = 'AC6 #1184.87533a37';
const CRITERION = '#1184.87533a37';
const TASK = { id: 'canvas-reading-lens', command: ['node', 'benchmarks/canvas.mjs', 'reading-lens'], targets: { lens_gpu_ms: 0.3, lens_cpu_ms: 0.2 } };
const LANE_MARGIN = 0.5;
const bin = useBins(['deep-gpu']);
const folder = useFolder();
const FPS = 30;
const WARM = 30;
const TIMED = 300;
const SPAN = 12;
const OVER = BLOCKS[1]!;
const POINTER = frameOfTexel(OVER.centre);
const OFF_THE_PAGE: Pt = [300, 300];
type Side = 'no pointer' | 'the pointer over the lesson' | 'the pointer off the page';
const SIDES: Record<Side, Pt | null> = { 'no pointer': null, 'the pointer over the lesson': POINTER, 'the pointer off the page': OFF_THE_PAGE };

function showpieceBook(dir: string): string {
  const lens = { zoom: LENS_DEFAULTS.zoom, radius: LENS_DEFAULTS.radius, card_size: TYPE.size };
  return writeJson(dir, 'book-budget', bookDocument({ id: 'book-budget', reading: 'lens', lens, pencilRolls: true, span: SPAN, fps: FPS }));
}
function draws(doc: string, side: Side, more: JsonObject): JsonObject {
  const pointer = SIDES[side];
  return {
    call: 'view3d', doc, look: deskLookForTheGpuLayer(), size: [...FRAME], fps: FPS, targets: ['final'],
    ...(pointer ? { viewer: [{ frame: 0, pointer: [pointer[0], pointer[1]] }] } : {}), ...more,
  };
}
interface Reading { gpu: number; cpu: number; load: { start: number; end: number } }
function whatTheLensAdds(gpuLayer: string): Reading {
  const dir = freshFolder(folder(), 'timed');
  const doc = showpieceBook(dir);
  const sides: Side[] = ['no pointer', 'the pointer over the lesson'];
  const start = load();
  const replies = runGpu(gpuLayer, dir, sides.map((side) => draws(doc, side, { frames: WARM + TIMED, capture: [], timings: true })));
  const end = load();
  const [plain, lensed] = sides.map((side, k) => {
    const timed = framesOf(replies[k]!, `the book, ${side}`).slice(WARM);
    expect(timed.length, `the book, ${side}: ${TIMED} timed frames after ${WARM} warm ones`).toBe(TIMED);
    const of = (field: 'gpu_ms' | 'cpu_ms'): number[] => timed.map((f) => {
      const ms = f.raw[field];
      expect(typeof ms === 'number' && ms > 0, `the book, ${side}: frame ${f.frame} reports ${field} above 0, so it was drawn (got ${JSON.stringify(ms)})`).toBe(true);
      return ms as number;
    });
    return { gpu: median(of('gpu_ms')), cpu: median(of('cpu_ms')) };
  });
  return { gpu: Math.max(0, lensed!.gpu - plain!.gpu), cpu: Math.max(0, lensed!.cpu - plain!.cpu), load: { start, end } };
}

describe(`${ID} what the lens and its card add to a showpiece frame`, () => {
  it(`${ID} budgets.json holds the task canvas-reading-lens with the issue's 0.3 ms GPU and 0.2 ms CPU, naming this criterion, and passes the lane's validator against the merge base`, async () => {
    const current = JSON.parse(readFileSync(join(REPO, 'benchmarks', 'budgets.json'), 'utf8')) as JsonObject;
    const task = arr(current['tasks'], 'budgets.json: tasks').map((t, k) => obj(t, `budgets.json: tasks[${k}]`)).find((t) => t['id'] === TASK.id);
    expect(task, `benchmarks/budgets.json has the task ${TASK.id}`).toBeDefined();
    expect(task!['command'], `${TASK.id} runs its mode of the canvas bench`).toEqual(TASK.command);
    expect(task!['targets'], `${TASK.id} holds the issue's numbers`).toEqual(TASK.targets);
    expect(task!['margin'], `${TASK.id} compares with the merge base at the lane's margin`).toBe(LANE_MARGIN);
    expect(task!['criteria'], `${TASK.id} names this criterion, so the budget window measures it`).toContain(CRITERION);
    expect(String(task!['initialReason']), `${TASK.id} says why, naming #1184`).toMatch(/#1184\b/);
    const mergeBase = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
    expect(mergeBase.status, `git merge-base HEAD origin/main: ${mergeBase.stderr}`).toBe(0);
    const base = spawnSync('git', ['show', `${mergeBase.stdout.trim()}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    expect(base.status, `the merge base's benchmarks/budgets.json: ${base.stderr}`).toBe(0);
    await expect(validateBudgets(current, JSON.parse(base.stdout) as JsonObject), 'the lane\'s validator accepts budgets.json against the merge base\'s').resolves.toBeUndefined();
  });

  it(`${ID} on the reference Mac the lens and its card add under 0.3 ms GPU and 0.2 ms CPU a frame to the showpiece class, and a frame with no block open draws neither`, async () => {
    requireGpu();
    fixtureHolds();
    expect(blockAtTexel(texelOfFrame(OFF_THE_PAGE)), `the fixture: ${xy(OFF_THE_PAGE)} px lies over no block of the page`).toBeNull();
    const dir = freshFolder(folder(), 'shown');
    const doc = showpieceBook(dir);
    const sides = Object.keys(SIDES) as Side[];
    const replies = runGpu(bin('deep-gpu'), dir, sides.map((side) => draws(doc, side, { frames: 2, capture: [1] })));
    const [plain, lensed, away] = sides.map((side, k) => {
      const frame = framesOf(replies[k]!, `the book, ${side}`).find((f) => f.frame === 1);
      expect(frame, `the book, ${side}: frame 1 is drawn`).toBeDefined();
      return { hash: frame!.raw['pixel_hash'], picture: finalOf(dir, frame!, `the book, ${side}, frame 1`) };
    });
    expect(typeof plain!.hash, 'the book with no pointer reports its frame\'s pixel_hash').toBe('string');
    const overTheLens = differing(plain!.picture, lensed!.picture, insideDisc(POINTER, LENS_DEFAULTS.radius - 8), 8).count;
    expect(overTheLens, `the side that is timed draws a lens: inside its disc at ${xy(POINTER)} px, pixels that differ from the frame with no pointer`).toBeGreaterThanOrEqual(40);
    expect(lensed!.hash, 'the side that is timed draws a lens and a card: its frame is another than the frame with no pointer').not.toBe(plain!.hash);
    expect(away!.hash, 'a frame with no block open, the pointer off the page, draws no lens and no card: it is the frame with no pointer').toBe(plain!.hash);

    const reading = whatTheLensAdds(bin('deep-gpu'));
    const said = `the lens and its card add ${reading.gpu.toFixed(3)} ms GPU and ${reading.cpu.toFixed(3)} ms CPU a frame (limits ${TASK.targets.lens_gpu_ms} and ${TASK.targets.lens_cpu_ms})`;
    const problem = await whyNoTimingCountsHere();
    if (problem) inconclusive(`one reading, debug build, load ${reading.load.start.toFixed(1)} to ${reading.load.end.toFixed(1)}: ${said}; a timing is judged only on a reference Mac at rest: ${problem}`);
    const release = releaseGpuLayer();
    whatTheLensAdds(release);
    const runs = Array.from({ length: 5 }, () => whatTheLensAdds(release));
    const loads = runs.map((r) => r.load);
    const verdicts = {
      gpu: await judgeLimit(TASK.targets.lens_gpu_ms, runs.map((r) => r.gpu), loads),
      cpu: await judgeLimit(TASK.targets.lens_cpu_ms, runs.map((r) => r.cpu), loads),
    };
    console.log(`${CRITERION} five release runs: ${JSON.stringify(verdicts)}`);
    for (const [name, verdict] of Object.entries(verdicts)) expect(verdict['status'], `the ${name} time the lens and its card add: ${JSON.stringify(verdict)}`).not.toBe('FAIL');
    const open = Object.entries(verdicts).filter(([, verdict]) => verdict['status'] !== 'PASS');
    if (open.length) inconclusive(`five release runs at loads ${JSON.stringify(loads)}: ${JSON.stringify(Object.fromEntries(open))}`);
  });
});
