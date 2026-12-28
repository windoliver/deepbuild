import { describe, expect, it } from 'vitest';
import { benchmark, expectNoProblems, inconclusive, median, oneMinuteLoad, prebuild, sameRunProblems, stepped, titlePrefix, TEST_LIMIT_MS, type Load, type Run } from './helpers.ts';
import { STEPS, fourWorlds } from './fixtures.ts';

prebuild();
const ID = titlePrefix(3);
const LIMIT = 0.4;
const RUNS = 5;
const WARM_STEPS = 100;

const stepTimeMs = (run: Run): number => median(run.wallNs.slice(WARM_STEPS)) / 1e6;
const pair = (): { one: Run; four: Run; load: Load } => {
  const start = oneMinuteLoad();
  const one = stepped(fourWorlds(), STEPS, { threads: 1 }, false, 'the four worlds on one thread');
  const four = stepped(fourWorlds(), STEPS, { threads: 4 }, false, 'the four worlds on a pool of 4');
  return { one, four, load: { start, end: oneMinuteLoad() } };
};

describe(`${ID} the four worlds' step time on a pool of 4 against one thread`, () => {
  it(`${ID} on a reference Mac the step wall time at 4 threads is at most 0.4 of the time at 1 thread; under load it is a reading`, async () => {
    const first = pair();
    expect([first.one.threadsUsed, first.four.threadsUsed], 'the four worlds step on 1 thread of a pool of 1, and on 4 of a pool of 4').toEqual([1, 4]);
    expectNoProblems(sameRunProblems(first.one, first.four), 'the timed runs step the same states');
    const ratio = (p: { one: Run; four: Run }): number => stepTimeMs(p.four) / stepTimeMs(p.one);
    const reading = `${stepTimeMs(first.four).toFixed(3)} ms at 4 threads against ${stepTimeMs(first.one).toFixed(3)} ms at 1, a ratio of ${ratio(first).toFixed(3)}, at one-minute loads ${first.load.start.toFixed(1)} to ${first.load.end.toFixed(1)}`;
    const lane = await benchmark();
    const fingerprint = lane.fingerprint();
    const gate = lane.judgeLimit({ limit: LIMIT, runs: Array.from({ length: RUNS }, () => 0), fingerprint, loads: Array.from({ length: RUNS }, () => first.load) });
    if (gate.status !== 'PASS') inconclusive(`one reading: ${reading}. The 0.4 limit is judged only on a reference Mac at rest: ${gate.reason ?? gate.status}`);
    const runs: number[] = [];
    const loads: Load[] = [];
    for (let i = 0; i < RUNS; i++) {
      const p = pair();
      runs.push(ratio(p));
      loads.push(p.load);
    }
    const judged = lane.judgeLimit({ limit: LIMIT, runs, fingerprint, loads });
    if (judged.status === 'INCONCLUSIVE' || judged.status === 'BLOCKED') inconclusive(`the ratios ${runs.map((r) => r.toFixed(3)).join(', ')}: ${judged.reason ?? judged.status}`);
    expect(judged.status, `step time at 4 threads over 1 thread, five runs: ${runs.map((r) => r.toFixed(3)).join(', ')}, limit ${LIMIT}: ${judged.reason ?? ''}`).toBe('PASS');
  }, TEST_LIMIT_MS);
});
