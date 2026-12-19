import { describe, expect, it } from 'vitest';
import { PLANTED_LEASE, machine, mark, platformerInput, playtest, runEntered, shown, side, waitsOvertaken, type Reading } from './stage.ts';

async function twoSessionsAskTwenty(reading: Reading): Promise<string[]> {
  const m = await machine(reading);
  const a = await side(m, `a-${reading.plant ?? 'clean'}`);
  const b = await side(m, `b-${reading.plant ?? 'clean'}`);
  const input = await platformerInput();
  const first = playtest(a, input);
  await runEntered(a.session);
  const asked = mark();
  const [ra, rb] = await Promise.all([first, playtest(b, input)]);
  expect([ra.testsRun, rb.testsRun], `${shown(ra)} || ${shown(rb)}`).toEqual([20, 20]);
  return waitsOvertaken(b.session, a.session, asked);
}

describe('two sessions share the replicas lease, each granted in turn', () => {
  it('two sessions that each ask for twenty are granted in turn, and neither waits behind the other for longer than one run', async () => {
    expect(await twoSessionsAskTwenty({ cores: 6, freeMb: 64_000 })).toEqual([]);
  }, 5_400_000);

  it('a planted lease that grants one session every replica fails, naming the wait', async () => {
    const waits = await twoSessionsAskTwenty({ cores: 6, freeMb: 64_000, plant: PLANTED_LEASE });
    expect(waits.length).toBeGreaterThan(0);
    expect(waits[0]).toMatch(/^session b-\S+ waited from its ask while session a-\S+ was granted and played its run at seed \d+$/);
  }, 5_400_000);
});
