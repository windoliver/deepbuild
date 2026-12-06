import { describe, it } from 'vitest';
import { CONTROL, DELTA_WINDOW, RTT_MS, SETTLE, seated, walking, type Peer, type Play } from '../fixtures.ts';
import { AC, FULL, TIMEOUT, connectedFailures, convergenceFailures, failsNaming, headerFailures, immediacyFailures, none, serveArena, useBuilds, useChildren, useTemp, type Planted, type Served, type View } from '../helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const LINK = { rtt_ms: RTT_MS, loss: 0 };
const POSITION_OFF = [/position at step \d+ is/, /not the server's/];

const steady = (from: number, to: number, value: number): Play[] =>
  Array.from({ length: to - from }, (_, k) => ({ step: from + k, control: CONTROL, value }));

type Player = Peer & { plays: Play[] };

const serveCase = (what: string, steps: number, peers: Player[], planted?: Planted): Promise<Served> =>
  serveArena(builds.show(), temp(), what, { steps, peers, ...(planted ? { planted } : {}) });

function advanceFailures(s: Served, peers: Player[], steps: number, shown: number, what: string): string[] {
  const f = connectedFailures(s, peers.map((p) => p.peer), what);
  for (const p of peers) {
    const v = s.peers.get(p.peer);
    if (v) f.push(...headerFailures(v, what), ...convergenceFailures(v, steps, what), ...immediacyFailures(v, p.plays, shown, what));
  }
  return f;
}

function predictedThroughOutage(v: View, plays: readonly Play[], from: number, to: number, minimum: number, what: string): string[] {
  const rows = new Map(v.client.map((r) => [r.step, r]));
  const f: string[] = [];
  let seen = 0;
  for (const p of plays.filter((x) => x.step >= from && x.step < to)) {
    const now = rows.get(p.step);
    const before = rows.get(p.step - 1);
    if (!now?.pos || !before?.pos || now.snapshot?.step !== before.snapshot?.step) continue;
    seen++;
    const moved = now.pos[0] - before.pos[0];
    if (moved !== p.value) f.push(`${what}: player ${v.peer}'s input ${p.value} at step ${p.step}, with no snapshot arriving, moves its shown position by ${moved}, not ${p.value}`);
  }
  if (seen < minimum) f.push(`${what}: only ${seen} of player ${v.peer}'s input steps between steps ${from} and ${to} show with no new snapshot, fewer than ${minimum}`);
  return f;
}

function recoveryFailures(s: Served, peers: Player[], steps: number, drop: { from: number; count: number }, what: string): string[] {
  const f = advanceFailures(s, peers, steps, 150, what);
  const v = s.peers.get(1);
  if (!v) return f;
  const lost = v.wire.filter((fr) => fr.lost);
  const first = v.wire.findIndex((fr) => fr.lost);
  if (lost.length !== drop.count || v.wire.slice(first, first + drop.count).some((fr) => !fr.lost)) f.push(`${what}: player 1's socket loses ${lost.length} frames, not ${drop.count} in a row`);
  const last = lost.at(-1)?.step ?? drop.from;
  f.push(...predictedThroughOutage(v, peers[0]!.plays, drop.from, last + 1, 4, what));
  if (!v.client.some((r) => r.step >= last + SETTLE && r.snapshot && r.snapshot.step > last)) f.push(`${what}: player 1's client applies no snapshot newer than the dropped run's last, step ${last}`);
  return f;
}

describe(`${AC[2]} the upstream session library's p2p session tests, read on net.server@1`, () => {
  it(`${AC[2]} test_advance_frame_p2p_sessions and test_game_state_converges: two clients on ${RTT_MS} ms links, one sending a changing input and one a constant input at every step for 240 steps, each show their input on its step and match the server's position at every step, and a client replaying acknowledged inputs fails`, async () => {
    const steps = 240;
    const peers: Player[] = [
      { ...seated(1, { link: { ...LINK, seed: 39851 } }), plays: walking(1, steps - 1, 1) },
      { ...seated(2, { link: { ...LINK, seed: 39852 } }), plays: steady(1, steps - 1, 3) },
    ];
    const s = await serveCase('oracle advance', steps, peers);
    none(advanceFailures(s, peers, steps, 200, 'oracle advance'), 'every step advances both clients and their shown positions agree with the server');
    const twin = await serveCase('oracle advance replaying acked inputs', steps, peers, 'client_replays_acked_inputs');
    failsNaming(advanceFailures(twin, peers, steps, 200, 'oracle advance twin'), POSITION_OFF, 'the planted client that replays acknowledged inputs');
  }, TIMEOUT);

  it(`${AC[2]} test_lockstep_recovers_after_repeated_stalls: while 6 snapshots in a row to player 1 are dropped from step 120, within the ${DELTA_WINDOW}-snapshot window, its client keeps stepping and shows each input on its step, then matches the server's position ${SETTLE} steps after the last drop, and a client replaying acknowledged inputs fails`, async () => {
    const steps = 360;
    const drop = { from: 120, count: 6 };
    const peers: Player[] = [
      { ...seated(1, { link: { ...LINK, seed: 39853 }, drop_snapshots: drop }), plays: walking(1, steps - 1) },
      { ...seated(2, { link: { ...LINK, seed: 39854 } }), plays: walking(1, steps - 1) },
    ];
    const s = await serveCase('oracle outage', steps, peers);
    none(recoveryFailures(s, peers, steps, drop, 'oracle outage'), 'prediction carries the client through dropped snapshots and it reconciles after them');
    const twin = await serveCase('oracle outage replaying acked inputs', steps, peers, 'client_replays_acked_inputs');
    failsNaming(recoveryFailures(twin, peers, steps, drop, 'oracle outage twin'), POSITION_OFF, 'the planted client that replays acknowledged inputs');
  }, TIMEOUT);
});
