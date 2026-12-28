import { describe, it } from 'vitest';
import { startDoor, type Door } from '../549/helpers.ts';
import { INTERVAL, JOIN_AT, arenaPiece, tokenOf, walking } from './fixtures.ts';
import {
  AC, FULL, TIMEOUT, connectionOf, framesTo, hostClients, joinWeb, liveHost, none, useBuilds, useCertificate, useChildren, useClosers, useHostBuild, useHosts, useTemp,
  visibleAt, webUntil,
} from './helpers.ts';

const hostBin = useHostBuild();
const builds = useBuilds({ show: [FULL] });
const certs = useCertificate();
const temp = useTemp();
const closing = useClosers();
useHosts();
useChildren();

const PLAYS = walking(0, 12_000);
const CLOSE_AFTER = 900;

describe(`${AC[6]} a client admitted at step 600 gets step 600's baseline first and spawns everywhere from the next snapshot; a closed tab leaves at the step its connection closed`, () => {
  it(`${AC[6]} the fourth client's first frame is the baseline of its admission step 600 to 606, every other socket seats it from the next snapshot on, and the record holds its join and the closed tab's leave at their steps`, async () => {
    const bin = hostBin();
    const show = builds.show();
    const tokens = Array.from({ length: 5 }, (_, i) => tokenOf(i + 1));
    const at: { door?: Door } = {};
    const live = await liveHost({ show, hostBin: bin, certs: certs(), temp, closing, tokens, piece: arenaPiece, front: async (target) => (at.door = await startDoor(target, certs())) });
    const door = at.door!;
    const web = await joinWeb(live.page(tokens[4]!, 'the web copy'), live.host, certs(), closing, 'the web copy');
    const scripted = hostClients(show, temp(), live.piece, certs().ca, 1200, [
      ...tokens.slice(0, 3).map((token) => ({ token, plays: PLAYS })), { token: tokens[3]!, plays: PLAYS, join_step: JOIN_AT },
    ], 'three scripted clients and a fourth joining at step 600');
    scripted.catch(() => undefined);
    await webUntil(web.tab, (s) => s !== null && s.step > CLOSE_AFTER, 'the web copy');
    await web.tab.send('Page.close').catch(() => undefined);
    const rows = await scripted;
    const record = await live.h.ended();
    const f: string[] = [];
    const late = rows[3]!;
    const join = record.joins.find((j) => j.player === late.player);
    if (late.player === null || !join) f.push(`the fourth client is seated as ${String(late.player)} (${String(late.code)}) with no join in the record: ${JSON.stringify(record.joins)}`);
    else {
      const k = join.step;
      if (k < JOIN_AT || k > JOIN_AT + 2 * INTERVAL) f.push(`the fourth client is admitted at step ${k}, not 600 to ${JOIN_AT + 2 * INTERVAL}`);
      const first = framesTo(connectionOf(door, late.token, 'the fourth client'), 'the fourth client')[0];
      if (!first || first.baseStep !== -1 || first.step !== k) f.push(`the fourth client's first frame is ${first ? `step ${first.step} against base ${first.baseStep}` : 'missing'}, not the baseline of step ${k}`);
      const host = visibleAt(live.h).get(k);
      if (late.firstSnapshot?.step !== k || late.firstSnapshot?.hash !== host) f.push(`the fourth client's first snapshot is ${JSON.stringify(late.firstSnapshot)}, not step ${k}'s state ${String(host)}`);
      for (const token of [...tokens.slice(0, 3), tokens[4]!]) {
        for (const fr of framesTo(connectionOf(door, token, token), token)) {
          const seats = fr.players.includes(late.player);
          if (fr.step < k && seats) { f.push(`${token}'s frame at step ${fr.step}, before the admission at ${k}, already seats player ${late.player}`); break; }
          if (fr.step > k && !seats) { f.push(`${token}'s frame at step ${fr.step}, after the admission at ${k}, doesn't seat player ${late.player}`); break; }
        }
      }
    }
    const tabFrames = framesTo(connectionOf(door, tokens[4]!, 'the web copy'), 'the web copy');
    const s = tabFrames.at(-1)?.step ?? -1;
    const leave = record.leaves.find((l) => l.player === web.player);
    if (!leave) f.push(`the record holds no leave for the closed tab's player ${web.player}: ${JSON.stringify(record.leaves)}`);
    else if (leave.step < s || leave.step > s + 2 * INTERVAL) f.push(`the closed tab's leave is at step ${leave.step}, not the step its connection closed, ${s} to ${s + 2 * INTERVAL} (its last frame at ${s})`);
    none(f, `${AC[6]}: a join in progress and a closed tab`);
  }, TIMEOUT);
});
