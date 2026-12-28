import { describe, expect, it } from 'vitest';
import { HD, INSTANCER, crowdItems, overview, sessionDoc, type JsonObject, type JsonValue } from './fixtures.ts';
import { budgetRecordProblems, drawProblems, median, movingProblems, timedProblems } from './judge.ts';
import { WALKERS } from './programs.ts';
import {
  AC, TIMEOUT, budgetsAgainstMergeBase, framesOf, hashOf, hwModel, inconclusive, judgeLimit, load, none, programOf, putAssets, requireCycles, runGpu,
  useBins, useOut, view3d, writeJson,
} from './helpers.ts';

const ID = AC[2];
const FILE = 'tests/acceptance/307/ac2-budget.test.ts';
const bin = useBins(['deep-gpu']);
const out = useOut();
const LIMIT_MS = 10;
const FPS = 60;
const FROM = 120;
const COUNT = 24;
const SETTLED = 4;
const RUNS = 5;

describe(`${ID} 100,000 cycled walkers with impostor bands in the showpiece class's frame GPU at 1080p`, () => {
  it(`${ID} 100,000 cycled walkers with impostor bands stay within the showpiece class's 10 ms of frame GPU at 1080p: a task of the budgets table carries it beside the merge base, one reading is taken with its load, and a quiet reference Mac judges five runs`, async () => {
    const record = budgetsAgainstMergeBase();
    none([...budgetRecordProblems(record.current, ID, FILE), ...(record.problem ? [record.problem] : [])], 'the budget is a task of benchmarks/budgets.json that runs this file, which the perf lane takes against the merge base\'s');
    const dir = out();
    requireCycles(bin('deep-gpu'), dir);

    const program = programOf(WALKERS);
    const assets = putAssets(dir, program);
    const doc = writeJson(dir, 'walkers', sessionDoc('walkers', HD, crowdItems(WALKERS, program.sha, { camera: overview(), bands: true, lit: true }), { budget: { class: 'showpiece' } }));
    const draw = (counts: boolean, what: string): JsonObject[] => {
      const [reply] = runGpu(bin('deep-gpu'), dir, [view3d({ doc, size: HD, fps: FPS, from: FROM, frames: COUNT, timings: true, counts, assets })], `${ID} ${what}`);
      return framesOf(reply!, what);
    };
    const times = (frames: JsonObject[]): { frame: number; gpu_ms: JsonValue | undefined }[] => frames.map((f) => ({ frame: Number(f['frame']), gpu_ms: f['gpu_ms'] }));
    const reading = (frames: JsonObject[], what: string): number => {
      none(timedProblems(times(frames), COUNT), `${what}: every frame carries its frame GPU time`);
      return median(frames.slice(SETTLED).map((f) => f['gpu_ms'] as number));
    };

    const start = load();
    const warm = draw(true, 'the 100,000 walkers, the first run');
    none([
      ...drawProblems(warm[0]?.['draws'], INSTANCER, 1, Infinity),
      ...movingProblems('the 100,000 walkers', warm.slice(0, 3).map(hashOf)),
      ...timedProblems(times(warm), COUNT),
    ], 'the 100,000 walkers are drawn, cycle from frame to frame and are timed');
    const first = reading(warm, 'the first run');
    const loads = `a load of ${start.toFixed(1)} to ${load().toFixed(1)}`;
    console.log(`${ID}: one reading: 100,000 cycled walkers at 1080p took ${first.toFixed(3)} ms of frame GPU (the median of frames ${FROM + SETTLED} to ${FROM + COUNT - 1}) against ${LIMIT_MS} ms, at ${loads} on ${hwModel()}`);

    const now = load();
    const able = await judgeLimit(LIMIT_MS, Array.from({ length: RUNS }, () => 0), Array.from({ length: RUNS }, () => ({ start: now, end: now })));
    if (able['status'] !== 'PASS') inconclusive(`one reading of ${first.toFixed(3)} ms of frame GPU against ${LIMIT_MS} ms, at ${loads} on ${hwModel()}, is a reading and no budget result: ${String(able['reason'])}`);
    const runs: number[] = [];
    const during: { start: number; end: number }[] = [];
    for (let k = 1; k <= RUNS; k++) {
      const began = load();
      runs.push(reading(draw(false, `the 100,000 walkers, run ${k}`), `run ${k}`));
      during.push({ start: began, end: load() });
    }
    const verdict = await judgeLimit(LIMIT_MS, runs, during);
    console.log(`${ID}: five runs' medians ${runs.map((x) => x.toFixed(3)).join(', ')} ms against ${LIMIT_MS} ms: ${String(verdict['status'])}`);
    expect(verdict['status'], `FAIL: the frame GPU against ${LIMIT_MS} ms: ${JSON.stringify(verdict)}`).not.toBe('FAIL');
    if (verdict['status'] !== 'PASS') inconclusive(`the frame GPU against ${LIMIT_MS} ms: ${JSON.stringify(verdict)}`);
  }, 2 * TIMEOUT);
});
