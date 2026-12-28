import { describe, expect, it } from 'vitest';
import { MACHINE, TIMEOUT, longestWait, openStage, otherPlatformerInput, platformerInput, playtest, shown } from './helpers.ts';

async function waitsOfTwoSessions(plant?: string): Promise<string[]> {
  const s = await openStage(MACHINE.four, plant);
  const [a, b] = [await platformerInput(), await otherPlatformerInput()];
  const [ra, rb] = await Promise.all([playtest(s, a), playtest(s, b)]);
  expect(ra.testsRun, shown(ra)).toBe(20);
  expect(rb.testsRun, shown(rb)).toBe(20);
  expect(s.most, 'the two sessions together never pass the bound').toBeLessThanOrEqual(s.bound);
  const [pa, pb] = [String(a['piece']), String(b['piece'])];
  return [longestWait(s.log, pa, pb), longestWait(s.log, pb, pa)].filter((w) => w.ends > 2 * s.bound).map((w) => w.message);
}

describe('two sessions that each ask for twenty share the bound', () => {
  it('each is granted in turn and neither waits longer than one run while the other holds a replica', async () => {
    expect(await waitsOfTwoSessions()).toEqual([]);
  }, TIMEOUT);

  it('a planted lease that grants one session every replica fails, naming the wait', async () => {
    const waits = await waitsOfTwoSessions('lease-grants-one-session-every-replica');
    expect(waits.join('\n')).toMatch(/waited with no replica while \d+ plays of .+ ended/);
  }, TIMEOUT);
});
