import { describe, it } from 'vitest';
import { EVERY_STEP, LATE, STRIKE_STEPS, WINDOW, strike, strikeRelay, yardDoc } from './fixtures.ts';
import { AC, FULL, TIMEOUT, none, playMatch, sameHashes, strikeFailures, useBuilds, useChildren, useTemp } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const document = yardDoc({ hash_every: EVERY_STEP });

describe(`${AC[2]} an 8-step rollback across the step a projectile strikes 30 sleeping bodies awake`, () => {
  it(`${AC[2]} rolling back 8 steps across the strike restores all 4,000 bodies, the 30 struck ones asleep again, to the pre-impact step's full-state hash, and re-stepping gives the on-time run's hash at every step`, async () => {
    const onTime = await playMatch(builds.show(), temp(), 'AC2 every message on time', { document, steps: STRIKE_STEPS, plays: strike() });
    const held = await playMatch(builds.show(), temp(), 'AC2 player 2 late across the strike', { document, steps: STRIKE_STEPS, plays: strike(), relay: strikeRelay });
    none([
      ...strikeFailures(held[0]!, onTime[0]!, 'AC2'),
      ...sameHashes(held[1]!, onTime[1]!, 'AC2 copy 2 and the on-time run', STRIKE_STEPS - LATE - 3 * WINDOW),
    ], 'the rollback across the strike');
  }, TIMEOUT);
});
