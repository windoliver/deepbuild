import { describe, expect, it } from 'vitest';
import { benchmark, brief, expectNoProblems, inconclusive, logicDebug, logicRelease, oneMinuteLoad, prebuild, readingsOf, type Baked, type Load } from '../212/helpers.ts';
import { ITEM as CROWD, crowdBakes, ranAsAskedProblems, sameBitsAsProblems } from '../3975/fixture.ts';
import type { Verdict } from '../3975/helpers.ts';
import { bakesOf, titlePrefix, trapProblems } from './helpers.ts';
import { STRAYS, programOf } from './programs.ts';

prebuild(logicDebug);
const ID = titlePrefix(3);
const TEST_LIMIT_MS = 60 * 60_000;
const RUN_LIMIT_MS = 10 * 60_000;
const UNCHECKED = 'rewrite_skips_block_bounds';
const MOST_OVER_UNCHECKED = 1.15;
const SHORT_STEPS = 3;
const WARM_UP_STEPS = 60;
const TIMED_STEPS = WARM_UP_STEPS + 300;
const READINGS = 5;
const FORMS: [Verdict, number][] = [['worker_buffers', 4], ['one_instance', 1]];

const crowdOf = (verdict: Verdict, threads: number, steps: number, bin: string, planted?: string): Baked =>
  crowdBakes({ verdict, ...(planted ? { planted } : {}) }, [{ threads }], steps, steps, RUN_LIMIT_MS, bin)[0]!;
const p50 = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length / 2) - 1)]!;
type Reading = Record<Verdict, number>;
function readingOf(bin: string): Reading {
  const ratio = ([verdict, threads]: [Verdict, number]): number => {
    const checked = readingsOf(crowdOf(verdict, threads, TIMED_STEPS, bin), CROWD, 'wall_ns', WARM_UP_STEPS, TIMED_STEPS);
    const unchecked = readingsOf(crowdOf(verdict, threads, TIMED_STEPS, bin, UNCHECKED), CROWD, 'wall_ns', WARM_UP_STEPS, TIMED_STEPS);
    return p50(checked) / p50(unchecked);
  };
  return { worker_buffers: ratio(FORMS[0]!), one_instance: ratio(FORMS[1]!) };
}

describe(`${ID} rewrite-checked valid stores cost at most 15% over unchecked stores on the 8,000-agent fixture`, () => {
  it(`${ID} --planted ${UNCHECKED} runs the rewrite without block bounds checks: block 3's store past out[3] no longer traps at its own first out-of-slice byte, and the fixture's bits are the checked rewrite's`, () => {
    const runs = bakesOf(programOf('edge_store'), [{ verdict: 'one_instance', threads: 1, planted: UNCHECKED }, { verdict: 'worker_buffers', threads: 4, planted: UNCHECKED }]);
    for (const run of runs) expect(trapProblems(run, STRAYS.store).length, `${run.what}: the unchecked rewrite reports what only the checked one does: ${brief(run.traps.map((t) => t.raw))}`).toBeGreaterThan(0);
    const problems: string[] = [];
    for (const [verdict, threads] of FORMS) {
      const [checked, unchecked] = [crowdOf(verdict, threads, SHORT_STEPS, logicDebug()), crowdOf(verdict, threads, SHORT_STEPS, logicDebug(), UNCHECKED)];
      problems.push(...ranAsAskedProblems(checked, verdict, { threads }, SHORT_STEPS), ...ranAsAskedProblems(unchecked, verdict, { threads }, SHORT_STEPS), ...sameBitsAsProblems(checked, unchecked, SHORT_STEPS));
    }
    expectNoProblems(problems, 'the fixture checked and unchecked, which writes only its own slices, scratch and step state');
  }, TEST_LIMIT_MS);

  it(`${ID} the fixture's step wall time at p50 with checked stores is at most 1.15x the unchecked rewrite's, under worker_buffers on 4 threads and one_instance; judged on a reference Mac at rest, a reading under load`, async () => {
    const lane = await benchmark();
    const fingerprint = lane.fingerprint();
    const loadNow = (): Load => ({ start: oneMinuteLoad(), end: oneMinuteLoad() });
    const gate = lane.judgeLimit({ limit: 1, runs: Array.from({ length: READINGS }, () => 0), fingerprint, loads: Array.from({ length: READINGS }, loadNow) });
    const release = logicRelease();
    if (gate.status !== 'PASS') {
      const start = oneMinuteLoad();
      const reading = readingOf(release);
      const load = { start, end: oneMinuteLoad() };
      console.log(JSON.stringify({ criterion: ID, reading, limit: MOST_OVER_UNCHECKED, load, fingerprint }));
      inconclusive(`a reading, not a budget result: ${brief({ reading, load })}; ${gate.reason ?? gate.status}`);
    }
    readingOf(release);
    const runs: Reading[] = [];
    const loads: Load[] = [];
    for (let i = 0; i < READINGS; i++) {
      const start = oneMinuteLoad();
      runs.push(readingOf(release));
      loads.push({ start, end: oneMinuteLoad() });
    }
    const judged = FORMS.map(([verdict]) => ({ verdict, ...lane.judgeLimit({ limit: MOST_OVER_UNCHECKED, runs: runs.map((r) => r[verdict]), fingerprint, loads }), runs: runs.map((r) => r[verdict]) }));
    console.log(JSON.stringify({ criterion: ID, runs, limit: MOST_OVER_UNCHECKED, loads }));
    expect(judged.filter((j) => j.status === 'FAIL').map((j) => `${j.verdict}: ${brief(j.runs)}, ${j.reason ?? ''}`), 'checked stores stay within 1.15x unchecked on the reference Mac').toEqual([]);
    const open = judged.filter((j) => j.status !== 'PASS');
    if (open.length) inconclusive(open.map((j) => `${j.verdict}: ${j.status}, ${brief(j.runs)}, ${j.reason ?? ''}`).join('; '));
  }, TEST_LIMIT_MS);
});
