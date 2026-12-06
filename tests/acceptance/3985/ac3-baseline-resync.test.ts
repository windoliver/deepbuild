import { describe, it } from 'vitest';
import { DELTA_WINDOW, INTERVAL, RTT_MS, SETTLE, seated, walking, type Peer } from './fixtures.ts';
import { AC, FULL, TIMEOUT, connectedFailures, headerFailures, none, serveArena, useBuilds, useChildren, useTemp, type Row } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const STEPS = 1200;
const DROP_FROM = 600;
const DROPPED = 20;
const UNACKED_BOUND = 64;
const CHECKED_AT = Array.from({ length: (STEPS - DROP_FROM) / INTERVAL }, (_, k) => DROP_FROM + INTERVAL * k);

const peersOf = (drop: boolean): Peer[] => [1, 2].map((peer) => seated(peer, {
  link: { rtt_ms: RTT_MS, loss: 0, seed: 3984 + peer },
  plays: walking(1, STEPS - 1),
  ...(drop && peer === 1 ? { drop_snapshots: { from: DROP_FROM, count: DROPPED } } : {}),
}));

const most = (rows: Row[], key: 'unacked' | 'held' | 'serverHeld'): number => Math.max(...rows.map((r) => r[key]));

describe(`${AC[3]} ${DROPPED} consecutive dropped snapshots`, () => {
  it(`${AC[3]} after ${DROPPED} snapshots in a row to player 1 are dropped from step ${DROP_FROM}, the server sends a fresh baseline next, player 1 stays connected and matches the server's position and state, and its unacknowledged inputs and held snapshots stay bounded and end no higher than a match without the drop`, async () => {
    const s = await serveArena(builds.show(), temp(), 'AC3 dropped run', { steps: STEPS, peers: peersOf(true), visibleAt: CHECKED_AT });
    const control = await serveArena(builds.show(), temp(), 'AC3 control run', { steps: STEPS, peers: peersOf(false) });
    const f = [...connectedFailures(s, [1, 2], 'AC3'), ...connectedFailures(control, [1], 'AC3 control')];
    const v = s.peers.get(1);
    const c = control.peers.get(1);
    if (v && c && v.client.length && c.client.length) {
      f.push(...headerFailures(v, 'AC3'));
      const firstLost = v.wire.findIndex((fr) => fr.lost);
      const lost = v.wire.filter((fr) => fr.lost);
      const run = firstLost < 0 ? [] : v.wire.slice(firstLost, firstLost + DROPPED);
      if (lost.length !== DROPPED || run.some((fr) => !fr.lost)) f.push(`AC3: player 1's socket loses ${lost.length} frames, not exactly ${DROPPED} in a row`);
      const firstAtDrop = v.wire.find((fr) => fr.step >= DROP_FROM);
      if (firstAtDrop && !firstAtDrop.lost) f.push(`AC3: the first frame at or after step ${DROP_FROM} (step ${firstAtDrop.step}) is not dropped`);
      const next = firstLost < 0 ? undefined : v.wire[firstLost + DROPPED];
      if (!next) f.push(`AC3: no frame reaches player 1 after the ${DROPPED} dropped snapshots`);
      else if (next.header?.baseStep !== null) f.push(`AC3: the first frame to reach player 1 after the drop (step ${next.step}) is a delta against base_step ${String(next.header?.baseStep)}, not a fresh baseline`);
      const lastLost = lost.at(-1)?.step ?? DROP_FROM;
      const after = v.client.filter((r) => r.step >= lastLost + SETTLE);
      const off = after.filter((r) => !(r.pos && r.serverPos && r.pos.every((x, i) => x === r.serverPos![i])));
      if (after.length < STEPS - lastLost - SETTLE - 1) f.push(`AC3: player 1's client reports ${after.length} rows after resyncing, fewer than the steps left`);
      if (off.length) f.push(`AC3: player 1's position at step ${off[0]!.step} is ${JSON.stringify(off[0]!.pos)}, not the server's ${JSON.stringify(off[0]!.serverPos)}, after the resync`);
      const matched = after.filter((r) => r.snapshot && s.visible.has(r.snapshot.step));
      const wrong = matched.filter((r) => r.snapshot!.hash !== s.visible.get(r.snapshot!.step));
      if (matched.length < 50) f.push(`AC3: player 1's client applies ${matched.length} snapshots after resyncing whose server state is reported, fewer than 50`);
      if (wrong.length) f.push(`AC3: player 1's client rebuilds snapshot ${wrong[0]!.snapshot!.step} as ${wrong[0]!.snapshot!.hash}, not the server's state ${String(s.visible.get(wrong[0]!.snapshot!.step))}`);
      if (most(v.client, 'unacked') > UNACKED_BOUND) f.push(`AC3: player 1's unacknowledged input buffer reaches ${most(v.client, 'unacked')}, past ${UNACKED_BOUND}`);
      for (const key of ['held', 'serverHeld'] as const) {
        if (most(v.client, key) > DELTA_WINDOW) f.push(`AC3: player 1's ${key} snapshots reach ${most(v.client, key)}, past the delta window of ${DELTA_WINDOW}`);
      }
      const end = v.client.at(-1)!;
      for (const key of ['unacked', 'held', 'serverHeld'] as const) {
        if (end[key] > most(c.client, key)) f.push(`AC3: player 1's ${key} ends at ${end[key]} after the drop, above the most the match without the drop ever holds, ${most(c.client, key)}`);
      }
    }
    none(f, 'a dropped run past the delta window resyncs from a fresh baseline without disconnecting or growing');
  }, TIMEOUT);
});
