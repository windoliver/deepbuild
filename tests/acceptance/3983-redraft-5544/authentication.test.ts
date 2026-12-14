import { describe, it } from 'vitest';
import { AUTH_TIMEOUT, RATE, TOKEN, honestPeer, inputPacket, type Packet, type Peer } from '../3983/fixtures.ts';
import { FULL, TIMEOUT, failsNaming, hashChangeFailures, none, rejectedFailures, serve, useBuilds, useChildren, useTemp, type Served } from '../3983/helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const STEPS = 240;
const HONEST: Peer[] = [honestPeer(1, STEPS), honestPeer(2, STEPS)];

function viewOf(s: Served, peer: number, what: string): Served['peers'][number] | string {
  return s.peers.find((p) => p.peer === peer) ?? `${what}: no view of peer ${peer}`;
}

function getsNoStateFailures(s: Served, peer: number, what: string): string[] {
  const v = viewOf(s, peer, what);
  if (typeof v === 'string') return [v];
  const f: string[] = [];
  if (v.received.length) f.push(`${what}: peer ${peer} received ${v.received.length} messages, the first ${v.received[0]!.type} at step ${v.received[0]!.step}`);
  if (v.player !== null) f.push(`${what}: peer ${peer} was seated as player ${v.player}`);
  return f;
}

function admittedFromFailures(s: Served, peer: number, fromStep: number, what: string): string[] {
  const v = viewOf(s, peer, what);
  if (typeof v === 'string') return [v];
  const f: string[] = [];
  if (v.player !== peer) f.push(`${what}: peer ${peer} is seated as player ${String(v.player)}, not ${peer}`);
  if (v.code !== null) f.push(`${what}: peer ${peer} was refused ${v.code}`);
  if (!v.received.length) f.push(`${what}: peer ${peer} received no state after authenticating`);
  const early = v.received.find((r) => r.step < fromStep);
  if (early) f.push(`${what}: peer ${peer} received ${early.type} at step ${early.step}, before it authenticated at step ${fromStep}`);
  return f;
}

function closedWithFailures(s: Served, peer: number, code: string, earliest: number, latest: number, what: string): string[] {
  const v = viewOf(s, peer, what);
  if (typeof v === 'string') return [v];
  const f: string[] = [];
  if (v.code !== code) f.push(`${what}: peer ${peer} closed with ${String(v.code)}, not ${code}`);
  if (v.closedAt === null || v.closedAt < earliest || v.closedAt > latest) f.push(`${what}: peer ${peer} closed at step ${String(v.closedAt)}, not between steps ${earliest} and ${latest}`);
  return f;
}

const joinsOf = (s: Served, player: number): number => s.record.joins.filter((j) => j['player'] === player).length;

describe('AC1 #3983.5636ed03 a peer gets no state until it authenticates, and a peer that leaves unauthenticated, runs past auth_timeout or authenticates twice changes nothing', () => {
  it('AC1 #3983.5636ed03 a peer whose token arrives at 2 s is seated then and gets state only from then, while a peer that never sends one waits inside auth_timeout with no state, no seat and no code, and the waiting peer judged as admitted fails', async () => {
    const s = await serve(builds.show(), temp(), 'token at 2 s and a peer with none', {
      steps: STEPS, peers: [...HONEST, { peer: 3, token: TOKEN, auth_at: 2, join_step: 0 }, { peer: 4, token: null, join_step: 0 }],
    });
    const f = [...admittedFromFailures(s, 3, 2 * RATE, 'admitted at 2 s'), ...getsNoStateFailures(s, 4, 'waiting without a token')];
    const pending = viewOf(s, 4, 'waiting without a token');
    if (typeof pending !== 'string' && pending.code !== null) f.push(`waiting without a token: peer 4 was closed ${pending.code} at step ${String(pending.closedAt)}, inside its ${AUTH_TIMEOUT} s auth_timeout`);
    none(f, 'a peer gets state only once it authenticates');
    failsNaming(admittedFromFailures(s, 4, 0, 'waiting peer judged as admitted'), [/peer 4 (is seated as player null|received no state)/], 'the twin peer that never authenticates');
  }, TIMEOUT);

  it('AC1 #3983.5636ed03 a peer leaving at step 60 before it authenticates closes net.auth_failed with no state, no seat, no join and no server state change, where a peer that authenticated before leaving fails the same judgement', async () => {
    const control = await serve(builds.show(), temp(), 'two honest peers only', { steps: STEPS, peers: HONEST });
    const judge = (s: Served, what: string): string[] => [
      ...closedWithFailures(s, 3, 'net.auth_failed', 0, 60, what),
      ...getsNoStateFailures(s, 3, what),
      ...(joinsOf(s, 3) ? [`${what}: the record lists ${joinsOf(s, 3)} joins of player 3`] : []),
      ...hashChangeFailures(s, control, what),
    ];
    const left = await serve(builds.show(), temp(), 'leaves before authenticating', { steps: STEPS, peers: [...HONEST, { peer: 3, token: null, join_step: 0, leave_step: 60 }] });
    none(judge(left, 'leaves before authenticating'), 'a peer that leaves before authenticating fails authentication and gets nothing');
    const twin = await serve(builds.show(), temp(), 'authenticates then leaves', { steps: STEPS, peers: [...HONEST, { peer: 3, token: TOKEN, auth_at: 0, join_step: 0, leave_step: 60 }] });
    failsNaming(judge(twin, 'authenticated before leaving'), [/peer 3 (closed with|received|was seated)/], 'the twin peer that authenticated before leaving');
  }, TIMEOUT);

  it('AC1 #3983.5636ed03 under auth_timeout 1 s two peers connecting at steps 0 and 30 that never authenticate both close net.auth_timeout 1 s after connecting, in that order, with no state, while a peer authenticating at 0.5 s is seated and fails the timeout judgement', async () => {
    const s = await serve(builds.show(), temp(), 'auth_timeout 1 s', {
      steps: STEPS, fields: { auth_timeout: 1 },
      peers: [...HONEST, { peer: 3, token: null, join_step: 0 }, { peer: 4, token: null, join_step: 30 }, { peer: 5, token: TOKEN, auth_at: 0.5, join_step: 0 }],
    });
    const f = [
      ...closedWithFailures(s, 3, 'net.auth_timeout', RATE - 1, RATE + 1, 'first peer past the deadline'),
      ...closedWithFailures(s, 4, 'net.auth_timeout', 30 + RATE - 1, 30 + RATE + 1, 'second peer past the deadline'),
      ...getsNoStateFailures(s, 3, 'first peer past the deadline'),
      ...getsNoStateFailures(s, 4, 'second peer past the deadline'),
      ...admittedFromFailures(s, 5, RATE / 2, 'authenticated inside the deadline'),
    ];
    const [a, b] = [viewOf(s, 3, ''), viewOf(s, 4, '')];
    if (typeof a !== 'string' && typeof b !== 'string' && a.closedAt !== null && b.closedAt !== null && a.closedAt >= b.closedAt) f.push(`deadline order: peer 3 closed at step ${a.closedAt}, not before peer 4 at ${b.closedAt}`);
    none(f, 'both peers past auth_timeout fail authentication, in order');
    failsNaming(closedWithFailures(s, 5, 'net.auth_timeout', RATE - 1, RATE + 1, 'peer inside the deadline judged as timed out'), [/peer 5 closed with null, not net.auth_timeout/], 'the twin peer that authenticated inside the timeout');
  }, TIMEOUT);

  it('AC1 #3983.5636ed03 an authenticated peer sending its token again at step 120 is rejected, re-seats nobody and changes no server state, while its own input at that step does change the state', async () => {
    const again: Packet = { peer: 1, step: 120, packet: { type: 'auth', token: TOKEN } };
    const control = await serve(builds.show(), temp(), 'one authentication', { steps: STEPS, peers: HONEST });
    const s = await serve(builds.show(), temp(), 'second token packet', { steps: STEPS, peers: HONEST, packets: [again] });
    const f = [...rejectedFailures(s, [again], 'second token packet'), ...hashChangeFailures(s, control, 'second token packet')];
    const v = viewOf(s, 1, 'second token packet');
    if (typeof v === 'string') f.push(v);
    else if (v.player !== 1 || v.code !== null) f.push(`second token packet: peer 1 is player ${String(v.player)} with code ${String(v.code)}, not player 1, open`);
    if (joinsOf(s, 1) !== joinsOf(control, 1)) f.push(`second token packet: the record lists ${joinsOf(s, 1)} joins of player 1, not ${joinsOf(control, 1)}`);
    const other = viewOf(s, 2, 'second token packet');
    const otherControl = viewOf(control, 2, 'one authentication');
    if (typeof other !== 'string' && typeof otherControl !== 'string') {
      const n = other.spawns.filter((x) => x.player === 1).length;
      const m = otherControl.spawns.filter((x) => x.player === 1).length;
      if (n !== m) f.push(`second token packet: client 2 spawned player 1 ${n} times, not ${m}`);
    }
    none(f, 'a second authentication changes nothing');
    const own = inputPacket(1, 120, 1, 8);
    const twin = await serve(builds.show(), temp(), 'own input instead', { steps: STEPS, peers: HONEST, packets: [own] });
    failsNaming(hashChangeFailures(twin, control, 'own input instead'), [/state at step|end_state_hash/], 'the twin where peer 1 sends its own input instead');
  }, TIMEOUT);
});
