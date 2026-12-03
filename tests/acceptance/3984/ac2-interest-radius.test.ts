import { describe, it } from 'vitest';
import { ARENA_PLAYERS, ARENA_STEPS, CROSSING_STEP, MOVER, RADIUS, arenaPiece, beaconOf, moverX, seatedPeers } from './fixtures.ts';
import { AC, FULL, TIMEOUT, guardFailures, none, seatedFailures, serveCaptured, stepsCarrying, useBuilds, useChildren, useTemp } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const STATIONED = Array.from({ length: ARENA_PLAYERS - 2 }, (_, k) => k + 3);
const everyStep = (from: number, to: number): number[] => Array.from({ length: to - from }, (_, k) => from + k);

describe(`${AC[2]} a 16-player arena with interest radius 50 m`, () => {
  it(`${AC[2]} player 1's socket carries no update of the 14 players stationed at 80 m, none of player ${MOVER} while it is 50 m or more away, and player ${MOVER}'s updates from step ${CROSSING_STEP}, the step it crosses inside 50 m, on every step after`, async () => {
    const f: string[] = [];
    if (!(Math.abs(moverX(CROSSING_STEP - 1)) >= RADIUS && Math.abs(moverX(CROSSING_STEP)) < RADIUS)) f.push(`AC2 fixture: player ${MOVER} doesn't cross inside ${RADIUS} m at step ${CROSSING_STEP}`);
    const served = await serveCaptured(builds.show(), temp(), 'AC2 arena', { piece: arenaPiece(), steps: ARENA_STEPS, peers: seatedPeers(ARENA_PLAYERS) });
    f.push(...seatedFailures(served, [1], 'AC2'));
    const one = served.peers.get(1);
    if (one) {
      for (const p of STATIONED) {
        const at = stepsCarrying(one, beaconOf(p, 0));
        if (at.length) f.push(`AC2: player 1's socket carries updates of player ${p}, stationed at 80 m, at ${at.length} steps, the first ${at[0]}`);
      }
      const mover = stepsCarrying(one, beaconOf(MOVER, 0));
      if (mover[0] !== CROSSING_STEP) f.push(`AC2: player 1's socket first carries player ${MOVER}'s update at step ${String(mover[0])}, not ${CROSSING_STEP}`);
      const missed = everyStep(CROSSING_STEP, ARENA_STEPS).filter((k) => !mover.includes(k));
      if (missed.length) f.push(`AC2: player 1's socket misses player ${MOVER}'s update at ${missed.length} steps inside ${RADIUS} m, the first ${missed[0]}`);
      const own = stepsCarrying(one, beaconOf(1, 0));
      if (own.length < ARENA_STEPS - 5) f.push(`AC2: player 1's socket carries its own update at ${own.length} of ${ARENA_STEPS} steps`);
    }
    none([...f, ...guardFailures(served.check, 'AC2')], 'interest management starts updates on the crossing step');
  }, TIMEOUT);
});
