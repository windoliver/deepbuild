import { describe, expect, it } from 'vitest';
import { GAP_COURSE, PLANT, ROOMY_MB, TIMEOUT, WIDE_COURSE, courseInput, keep, lockedSide, logicBin, longWaits, openStage, playsHere, playtest, prebuild, show } from './stage.ts';
import { driveBin } from '../184/helpers.ts';

prebuild(() => { logicBin(); driveBin('debug'); });

async function twoSessions(plant?: string): Promise<string[]> {
  const a = keep({ course: GAP_COURSE });
  const b = keep({ course: WIDE_COURSE });
  const inputs = [courseInput(a, await lockedSide(GAP_COURSE)), courseInput(b, await lockedSide(WIDE_COURSE))];
  const s = await openStage({ cores: 6, freeMb: ROOMY_MB, ...(plant ? { plant } : {}) });
  await playsHere(s, a);
  const asked = s.seq();
  const results = await Promise.all(inputs.map((input) => playtest(s, input)));
  for (const r of results) expect(r.testsRun, `each session's twenty runs played: ${show(r, 800)}`).toBe(20);
  expect(s.most(), 'the two sessions share the lease bound of four').toBeLessThanOrEqual(4);
  return [...longWaits(s.plays, a, b, asked), ...longWaits(s.plays, b, a, asked)];
}

describe('#5877 criterion 4: two sessions share the bound in turn', () => {
  it('two sessions that each ask for twenty are granted in turn, and neither waits a whole run while the other holds a replica', async () => {
    expect(await twoSessions()).toEqual([]);
  }, TIMEOUT);

  it('a planted lease that grants one session every replica fails, naming the wait', async () => {
    const waits = await twoSessions(PLANT.oneSessionTakesEveryReplica);
    expect(waits.some((w) => / waited from event \d+ to \d+ /.test(w)), waits.join('\n') || 'no wait found').toBe(true);
  }, TIMEOUT);
});
