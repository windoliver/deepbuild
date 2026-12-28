import { describe, it } from 'vitest';
import { honestPeer } from './fixtures.ts';
import { AC, FULL, TIMEOUT, none, serve, useBuilds, useChildren, useTemp } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const JOIN = 600;
const STEPS = 720;
const AFTER = 660;
const EXISTING = Array.from({ length: 16 }, (_, k) => honestPeer(k + 1, STEPS));
const LATE = honestPeer(17, STEPS, { joinStep: JOIN });

describe(`${AC[2]} player 17 joins a 16-player match at step 600`, () => {
  it(`${AC[2]} player 17's baseline is step 600's visible state, its first message, and every one of the 16 clients spawns player 17 once from step 600 and then sees the server's state`, async () => {
    const s = await serve(builds.show(), temp(), 'AC2 a join in progress', { steps: STEPS, peers: [...EXISTING, LATE], visibleAt: [JOIN, AFTER] });
    const f: string[] = [];
    const late = s.peers.find((p) => p.peer === 17);
    const at600 = s.visible.get(JOIN);
    if (!at600) f.push(`AC2: the server reports no visible state at step ${JOIN}`);
    if (!late) f.push('AC2: no view of peer 17');
    else {
      if (late.player !== 17) f.push(`AC2: peer 17 is seated as player ${String(late.player)}, not 17`);
      if (late.code !== null) f.push(`AC2: peer 17 was refused ${late.code}`);
      if (!late.baseline) f.push('AC2: peer 17 received no baseline snapshot');
      else {
        if (late.baseline.step !== JOIN) f.push(`AC2: peer 17's baseline is step ${late.baseline.step}, not ${JOIN}`);
        if (late.baseline.visibleHash !== at600) f.push(`AC2: peer 17's baseline ${late.baseline.visibleHash} is not step ${JOIN}'s visible state ${String(at600)}`);
      }
      if (late.received[0]?.type !== 'baseline') f.push(`AC2: peer 17's first message is ${String(late.received[0]?.type)}, not the baseline`);
      if (late.visible.get(AFTER) !== s.visible.get(AFTER)) f.push(`AC2: peer 17 sees ${String(late.visible.get(AFTER))} at step ${AFTER}, the server ${String(s.visible.get(AFTER))}`);
    }
    for (let k = 1; k <= 16; k++) {
      const v = s.peers.find((p) => p.peer === k);
      if (!v) { f.push(`AC2: no view of peer ${k}`); continue; }
      const spawned = v.spawns.filter((x) => x.player === 17);
      if (spawned.length !== 1 || spawned[0]!.step < JOIN || spawned[0]!.step > AFTER) f.push(`AC2: client ${k} spawned player 17 ${JSON.stringify(spawned)}, not once between steps ${JOIN} and ${AFTER}`);
      if (v.code !== null) f.push(`AC2: client ${k} closed with ${v.code}`);
      if (v.visible.get(AFTER) !== s.visible.get(AFTER)) f.push(`AC2: client ${k} sees ${String(v.visible.get(AFTER))} at step ${AFTER}, the server ${String(s.visible.get(AFTER))}`);
    }
    none(f, 'player 17 joins in progress cleanly');
  }, TIMEOUT);
});
