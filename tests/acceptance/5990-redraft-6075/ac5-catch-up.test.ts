import { describe, expect, it } from 'vitest';
import { TIMEOUT } from '../184/helpers.ts';
import { IGNORES_CATCH_UP, leadFailures, mostLead, raceThePlayer } from './races.ts';

describe('#5990.2fd74d1a catch-up keeps a rival at skill 0.8 near a player driven at grip_use 0.5', () => {
  it('#5990.2fd74d1a over laps 3 to 6 the rival\'s lead along the line stays within [30, 90] m once it has first passed 60 m', async () => {
    expect(leadFailures(await raceThePlayer())).toEqual([]);
  }, TIMEOUT);

  it('#5990.2fd74d1a (twin: race_ignores_catch_up) a library that ignores catch_up leads by more than 200 m by lap 6 and fails, naming the lap', async () => {
    const race = await raceThePlayer(IGNORES_CATCH_UP);
    expect(mostLead(race), 'the planted library\'s greatest lead by the end of lap 6').toBeGreaterThan(200);
    const failures = leadFailures(race);
    expect(failures.length, 'the planted library fails').toBeGreaterThan(0);
    for (const failure of failures) expect(failure).toMatch(/^lap [3-6]: the rival leads by /);
  }, TIMEOUT);
});
