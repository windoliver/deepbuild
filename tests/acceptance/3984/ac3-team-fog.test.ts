import { describe, it } from 'vitest';
import { CELLS_PER_TEAM, FOG_PATH, FOG_PLAYERS, FOG_STEPS, TEAM_OF_PLAYER, fogPiece, seatedPeers, seenId, teamOfCell } from './fixtures.ts';
import { AC, FULL, TIMEOUT, guardFailures, none, seatedFailures, serveCaptured, stepsCarrying, useBuilds, useChildren, useTemp } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const PLAYERS = Array.from({ length: FOG_PLAYERS }, (_, k) => k + 1);
const CELLS = Array.from({ length: 2 * CELLS_PER_TEAM }, (_, k) => k);

describe(`${AC[3]} team-scoped fog of war`, () => {
  it(`${AC[3]} each of ${FOG_PATH}'s cells reaches both sockets of its own team and neither socket of the other team, and net.visibility_leak passes`, async () => {
    const served = await serveCaptured(builds.show(), temp(), 'AC3 two teams under fog', { piece: fogPiece(), steps: FOG_STEPS, peers: seatedPeers(FOG_PLAYERS) });
    const f = seatedFailures(served, PLAYERS, 'AC3');
    for (const p of PLAYERS) {
      const cap = served.peers.get(p);
      if (!cap) continue;
      const team = TEAM_OF_PLAYER[p - 1]!;
      for (const cell of CELLS) {
        const at = stepsCarrying(cap, seenId(cell, 0));
        if (teamOfCell(cell) === team && at.length < FOG_STEPS - 5) f.push(`AC3: player ${p} of team ${team} receives its team's cell ${cell} at ${at.length} of ${FOG_STEPS} steps`);
        if (teamOfCell(cell) !== team && at.length) f.push(`AC3: player ${p} of team ${team} receives team ${teamOfCell(cell)}'s cell ${cell} at ${at.length} steps, the first ${at[0]}`);
      }
    }
    none([...f, ...guardFailures(served.check, 'AC3')], 'fog reaches teammates only');
  }, TIMEOUT);
});
