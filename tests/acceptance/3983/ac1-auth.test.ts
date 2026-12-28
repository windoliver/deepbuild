import { describe, it } from 'vitest';
import { AUTH_TIMEOUT, RATE, TOKEN, WRONG_TOKEN, honestPeer, inputPacket, positionPacket, type Peer } from './fixtures.ts';
import { AC, FULL, TIMEOUT, hashChangeFailures, none, rejectedFailures, serve, useBuilds, useChildren, useTemp, type Served } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const STEPS = 480;
const TIMEOUT_STEP = AUTH_TIMEOUT * RATE;
const HONEST: Peer[] = [honestPeer(1, STEPS), honestPeer(2, STEPS)];
const INTRUDERS: Peer[] = [
  { peer: 3, token: WRONG_TOKEN, auth_at: 0, join_step: 0 },
  { peer: 4, token: null, join_step: 0 },
  { peer: 5, token: TOKEN, auth_at: AUTH_TIMEOUT + 1, join_step: 0 },
];
const UNAUTHENTICATED_INPUT = inputPacket(4, 30, 4, 7);
const SPOOFED = inputPacket(2, 120, 1, 8);
const FORGED = positionPacket(1, 200, 1, 0, 4321);

function refusedBeforeStateFailures(s: Served, peer: number, code: string, latestStep: number, what: string): string[] {
  const v = s.peers.find((p) => p.peer === peer);
  if (!v) return [`${what}: no view of peer ${peer}`];
  const f: string[] = [];
  if (v.code !== code) f.push(`${what}: peer ${peer} closed with ${String(v.code)}, not ${code}`);
  if (v.closedAt === null || v.closedAt > latestStep) f.push(`${what}: peer ${peer} closed at step ${String(v.closedAt)}, not by step ${latestStep}`);
  if (v.received.length) f.push(`${what}: peer ${peer} received ${v.received.length} messages before its refusal, the first ${v.received[0]!.type} at step ${v.received[0]!.step}`);
  if (v.player !== null) f.push(`${what}: peer ${peer} was seated as player ${v.player}`);
  return f;
}

describe(`${AC[1]} a peer that doesn't authenticate gets nothing, and a spoofed or forged packet changes nothing`, () => {
  it(`${AC[1]} a wrong token closes with net.auth_failed and a silent or late peer with net.auth_timeout by the 5 s auth_timeout, each before any state, and the spoofed player_id, forged position and unauthenticated input are rejected with the server's state as without them`, async () => {
    const control = await serve(builds.show(), temp(), 'AC1 honest peers only', { steps: STEPS, peers: HONEST });
    const attacked = await serve(builds.show(), temp(), 'AC1 intruders and bad packets', {
      steps: STEPS, peers: [...HONEST, ...INTRUDERS], packets: [UNAUTHENTICATED_INPUT, SPOOFED, FORGED],
    });
    none([
      ...refusedBeforeStateFailures(attacked, 3, 'net.auth_failed', TIMEOUT_STEP, 'AC1 wrong token'),
      ...refusedBeforeStateFailures(attacked, 4, 'net.auth_timeout', TIMEOUT_STEP + 1, 'AC1 never authenticates'),
      ...refusedBeforeStateFailures(attacked, 5, 'net.auth_timeout', TIMEOUT_STEP + 1, 'AC1 authenticates after auth_timeout'),
      ...rejectedFailures(attacked, [UNAUTHENTICATED_INPUT, SPOOFED, FORGED], 'AC1'),
      ...hashChangeFailures(attacked, control, 'AC1'),
    ], 'unauthenticated peers get nothing and bad packets change no server state');
  }, TIMEOUT);
});
