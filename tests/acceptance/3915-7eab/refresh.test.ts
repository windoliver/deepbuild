import { afterEach, expect, test } from 'vitest';
import { cleanup } from '../26/helpers.ts';
import { liveSession, outcomeOf, shown, startOf, type LiveSession, type PeerClaim } from './helpers.ts';

const ID = '#3915.7eab2ec2';

afterEach(cleanup, 30_000);

async function refreshInTree(world: LiveSession, claim: PeerClaim): Promise<void> {
  const probed = await world.agent.refreshFromChild(world.hub, claim);
  expect(probed.ppid, `${ID}: the probe ${probed.pid} is a child of session ${world.session.id}'s agent process ${world.agent.pid}: ${shown(probed)}`).toBe(world.agent.pid);
  expect(outcomeOf(probed), `${ID}: numbers.refresh from process ${probed.pid}, inside live session ${world.session.id}'s process tree, holding the control token, with hello ${JSON.stringify(probed.hello)}, is refused with role: ${shown(probed)}`).toBe('refused:role');
}

test(`${ID} a process inside a live session's process tree whose cli hello omits peer is refused numbers.refresh with role`, async () => {
  const world = await liveSession();
  await refreshInTree(world, { mode: 'omitted' });
  await refreshInTree(world, { mode: 'own' });
}, 240_000);

test(`${ID} a process inside a live session's process tree whose cli hello forges peer is refused numbers.refresh with role`, async () => {
  const world = await liveSession();
  await refreshInTree(world, { mode: 'own-pid-bogus-start' });
  await refreshInTree(world, { mode: 'named', pid: process.pid, start: startOf(process.pid) });
  await refreshInTree(world, { mode: 'own' });
}, 240_000);
