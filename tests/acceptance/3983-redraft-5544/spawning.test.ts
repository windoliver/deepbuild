import { describe, it } from 'vitest';
import { RATE, honestPeer, type Peer } from '../3983/fixtures.ts';
import { FULL, TIMEOUT, failsNaming, none, serve, useBuilds, useChildren, useTemp, type Served } from '../3983/helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const STEPS = 300;

function spawnedOnceFailures(s: Served, client: number, player: number, joinStep: number, what: string): string[] {
  const v = s.peers.find((p) => p.peer === client);
  if (!v) return [`${what}: no view of client ${client}`];
  const spawned = v.spawns.filter((x) => x.player === player);
  const f: string[] = [];
  if (spawned.length !== 1 || spawned[0]!.step < joinStep || spawned[0]!.step > joinStep + RATE) f.push(`${what}: client ${client} spawned player ${player} ${JSON.stringify(spawned)}, not once between steps ${joinStep} and ${joinStep + RATE}`);
  if (v.code !== null) f.push(`${what}: client ${client} closed with ${v.code}`);
  return f;
}

function seatedFailures(s: Served, peer: number, what: string): string[] {
  const v = s.peers.find((p) => p.peer === peer);
  if (!v) return [`${what}: no view of peer ${peer}`];
  return v.player === peer && v.code === null ? [] : [`${what}: peer ${peer} is player ${String(v.player)} with code ${String(v.code)}, not seated as player ${peer}`];
}

describe('AC2 #3983.636c2143 a player joining a match in progress spawns once on every existing client, in join order, up to max_players', () => {
  it('AC2 #3983.636c2143 player 3 joining a 2-player match at step 120 is seated as player 3 and spawned exactly once on both existing clients within 60 steps, while a peer connecting at step 120 without a token spawns on neither and fails the same judgement', async () => {
    const existing = [honestPeer(1, STEPS), honestPeer(2, STEPS)];
    const judge = (s: Served, what: string): string[] => [
      ...seatedFailures(s, 3, what),
      ...spawnedOnceFailures(s, 1, 3, 120, what),
      ...spawnedOnceFailures(s, 2, 3, 120, what),
    ];
    const s = await serve(builds.show(), temp(), 'one join at step 120', { steps: STEPS, peers: [...existing, honestPeer(3, STEPS, { joinStep: 120 })] });
    none(judge(s, 'one join at step 120'), 'a joining player spawns once on every existing client');
    const twin = await serve(builds.show(), temp(), 'join without a token', { steps: STEPS, peers: [...existing, { peer: 3, token: null, join_step: 120 }] });
    none(twin.peers.filter((p) => p.peer !== 3 && p.spawns.some((x) => x.player === 3)).map((p) => `join without a token: client ${p.peer} spawned player 3, who never authenticated`), 'an unauthenticated peer spawns on no client');
    failsNaming(judge(twin, 'join without a token'), [/client 1 spawned player 3 \[\]/], 'the twin peer that never authenticates');
  }, TIMEOUT);

  it('AC2 #3983.636c2143 players 3, 4 and 5 joining at steps 60, 120 and 180 below the player limit each spawn once on every client there before them, and the record lists their joins in that order', async () => {
    const joins = [[3, 60], [4, 120], [5, 180]] as const;
    const peers: Peer[] = [honestPeer(1, STEPS), honestPeer(2, STEPS), ...joins.map(([p, at]) => honestPeer(p, STEPS, { joinStep: at }))];
    const s = await serve(builds.show(), temp(), 'three joins at steps 60, 120 and 180', { steps: STEPS, peers });
    const f: string[] = [];
    for (const [player, at] of joins) {
      f.push(...seatedFailures(s, player, 'three joins'));
      for (const client of [1, 2, 3, 4, 5].filter((c) => c < player)) f.push(...spawnedOnceFailures(s, client, player, at, 'three joins'));
    }
    const order = s.record.joins.map((j) => j['player']).filter((p) => p === 3 || p === 4 || p === 5);
    if (JSON.stringify(order) !== '[3,4,5]') f.push(`three joins: the record's joins of players 3 to 5 are ${JSON.stringify(order)}, not [3,4,5]`);
    none(f, 'several joins each spawn once, in order');
  }, TIMEOUT);

  it('AC2 #3983.636c2143 with max_players 2 peer 3 joining at step 60 closes net.server_full with no state and spawns on no client, where with max_players 3 it is seated and fails the same judgement', async () => {
    const peers: Peer[] = [honestPeer(1, STEPS), honestPeer(2, STEPS), honestPeer(3, STEPS, { joinStep: 60 })];
    const judge = (s: Served, what: string): string[] => {
      const v = s.peers.find((p) => p.peer === 3);
      if (!v) return [`${what}: no view of peer 3`];
      const f: string[] = [];
      if (v.code !== 'net.server_full') f.push(`${what}: peer 3 closed with ${String(v.code)}, not net.server_full`);
      if (v.player !== null) f.push(`${what}: peer 3 was seated as player ${v.player}`);
      if (v.received.length) f.push(`${what}: peer 3 received ${v.received.length} messages, the first ${v.received[0]!.type}`);
      for (const c of [1, 2]) {
        const n = s.peers.find((p) => p.peer === c)?.spawns.filter((x) => x.player === 3).length ?? 0;
        if (n) f.push(`${what}: client ${c} spawned player 3 ${n} times`);
      }
      if (s.record.joins.some((j) => j['player'] === 3)) f.push(`${what}: the record lists a join of player 3`);
      return f;
    };
    const full = await serve(builds.show(), temp(), 'join past max_players 2', { steps: STEPS, peers, fields: { max_players: 2 } });
    none([...judge(full, 'join past max_players 2'), ...seatedFailures(full, 1, 'join past max_players 2'), ...seatedFailures(full, 2, 'join past max_players 2')], 'a join past max_players is refused and spawns nowhere');
    const roomy = await serve(builds.show(), temp(), 'join under max_players 3', { steps: STEPS, peers, fields: { max_players: 3 } });
    failsNaming(judge(roomy, 'join under max_players 3'), [/peer 3 closed with null, not net.server_full/], 'the twin with a free seat');
  }, TIMEOUT);
});
