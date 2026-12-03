import { describe, it } from 'vitest';
import { AC, FULL, TIMEOUT, none, secretHandFailures, serveCards, useBuilds, useChildren, useTemp } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();

describe(`${AC[1]} owner-scoped hands never cross another player's socket`, () => {
  it(`${AC[1]} over 1,000 steps of four secret hands, player 1's socket carries 0 of players 2, 3 and 4's card IDs, carries its own, and net.visibility_leak passes`, async () => {
    const served = await serveCards(builds.show(), temp(), 'AC1 four secret hands');
    none(secretHandFailures(served, 'AC1'), 'player 1 receives no other hand');
  }, TIMEOUT);
});
