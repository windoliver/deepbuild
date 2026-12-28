import { afterAll, describe, expect, it } from 'vitest';
import { AC2, BURST, COMMIT_EACH_PLANT, MAX_BURST_COMMITS, MIN_EVENTS_PER_SECOND, burstOfHookEvents, cleanup, commitsHolding, machineLoad, notReferenceMac } from './helpers.ts';

afterAll(cleanup);

describe(`AC2 ${AC2} a burst of ${BURST} hook events commits in batched WAL transactions`, () => {
  it(`AC2 ${AC2} ${BURST} PreToolUse events commit in at most ${MAX_BURST_COMMITS} SQLite transactions, every one of them committed`, async () => {
    const burst = await burstOfHookEvents();
    const wanted = new Set(burst.ids);
    const commits = commitsHolding(burst.points, wanted);
    const committed = new Set(commits.flatMap((p) => p.ids ?? []));
    const missing = burst.ids.filter((id) => !committed.has(id));
    console.log(`AC2 reading: ${BURST} events in ${commits.length} commits (${commits.filter((p) => p.mode === 'full').length} full), ${burst.eventsPerSecond.toFixed(0)} events/s, ${machineLoad()}`);
    expect(missing, `AC2 ${AC2}: ${missing.length} of the burst's events reached no commit point; first ${missing[0]}`).toEqual([]);
    expect(commits.length, `AC2 ${AC2}: the burst's ${BURST} events took ${commits.length} commits, over ${MAX_BURST_COMMITS}`).toBeLessThanOrEqual(MAX_BURST_COMMITS);
  }, 300_000);

  it(`AC2 ${AC2} the planted hub ${COMMIT_EACH_PLANT} (commitEach: true) fails the transaction count`, async () => {
    const burst = await burstOfHookEvents({ plant: COMMIT_EACH_PLANT });
    const commits = commitsHolding(burst.points, new Set(burst.ids));
    console.log(`AC2 planted reading: ${BURST} events in ${commits.length} commits under ${COMMIT_EACH_PLANT}`);
    expect(commits.length, `AC2 ${AC2}: the planted hub ${COMMIT_EACH_PLANT} committed the burst in ${commits.length} transactions, so the count check would pass it`).toBeGreaterThan(MAX_BURST_COMMITS);
  }, 300_000);

  it(`AC2 ${AC2} verdicts appended during the burst each flush at once in a FULL commit of their own`, async () => {
    const burst = await burstOfHookEvents({ verdicts: 5 });
    expect(burst.verdictIds.length, `AC2 ${AC2}: test.load appended ${burst.verdictIds.length} verdict.made events, not 5`).toBe(5);
    for (const id of burst.verdictIds) {
      const atReply = burst.pointsAtLoadReply.filter((p) => p.kind === 'commit' && (p.ids ?? []).includes(id));
      expect(atReply.map((p) => p.mode), `AC2 ${AC2}: verdict ${id} was not in one FULL commit by the time test.load replied`).toEqual(['full']);
      const others = (atReply[0]!.ids ?? []).filter((other) => burst.verdictIds.includes(other) && other !== id);
      expect(others, `AC2 ${AC2}: verdict ${id} shares its FULL commit with other verdicts`).toEqual([]);
    }
  }, 300_000);

  it(`AC2 ${AC2} the burst's intake exceeds ${MIN_EVENTS_PER_SECOND} events/s on the TS hub on a reference Mac`, async (ctx) => {
    const burst = await burstOfHookEvents();
    const shown = `${BURST} events in ${burst.sendMs.toFixed(0)} ms, ${burst.eventsPerSecond.toFixed(0)} events/s against ${MIN_EVENTS_PER_SECOND}, ${machineLoad()}`;
    console.log(`AC2 reading: ${shown}`);
    const off = notReferenceMac();
    if (off) ctx.skip(`INCONCLUSIVE ${off}: ${shown}`);
    expect(burst.eventsPerSecond, `AC2 ${AC2}: ${shown}`).toBeGreaterThan(MIN_EVENTS_PER_SECOND);
  }, 300_000);
});
