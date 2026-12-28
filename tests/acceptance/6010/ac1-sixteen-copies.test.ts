import { describe, it } from 'vitest';
import { COPIES, INTERVAL, SCRIPTED, STEPS, arenaPiece, tokenOf, walking } from './fixtures.ts';
import {
  AC, FULL, TIMEOUT, appCopy, failsNaming, hostClients, joinWeb, liveHost, none, playedSnapshot, replayFailures, serverReplay, snapshotFailures, snapshotOf,
  useBuilds, useCertificate, useChildren, useClosers, useHostBuild, useHosts, useTemp, webUntil, type HostPlanted, type Snapshot,
} from './helpers.ts';

const hostBin = useHostBuild();
const builds = useBuilds({ show: [FULL] });
const certs = useCertificate();
const temp = useTemp();
const closing = useClosers();
useHosts();
useChildren();

const PLAYS = walking(0, 12_000);
const GROUP = 4;

async function scriptedGroups(show: string, live: Awaited<ReturnType<typeof liveHost>>, tokens: string[], steps: number) {
  const groups = Array.from({ length: tokens.length / GROUP }, (_, g) => tokens.slice(g * GROUP, (g + 1) * GROUP));
  const rows = await Promise.all(groups.map((g, i) => hostClients(show, temp(), live.piece, certs().ca, steps, g.map((token) => ({ token, plays: PLAYS })), `scripted clients, process ${i + 1}`)));
  return rows.flat();
}

async function replayed(planted?: HostPlanted) {
  const bin = hostBin();
  const show = builds.show();
  const tokens = Array.from({ length: SCRIPTED }, (_, i) => tokenOf(i + 1));
  const live = await liveHost({ show, hostBin: bin, certs: certs(), temp, closing, tokens, piece: arenaPiece, ...(planted ? { planted } : {}) });
  await scriptedGroups(show, live, tokens, 600);
  const record = await live.h.ended();
  const replay = await serverReplay(show, temp(), live.piece, record, "server_replay of the host's record");
  return replayFailures(live.h, record, replay, `the ${planted ?? 'shipped'} host's record`);
}

describe(`${AC[1]} sixteen copies join one host over loopback and play 3,600 steps; the record replays to its hash and every copy's last snapshot is the host's`, () => {
  it(`${AC[1]} one app copy, three web copies and twelve scripted clients play 3,600 steps at 60 Hz; the record replays offline to its end-state hash step for step, and each copy's state after its last snapshot equals the host's at that step`, async () => {
    const bin = hostBin();
    const show = builds.show();
    const tokens = Array.from({ length: COPIES }, (_, i) => tokenOf(i + 1));
    const live = await liveHost({ show, hostBin: bin, certs: certs(), temp, closing, tokens, piece: arenaPiece });
    const scripted = scriptedGroups(show, live, tokens.slice(0, SCRIPTED), STEPS);
    const app = appCopy(show, { evidence: temp(), piece: live.piece, host: live.host, ca: certs().ca, link: live.page(tokens[SCRIPTED]!, 'the app copy'), steps: STEPS, plays: PLAYS }, 'the app copy');
    const webs = tokens.slice(SCRIPTED + 1).map(async (token, w) => {
      const what = `web copy ${w + 1}`;
      const copy = await joinWeb(live.page(token, what), live.host, certs(), closing, what);
      const m = await webUntil(copy.tab, (s) => s !== null && s.step >= copy.first.step + STEPS, what);
      await copy.chrome.close();
      return { what, player: copy.player, snapshot: snapshotOf(m['snapshot'], `${what}: probe().match.snapshot`) };
    });
    for (const p of [scripted, app, ...webs]) p.catch(() => undefined);
    const rows = await scripted;
    const a = await app;
    const w = await Promise.all(webs);
    const record = await live.h.ended();
    const joinedAt = new Map(record.joins.map((j) => [j.player, j.step]));
    const f: string[] = [];
    const seated = new Set(record.joins.map((j) => j.player));
    if (seated.size !== COPIES) f.push(`the record's joins seat ${seated.size} players, not ${COPIES}: ${JSON.stringify(record.joins)}`);
    if (record.steps < STEPS) f.push(`the record holds ${record.steps} steps, fewer than ${STEPS}`);
    const copies: { what: string; player: number | null; snapshot: Snapshot | null }[] = [
      ...rows.map((r, i) => ({ what: `scripted client ${i + 1} (${r.code ?? 'seated'})`, player: r.player, snapshot: r.snapshot })),
      { what: 'the app copy', ...playedSnapshot(a.reply, 'the app copy') },
      ...w,
    ];
    for (const c of copies) {
      f.push(...snapshotFailures(c.what, c.snapshot, live.h, 'a copy'));
      const seat = c.player === null ? undefined : joinedAt.get(c.player);
      if (seat === undefined) f.push(`${c.what}: its player ${String(c.player)} has no join in the record`);
      else if (c.snapshot && c.snapshot.step - seat < STEPS - INTERVAL) f.push(`${c.what}: its last snapshot is at step ${c.snapshot.step}, ${c.snapshot.step - seat} steps after its seat at ${seat}, not ${STEPS}`);
    }
    const replay = await serverReplay(show, temp(), live.piece, record, "server_replay of the host's record");
    f.push(...replayFailures(live.h, record, replay, "the host's record"));
    none(f, `${AC[1]}: sixteen live copies`);
  }, TIMEOUT);

  it(`${AC[1]} the planted host_orders_by_arrival, under twelve scripted clients for 600 steps, fails the replay judgement, naming the first step`, async () => {
    none(await replayed(), `${AC[1]}: the shipped host under the twin's clients`);
    failsNaming(await replayed('host_orders_by_arrival'), [/first differs from the host at step \d+/], `${AC[1]}: the planted host_orders_by_arrival`);
  }, TIMEOUT);
});
