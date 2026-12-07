import { describe, it } from 'vitest';
import { PLAYERS, seated, walking } from './fixtures.ts';
import { AC, FULL, TIMEOUT, connectedFailures, fullSnapshotFailures, headerFailures, intervalRatio, none, serveArena, useBuilds, useChildren, useTemp } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const STEPS = 360;
const IDLE: [number, number] = [60, 180];
const LOW: [number, number] = [180, 300];
const MOVER = 2;
const CHECKED_AT = [177, 297];
const MOST = 0.3;

describe(`${AC[1]} delta snapshots on the 16-player arena`, () => {
  it(`${AC[1]} over an idle interval and an interval where one player walks, every one of 16 clients' delta-compressed outbound bytes are at most 30% of its full snapshot's bytes per frame, and each client's rebuilt state matches the server's visible state`, async () => {
    const peers = Array.from({ length: PLAYERS }, (_, k) => seated(k + 1, k + 1 === MOVER ? { plays: walking(LOW[0], LOW[1], 1) } : {}));
    const s = await serveArena(builds.show(), temp(), 'AC1 arena', { steps: STEPS, peers, visibleAt: CHECKED_AT });
    const all = peers.map((p) => p.peer);
    const f = connectedFailures(s, all, 'AC1');
    for (const p of all) {
      const v = s.peers.get(p);
      if (!v) continue;
      f.push(...headerFailures(v, `AC1 player ${p}`), ...fullSnapshotFailures(v, `AC1 player ${p}`));
      for (const [name, [from, to]] of [['idle', IDLE], ['low-change', LOW]] as const) {
        const r = intervalRatio(v, from, to);
        if (r.frames < (to - from) / 3 - 1) f.push(`AC1: player ${p}'s socket carries ${r.frames} frames over the ${name} steps ${from}-${to - 1}, fewer than one a snapshot`);
        if (!(r.ratio <= MOST)) f.push(`AC1: player ${p}'s ${r.frames} frames over the ${name} steps ${from}-${to - 1} take ${r.bytes} bytes, ${(r.ratio * 100).toFixed(1)}% of ${r.frames} full snapshots of ${r.full} bytes, not at most ${MOST * 100}%`);
      }
      for (const step of CHECKED_AT) {
        const want = s.visible.get(step);
        const row = v.client.find((x) => x.snapshot?.step === step);
        if (!want) f.push(`AC1: the server reports no visible hash at step ${step}`);
        else if (!row) f.push(`AC1: player ${p}'s client never applies the snapshot of step ${step}`);
        else if (row.snapshot?.hash !== want) f.push(`AC1: player ${p}'s client rebuilds the snapshot of step ${step} as ${String(row.snapshot?.hash)}, not the server's visible state ${want}`);
      }
    }
    none(f, 'delta snapshots are at least 70% smaller than full ones and rebuild the server state');
  }, TIMEOUT);
});
