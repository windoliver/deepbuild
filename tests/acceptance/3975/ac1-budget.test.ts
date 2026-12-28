import { describe, expect, it } from 'vitest';
import { benchmark, brief, expectNoProblems, inconclusive, logicDebug, logicRelease, oneMinuteLoad, prebuild, readingsOf, type Baked, type Load } from '../212/helpers.ts';
import { ITEM, crowdBakes } from './fixture.ts';
import { MOST_TIMES_ONE_INSTANCE, SYNC_UNDER_MS, syncedPagesOf, titlePrefix, type Verdict } from './helpers.ts';

prebuild(logicDebug);
const ID = titlePrefix(1);
const TEST_LIMIT_MS = 50 * 60_000;
const RUN_LIMIT_MS = 8 * 60_000;
const THREADS: Record<Verdict, number> = { one_instance: 1, worker_buffers: 4 };
const SHORT_STEPS = 3;
const WARM_UP_STEPS = 60;
const TIMED_STEPS = WARM_UP_STEPS + 300;
const READINGS = 5;

const stepsOf = (verdict: Verdict, steps: number, bin: string): Baked =>
  crowdBakes({ verdict }, [{ threads: THREADS[verdict] }], steps, steps, RUN_LIMIT_MS, bin)[0]!;
const p = (values: readonly number[], q: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)]!;
};
interface Reading { ratio_p50: number; ratio_p95: number; sync_p95_ms: number }
function readingOf(bin: string): Reading {
  const [buffers, one] = [stepsOf('worker_buffers', TIMED_STEPS, bin), stepsOf('one_instance', TIMED_STEPS, bin)];
  const [wall, single] = [readingsOf(buffers, ITEM, 'wall_ns', WARM_UP_STEPS, TIMED_STEPS), readingsOf(one, ITEM, 'wall_ns', WARM_UP_STEPS, TIMED_STEPS)];
  return { ratio_p50: p(wall, 0.5) / p(single, 0.5), ratio_p95: p(wall, 0.95) / p(single, 0.95), sync_p95_ms: p(readingsOf(buffers, ITEM, 'sync_ns', WARM_UP_STEPS, TIMED_STEPS), 0.95) / 1e6 };
}
function readingsProblems(buffers: Baked, one: Baked): string[] {
  const out: string[] = [];
  if (readingsOf(buffers, ITEM, 'wall_ns', 0, SHORT_STEPS).some((ns) => !(ns > 0)) || readingsOf(one, ITEM, 'wall_ns', 0, SHORT_STEPS).some((ns) => !(ns > 0))) out.push('a step reads no wall time from the start of step to the end of join');
  readingsOf(buffers, ITEM, 'sync_ns', 0, SHORT_STEPS);
  if (readingsOf(buffers, ITEM, 'map_ns', 0, SHORT_STEPS).some((ns) => ns !== 0)) out.push('a worker_buffers step, which maps nothing, reads a map_ns above 0');
  if (readingsOf(one, ITEM, 'map_ns', 0, SHORT_STEPS).some((ns) => ns !== 0)) out.push('a one_instance step, which maps nothing, reads a map_ns above 0');
  for (let k = 0; k < SHORT_STEPS; k++) {
    const pages = syncedPagesOf(buffers.rows.get(k)?.[ITEM]);
    if (pages?.length !== THREADS.worker_buffers) out.push(`${buffers.what}, step ${k}: synced_pages is ${brief(buffers.rows.get(k)?.[ITEM]?.raw['synced_pages'] ?? null)}, not one count for each of the 4 workers`);
  }
  return out;
}

describe(`${ID} on the 8,000-agent fixture with 8 blocks, worker_buffers on 4 threads within half one_instance's wall time, syncing under 0.2 ms a step`, () => {
  it(`${ID} worker_buffers on 4 threads takes at most 0.5x one_instance's step wall time at p50 and p95, with dirty-page sync under 0.2 ms a step at p95; judged on a reference Mac at rest, a reading under load`, async () => {
    expectNoProblems(readingsProblems(stepsOf('worker_buffers', SHORT_STEPS, logicDebug()), stepsOf('one_instance', SHORT_STEPS, logicDebug())), 'what the budget times, on any machine');

    const lane = await benchmark();
    const fingerprint = lane.fingerprint();
    const loadNow = (): Load => ({ start: oneMinuteLoad(), end: oneMinuteLoad() });
    const gate = lane.judgeLimit({ limit: 1, runs: Array.from({ length: READINGS }, () => 0), fingerprint, loads: Array.from({ length: READINGS }, loadNow) });
    const release = logicRelease();
    if (gate.status !== 'PASS') {
      const start = oneMinuteLoad();
      const reading = readingOf(release);
      const load = { start, end: oneMinuteLoad() };
      console.log(JSON.stringify({ criterion: ID, reading, load, fingerprint }));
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
    const limits: [keyof Reading, number][] = [['ratio_p50', MOST_TIMES_ONE_INSTANCE], ['ratio_p95', MOST_TIMES_ONE_INSTANCE], ['sync_p95_ms', SYNC_UNDER_MS]];
    const judged = limits.map(([name, limit]) => ({ name, ...lane.judgeLimit({ limit, runs: runs.map((r) => r[name]), fingerprint, loads }), runs: runs.map((r) => r[name]) }));
    const syncAtLimit = runs.filter((r) => r.sync_p95_ms >= SYNC_UNDER_MS).map((r) => r.sync_p95_ms);
    expect(judged.filter((j) => j.status === 'FAIL').map((j) => `${j.name}: ${brief(j.runs)}, ${j.reason ?? ''}`), 'worker_buffers stays within its budgets on the reference Mac').toEqual([]);
    const open = judged.filter((j) => j.status !== 'PASS');
    if (open.length) inconclusive(open.map((j) => `${j.name}: ${j.status}, ${brief(j.runs)}, ${j.reason ?? ''}`).join('; '));
    expect(syncAtLimit, 'each reading\'s sync is under 0.2 ms at p95, not at it').toEqual([]);
  }, TEST_LIMIT_MS);
});
