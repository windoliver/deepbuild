import { describe, expect, it } from 'vitest';
import { GAP_COURSE, PLENTY_MB, RUNS, TIMEOUT, WIDE_COURSE, openSession, openStage, playtestOf, runPlaytest, shownResult, waitedTooLong, type Planted, type Stage } from './stage.ts';

const BOUND = 4;

async function twoSessions(plant?: Planted): Promise<Stage> {
  const s = await openStage({ cores: BOUND + 2, freeMb: PLENTY_MB });
  let aDone!: () => void;
  const after = new Promise<void>((done) => { aDone = done; });
  await openSession(s, 'a');
  await openSession(s, 'b', plant ? { plant, after } : {});
  const inputs = [await playtestOf(GAP_COURSE), await playtestOf(WIDE_COURSE)];
  const [a, b] = await Promise.all([
    runPlaytest(s, 'a', inputs[0]!).finally(aDone),
    runPlaytest(s, 'b', inputs[1]!),
  ]);
  for (const r of [a, b]) expect(r.testsRun, shownResult(r)).toBe(RUNS);
  return s;
}

describe('two sessions that each ask for twenty are granted in turn', () => {
  it('neither session waits longer than one run while the other holds a replica', async () => {
    expect(waitedTooLong((await twoSessions()).plays, BOUND)).toEqual([]);
  }, TIMEOUT);

  it('a planted lease that grants one session every replica fails naming the wait', async () => {
    const found = waitedTooLong((await twoSessions('grants-one-session-every-replica')).plays, BOUND);
    expect(found.join(' | ')).toMatch(/session b waited/);
  }, TIMEOUT);
});
