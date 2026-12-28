import { describe, expect, it } from 'vitest';
import {
  CRITERIA, bakeCall, bakedOf, benchmark, blocked, brief, budgetTaskProblems, expectNoProblems, inconclusive, logicAnswers, logicDebug, logicRelease, median, oneMinuteLoad,
  parallelOf, pieceOf, prebuild, readingsOf, storedVerdict, titlePrefix, type Baked, type JsonObject, type Load, type Verdict,
} from './helpers.ts';
import { STEER, programOf } from './programs.ts';

prebuild(logicDebug);
const ID = titlePrefix(9);
const TEST_LIMIT_MS = 40 * 60_000;
const RUN_LIMIT_MS = 6 * 60_000;
const TASK = { id: 'logic-step-blocks-copy-on-write', file: 'tests/acceptance/212/ac9-copy-on-write.test.ts', targets: { step_times_one_instance: 0.5, mapping_and_faults_ms: 0.3 } };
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
  bakedOf(logicAnswers([bakeCall(crowd, steps, { threads: verdict === 'copy_on_write' ? THREADS : 1 }, { arrays: [] })], { verdict }, RUN_LIMIT_MS, bin)[0]!, `the fixture's step (${verdict})`);

describe(`${ID} under the copy-on-write verdict, the fixture's step within its budget`, () => {
  it(`${ID} under the copy-on-write verdict a step of the 8,000-agent fixture takes at most half its one-instance wall time on 4 threads, with under 0.3 ms of mapping and faults; judged on the reference Mac`, async () => {
    expectNoProblems(await budgetTaskProblems(TASK, CRITERIA[9]), 'the task the budget window compares with the merge base');
    const [mapped, single] = [stepsOf('copy_on_write', SHORT_STEPS, logicDebug()), stepsOf('one_instance', SHORT_STEPS, logicDebug())];
    const problems: string[] = [];
    if (readingsOf(mapped, ITEM, 'wall_ns', 0, SHORT_STEPS).some((ns) => !(ns > 0)) || readingsOf(single, ITEM, 'wall_ns', 0, SHORT_STEPS).some((ns) => !(ns > 0))) problems.push('a step reads no wall time from the start of step to the end of join');
    if (readingsOf(mapped, ITEM, 'map_ns', 0, SHORT_STEPS).some((ns) => !(ns > 0))) problems.push('a copy-on-write step reads no time for mapping the step\'s state and taking its page faults');
    if (readingsOf(single, ITEM, 'map_ns', 0, SHORT_STEPS).some((ns) => ns !== 0)) problems.push('a one-instance step, which maps nothing, reads a time for mapping and faults');
    expectNoProblems(problems, 'what the budget times, on any machine');

    const stored = await storedVerdict();
    if (stored !== 'copy_on_write') blocked(`spikes/245/record.json stores the verdict ${stored}, so the app runs no copy-on-write step and this budget has no step to hold; it is timed once a spike's record stores copy_on_write`);

    const lane = await benchmark();
    const fingerprint = lane.fingerprint();
    const loadNow = (): Load => ({ start: oneMinuteLoad(), end: oneMinuteLoad() });
    const gate = lane.judgeLimit({ limit: 1, runs: Array.from({ length: READINGS }, () => 0), fingerprint, loads: Array.from({ length: READINGS }, loadNow) });
    if (gate.status !== 'PASS') inconclusive(`the fixture's step is timed only on a reference Mac at rest, on a release build that isn't made here: ${gate.reason ?? gate.status}`);
    const release = logicRelease();
    const read = (): { ratio: number; mapMs: number } => {
      const [cow, one] = [stepsOf('copy_on_write', TIMED_STEPS, release), stepsOf('one_instance', TIMED_STEPS, release)];
      return {
        ratio: median(readingsOf(cow, ITEM, 'wall_ns', WARM_UP_STEPS, TIMED_STEPS)) / median(readingsOf(one, ITEM, 'wall_ns', WARM_UP_STEPS, TIMED_STEPS)),
        mapMs: median(readingsOf(cow, ITEM, 'map_ns', WARM_UP_STEPS, TIMED_STEPS)) / 1e6,
      };
    };
    read();
    const runs: { ratio: number; mapMs: number }[] = [];
    const loads: Load[] = [];
    for (let i = 0; i < READINGS; i++) {
      const start = oneMinuteLoad();
      runs.push(read());
      loads.push({ start, end: oneMinuteLoad() });
    }
    const judged = [
      { name: 'step_times_one_instance', ...lane.judgeLimit({ limit: TASK.targets.step_times_one_instance, runs: runs.map((r) => r.ratio), fingerprint, loads }), runs: runs.map((r) => r.ratio) },
      { name: 'mapping_and_faults_ms', ...lane.judgeLimit({ limit: TASK.targets.mapping_and_faults_ms, runs: runs.map((r) => r.mapMs), fingerprint, loads }), runs: runs.map((r) => r.mapMs) },
    ];
    expect(judged.filter((j) => j.status === 'FAIL').map((j) => `${j.name}: ${brief(j.runs)}, ${j.reason ?? ''}`), 'the copy-on-write step stays within its budgets on the reference Mac').toEqual([]);
    const open = judged.filter((j) => j.status !== 'PASS');
    if (open.length) inconclusive(open.map((j) => `${j.name}: ${j.status}, ${brief(j.runs)}, ${j.reason ?? ''}`).join('; '));
  }, TEST_LIMIT_MS);
});
