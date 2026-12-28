import { describe, expect, it } from 'vitest';
import {
  CRITERIA, RECORD, bakeCall, bakedOf, benchmark, blocked, brief, budgetTaskProblems, expectNoProblems, inconclusive, logicAnswers, logicDebug, logicRelease, median, oneMinuteLoad,
  parallelOf, pieceOf, prebuild, readingsOf, storedVerdict, syncedPagesOf, threadsUnder, titlePrefix, type Baked, type JsonObject, type Load, type Verdict,
} from './helpers.ts';
import { STEER, programOf } from '../212/programs.ts';

prebuild(logicDebug);
const ID = titlePrefix(9);
const TEST_LIMIT_MS = 40 * 60_000;
const RUN_LIMIT_MS = 6 * 60_000;
const TASK = { id: 'logic-step-blocks-worker-buffers', file: 'tests/acceptance/212-redraft-3975/ac9-worker-buffers.test.ts', targets: { step_times_one_instance: 0.5, sync_ms: 0.2 } };
const ITEM = 'crowd';
const THREADS = 4;
const SHORT_STEPS = 3;
const TIMED_STEPS = 300;
const WARM_UP_STEPS = 60;
const READINGS = 5;

const crowd: JsonObject = pieceOf({
  [ITEM]: {
    program: programOf('steer'), writes: { pos: { type: 'vec2', count: STEER.agents } }, budget: { fuel: STEER.budgetFuel },
    parallel: parallelOf(STEER.blocks, [['npos_at', STEER.stride], ['nvel_at', STEER.stride]], [['scratch_at', STEER.scratchBytes]], STEER.blockFuel),
  },
}, { class: 'showpiece' });
const stepsOf = (verdict: Verdict, steps: number, bin: string): Baked =>
  bakedOf(logicAnswers([bakeCall(crowd, steps, { threads: threadsUnder(verdict) }, { arrays: [] })], { verdict }, RUN_LIMIT_MS, bin)[0]!, `the fixture's step (${verdict})`);

describe(`${ID} under the worker_buffers verdict, the fixture's step within its budget`, () => {
  it(`${ID} under the worker_buffers verdict a step of the 8,000-agent fixture takes at most half its one-instance wall time on 4 threads, with under 0.2 ms of dirty-page sync and no mapping; judged on the reference Mac`, async () => {
    expectNoProblems(await budgetTaskProblems(TASK, CRITERIA[9]), 'the task the budget window compares with the merge base');
    const [buffers, single] = [stepsOf('worker_buffers', SHORT_STEPS, logicDebug()), stepsOf('one_instance', SHORT_STEPS, logicDebug())];
    const problems: string[] = [];
    if (readingsOf(buffers, ITEM, 'wall_ns', 0, SHORT_STEPS).some((ns) => !(ns > 0)) || readingsOf(single, ITEM, 'wall_ns', 0, SHORT_STEPS).some((ns) => !(ns > 0))) problems.push('a step reads no wall time from the start of step to the end of join');
    readingsOf(buffers, ITEM, 'sync_ns', 0, SHORT_STEPS);
    if (readingsOf(buffers, ITEM, 'map_ns', 0, SHORT_STEPS).some((ns) => ns !== 0)) problems.push('a worker_buffers step, which maps nothing, reads a time for mapping and faults');
    if (readingsOf(single, ITEM, 'map_ns', 0, SHORT_STEPS).some((ns) => ns !== 0)) problems.push('a one-instance step, which maps nothing, reads a time for mapping and faults');
    for (let k = 0; k < SHORT_STEPS; k++) if (syncedPagesOf(buffers.rows.get(k)?.[ITEM])?.length !== THREADS) problems.push(`a worker_buffers step ${k} reads synced_pages ${brief(buffers.rows.get(k)?.[ITEM]?.raw['synced_pages'] ?? null)}, not one count for each of the ${THREADS} workers`);
    expectNoProblems(problems, 'what the budget times, on any machine');

    const stored = await storedVerdict();
    if (stored !== 'worker_buffers') blocked(`${RECORD} stores the verdict ${stored}, so the app runs no worker_buffers step and this budget has no step to hold; it is timed once the benchmark's record stores worker_buffers`);

    const lane = await benchmark();
    const fingerprint = lane.fingerprint();
    const loadNow = (): Load => ({ start: oneMinuteLoad(), end: oneMinuteLoad() });
    const gate = lane.judgeLimit({ limit: 1, runs: Array.from({ length: READINGS }, () => 0), fingerprint, loads: Array.from({ length: READINGS }, loadNow) });
    if (gate.status !== 'PASS') inconclusive(`the fixture's step is timed only on a reference Mac at rest, on a release build that isn't made here: ${gate.reason ?? gate.status}`);
    const release = logicRelease();
    const read = (): { ratio: number; syncMs: number } => {
      const [wb, one] = [stepsOf('worker_buffers', TIMED_STEPS, release), stepsOf('one_instance', TIMED_STEPS, release)];
      return {
        ratio: median(readingsOf(wb, ITEM, 'wall_ns', WARM_UP_STEPS, TIMED_STEPS)) / median(readingsOf(one, ITEM, 'wall_ns', WARM_UP_STEPS, TIMED_STEPS)),
        syncMs: median(readingsOf(wb, ITEM, 'sync_ns', WARM_UP_STEPS, TIMED_STEPS)) / 1e6,
      };
    };
    read();
    const runs: { ratio: number; syncMs: number }[] = [];
    const loads: Load[] = [];
    for (let i = 0; i < READINGS; i++) {
      const start = oneMinuteLoad();
      runs.push(read());
      loads.push({ start, end: oneMinuteLoad() });
    }
    const judged = [
      { name: 'step_times_one_instance', ...lane.judgeLimit({ limit: TASK.targets.step_times_one_instance, runs: runs.map((r) => r.ratio), fingerprint, loads }), runs: runs.map((r) => r.ratio) },
      { name: 'sync_ms', ...lane.judgeLimit({ limit: TASK.targets.sync_ms, runs: runs.map((r) => r.syncMs), fingerprint, loads }), runs: runs.map((r) => r.syncMs) },
    ];
    expect(judged.filter((j) => j.status === 'FAIL').map((j) => `${j.name}: ${brief(j.runs)}, ${j.reason ?? ''}`), 'the worker_buffers step stays within its budgets on the reference Mac').toEqual([]);
    const open = judged.filter((j) => j.status !== 'PASS');
    if (open.length) inconclusive(open.map((j) => `${j.name}: ${j.status}, ${brief(j.runs)}, ${j.reason ?? ''}`).join('; '));
    expect(runs.map((r) => r.syncMs).filter((ms) => ms >= TASK.targets.sync_ms), 'each reading\'s sync is under 0.2 ms, not at it').toEqual([]);
  }, TEST_LIMIT_MS);
});
