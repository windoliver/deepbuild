import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, centreOf, hashFailures, playedOf, show, useBuilds, useCertificate, useCleanup, useClosers, useTemp } from '../549/helpers.ts';
import { lobbyCall, relayAndDoor, startOf, stopChildren, useChildren } from '../278/helpers.ts';
import { AGREED_HASHES, DOC, HASH_EVERY, PLAYED_STEPS, findPiece, roomPlays } from './fixtures.ts';
import { AC, findCopy, foundOn, lobbyOf, offeredFailures, promptAt, seatedFailures, untilFound, type Run } from './helpers.ts';

const builds = useBuilds({ show: [FULL], relay: true });
const certs = useCertificate();
useCleanup();
useChildren();
const closing = useClosers();
const temp = useTemp();

describe(`${AC[1]} two copies of one bundle that each make a find land in one room and play it`, () => {
  it(`${AC[1]} two app copies that each make a find against the shipped relay with no link land in one room, the first sees Start once two have joined, and after Start their full-state hashes agree for 600 match steps`, async () => {
    const door = await relayAndDoor(builds, certs(), closing);
    const piece = findPiece(DOC.room, door.url);
    const bin = builds.show();
    const ca = certs().ca;
    const at = await promptAt(bin, temp(), piece, ca, `${AC[1]} the app`);
    expect(offeredFailures(at, 'the app, opened with no match ID'), `${AC[1]} the Join prompt offers a second choice beside Join`).toEqual([]);

    let startSeen = -1;
    let lobbyAt = -1;
    const firstLobby = findCopy(bin, temp(), piece, { at: at.find!, relayCa: ca }, (s) => { lobbyAt = s.add(lobbyCall(2)); startSeen = s.scope(); }, 'the lobby, copy 1');
    await untilFound(door, 1, [firstLobby]);
    const secondLobby = findCopy(bin, temp(), piece, { at: at.find!, relayCa: ca }, (s) => { s.playMatch(1); }, 'the lobby, copy 2');
    const one = await firstLobby;
    stopChildren();
    await secondLobby.catch(() => undefined);
    expect(one.ok, `the lobby's first copy: ${one.why}`).toBe(true);
    const lobbyRows = foundOn(door);
    const f: string[] = [
      ...seatedFailures(lobbyRows[0], { seat: 0 }, 'the lobby\'s first find'),
      ...seatedFailures(lobbyRows[1], { seat: 1, ...(lobbyRows[0]?.match ? { match: lobbyRows[0].match } : {}) }, 'the lobby\'s second find'),
    ];
    const lobby = lobbyOf(one, lobbyAt);
    if (lobby.player !== 1 || lobby.joined !== 2) f.push(`the first copy's lobby call answers ${show(one.replies[lobbyAt], 300)}, not player 1 with 2 joined`);
    const start = startOf(one.replies[startSeen]);
    if (start?.state !== 'open' || start.button.some((x) => !Number.isFinite(x))) f.push(`with two copies in the found room the first player's scope shows Start as ${show(start ?? null, 300)}, not open with a button (#278's state.start)`);
    expect(f, `${AC[1]} the found room's lobby:\n  ${f.join('\n  ')}`).toEqual([]);

    const before = foundOn(door).length;
    const plays = roomPlays(2, PLAYED_STEPS);
    let playedA = -1;
    let playedB = -1;
    const a = findCopy(bin, temp(), piece, { at: at.find!, relayCa: ca }, (s) => { s.add(lobbyCall(2)); s.click(centreOf(start!.button)); playedA = s.playMatch(PLAYED_STEPS, { plays: plays['1']! }); }, 'copy 1');
    await untilFound(door, before + 1, [a]);
    const b = findCopy(bin, temp(), piece, { at: at.find!, relayCa: ca }, (s) => { playedB = s.playMatch(PLAYED_STEPS, { plays: plays['2']! }); }, 'copy 2');
    const runs: Run[] = await Promise.all([a, b]);
    runs.forEach((r, i) => expect(r.ok, `copy ${i + 1}'s run: ${r.why}`).toBe(true));
    const rows = foundOn(door).slice(before);
    const g: string[] = [
      ...seatedFailures(rows[0], { seat: 0 }, 'copy 1\'s find'),
      ...seatedFailures(rows[1], { seat: 1, ...(rows[0]?.match ? { match: rows[0].match } : {}) }, 'copy 2\'s find'),
    ];
    const one2 = playedOf(runs[0]!.replies[playedA]!, 'copy 1');
    const two2 = playedOf(runs[1]!.replies[playedB]!, 'copy 2');
    if (one2.match !== two2.match) g.push(`the two copies played matches ${one2.match} and ${two2.match}, not one`);
    for (const c of [one2, two2]) if (c.ran < PLAYED_STEPS) g.push(`copy ${c.player} ran ${c.ran} match steps, not ${PLAYED_STEPS}; its match ended ${String(c.end)}`);
    g.push(...hashFailures(one2, two2, 'the found room', { hashEvery: HASH_EVERY, atLeast: AGREED_HASHES }));
    expect(g, `${AC[1]} the found room's match:\n  ${g.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);
});
