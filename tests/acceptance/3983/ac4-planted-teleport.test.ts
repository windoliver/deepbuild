import { describe, it } from 'vitest';
import { TELEPORT_TO, honestPeer, positionPacket } from './fixtures.ts';
import { AC, FULL, TIMEOUT, failsNaming, hashChangeFailures, none, rejectedFailures, serve, useBuilds, useChildren, useTemp } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const STEPS = 300;
const PEERS = [honestPeer(1, STEPS), honestPeer(2, STEPS)];
const TELEPORT = positionPacket(1, 100, 1, 0, TELEPORT_TO);

function criterionOneFailures(attacked: Parameters<typeof hashChangeFailures>[0], control: Parameters<typeof hashChangeFailures>[1], what: string): string[] {
  return [...rejectedFailures(attacked, [TELEPORT], what), ...hashChangeFailures(attacked, control, what)];
}

describe(`${AC[4]} a server that takes a client's position fails criterion 1 on a teleport packet`, () => {
  it(`${AC[4]} the shipped server rejects the teleport packet with no state change, and the planted server_trusts_client_positions fails the same judgement naming the teleport`, async () => {
    const control = await serve(builds.show(), temp(), 'AC4 no teleport', { steps: STEPS, peers: PEERS });
    const shipped = await serve(builds.show(), temp(), 'AC4 teleport, shipped server', { steps: STEPS, peers: PEERS, packets: [TELEPORT] });
    none(criterionOneFailures(shipped, control, 'AC4 shipped'), 'the shipped server rejects the teleport');
    const planted = await serve(builds.show(), temp(), 'AC4 teleport, planted server', { steps: STEPS, peers: PEERS, packets: [TELEPORT], planted: 'server_trusts_client_positions' });
    failsNaming(criterionOneFailures(planted, control, 'AC4 planted'), [/position packet peer 1 sent at step 100|state at step|end_state_hash/], 'the planted server that trusts client positions');
  }, TIMEOUT);
});
