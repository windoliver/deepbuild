import { describe, expect, it } from 'vitest';
import { GAP_COURSE, REPLICA_MB, RUNS, TIMEOUT, leaseEvents, mostHeld, openSession, openStage, playtestOf, runPlaytest, shownResult } from './stage.ts';

describe('with memory free for only three replicas the lease grants three', () => {
  it('memory for three replicas grants three, and the result names the count and that memory bounds it', async () => {
    const s = await openStage({ cores: 22, freeMb: 3 * REPLICA_MB });
    await openSession(s, 'a');
    const result = await runPlaytest(s, 'a', await playtestOf(GAP_COURSE));
    expect(result.testsRun, shownResult(result)).toBe(RUNS);
    expect((result as Record<string, unknown>)['at_once'], shownResult(result)).toBe(3);
    const { runs: _runs, evidence: _evidence, ...rest } = result as Record<string, unknown>;
    expect(JSON.stringify(rest), 'the result says why: the memory free').toMatch(/memory/i);
    expect(mostHeld(await leaseEvents(s), 'replica')).toBe(3);
  }, TIMEOUT);
});
