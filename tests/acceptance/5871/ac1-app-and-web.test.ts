import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, copyOf, hashFailures, playedOf, show, useBuilds, useCertificate, useCleanup, useClosers, useTemp } from '../549/helpers.ts';
import { exportWeb, openPlayer, relayAndDoor, useChildren, waitFor, webStart } from '../278/helpers.ts';
import { AGREED_HASHES, DOC, FIND_LABEL, HASH_EVERY, PLAYED_STEPS, findPiece, roomPlays } from './fixtures.ts';
import { AC, findCopy, foundOn, offeredFailures, promptAt, seatedFailures, untilFound, webFind } from './helpers.ts';

const builds = useBuilds({ show: [FULL], relay: true });
const certs = useCertificate();
useCleanup();
useChildren();
const closing = useClosers();
const temp = useTemp();

describe(`${AC[1]} one copy in the web player and one in the app find one room`, () => {
  it(`${AC[1]} the web player's copy and the app's copy each make a find with no link, land in one room, the web player's first player sees Start, and after Start their full-state hashes agree for 600 match steps`, async () => {
    const door = await relayAndDoor(builds, certs(), closing);
    const piece = findPiece(DOC.live, door.url);
    const out = join(temp(), 'bundle');
    const exported = await exportWeb(builds.show(), temp(), piece, out, `${AC[1]} the web bundle`);
    expect(exported.outcome, `the piece with find true is presented and exported to the web: ${exported.why}`).toBe('presented');
    const tab = await openPlayer(certs(), out, closing, `${AC[1]} the web player`);
    const prompt = await tab.prompt();
    const second = await webFind(tab);
    expect(prompt?.button, `the web player draws its own Join prompt with Join as its first button: ${show(prompt)}`).toBeTruthy();
    expect(second, `the web player's Join prompt, opened with no match ID, holds a second choice: a button marked data-deep-find`).not.toBeNull();
    expect(second!.text, 'the web player\'s second choice reads as the app\'s').toBe(FIND_LABEL);
    await tab.click(second!.x + second!.w / 2, second!.y + second!.h / 2);
    await untilFound(door, 1, []);

    const at = await promptAt(builds.show(), temp(), piece, certs().ca, `${AC[1]} the app`);
    expect(offeredFailures(at, 'the app, opened with no match ID'), `${AC[1]} the app's Join prompt offers the second choice too`).toEqual([]);
    const plays = roomPlays(2, PLAYED_STEPS);
    let played = -1;
    const app = findCopy(builds.show(), temp(), piece, { at: at.find!, relayCa: certs().ca }, (s) => { played = s.playMatch(PLAYED_STEPS, { plays: plays['2']! }); }, 'the app\'s copy');
    await untilFound(door, 2, [app]);
    const shown = await waitFor(() => webStart(tab), (s) => s?.state === 'open' && s.button !== null);
    expect(shown?.state, 'with two copies in the found room the web player shows its first player Start (data-deep-start, #278\'s)').toBe('open');
    await tab.click(shown!.button!.x + shown!.button!.w / 2, shown!.button!.y + shown!.button!.h / 2);
    const run = await app;
    expect(run.ok, `the app's copy: ${run.why}`).toBe(true);
    const mine = playedOf(run.replies[played]!, 'the app\'s copy');
    const page = await waitFor(() => tab.match(), (m) => Number(m?.['ran'] ?? 0) >= PLAYED_STEPS || (m?.['end'] !== null && m?.['end'] !== undefined));
    const web = copyOf(page, 'the web player\'s probe().match');
    const rows = foundOn(door);
    const f: string[] = [
      ...seatedFailures(rows[0], { seat: 0 }, 'the web player\'s find'),
      ...seatedFailures(rows[1], { seat: 1, ...(rows[0]?.match ? { match: rows[0].match } : {}) }, 'the app\'s find'),
    ];
    if (mine.ran < PLAYED_STEPS) f.push(`the app's copy ran ${mine.ran} match steps, not ${PLAYED_STEPS}; its match ended ${String(mine.end)}`);
    f.push(...hashFailures(web, mine, 'the web player and the app', { hashEvery: HASH_EVERY, atLeast: AGREED_HASHES }));
    expect(f, `${AC[1]} the found room of the web player and the app:\n  ${f.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);
});
