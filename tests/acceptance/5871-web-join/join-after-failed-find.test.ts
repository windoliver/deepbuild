import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, show, startDoor, useBuilds, useCertificate, useCleanup, useClosers, useTemp } from '../549/helpers.ts';
import { exportWeb, openPlayer, useChildren, waitFor } from '../278/helpers.ts';
import { startRelay, useRelayBins, useRelays } from '../281/helpers.ts';
import { DOC, PLANTED, findPiece } from '../5871/fixtures.ts';
import { webFind } from '../5871/helpers.ts';

const builds = useBuilds({ show: [FULL] });
const relayBin = useRelayBins();
const certs = useCertificate();
useCleanup();
useChildren();
useRelays();
const closing = useClosers();
const temp = useTemp();

const centre = (b: { x: number; y: number; w: number; h: number }): [number, number] => [b.x + b.w / 2, b.y + b.h / 2];

describe('the web player against a relay that speaks no relay@3', () => {
  it('after Find a room fails the page shows Join alone, and a click on that Join sends a join to the relay', async () => {
    const relay = await startRelay(relayBin('deep-relay'), certs(), { planted: PLANTED.oldRelay });
    const door = await startDoor(relay.host, certs(), { signals: false });
    closing(() => door.close());
    const piece = findPiece(DOC.old, door.url);
    const out = join(temp(), 'bundle');
    const exported = await exportWeb(builds.show(), temp(), piece, out, 'the web bundle');
    expect(exported.outcome, `the piece with find true is exported to the web: ${exported.why}`).toBe('presented');
    const tab = await openPlayer(certs(), out, closing, 'the web player');
    const find = await webFind(tab);
    expect(find, 'the page offers Find a room before any click').not.toBeNull();
    await tab.click(...centre(find!));
    const alone = await waitFor(async () => ({ prompt: await tab.prompt(), find: await webFind(tab) }), (s) => s.prompt?.state === 'open' && (s.find === null || s.find.w === 0), 60_000);
    expect(alone.prompt?.state, `the prompt is open again once the find's connection closed: ${show(alone.prompt)}`).toBe('open');
    expect(alone.find === null || alone.find.w === 0, `Find a room is gone from the prompt: ${show(alone.find)}`).toBe(true);
    const before = door.connections.length;
    await tab.click(...centre(alone.prompt!.button!));
    const joined = await waitFor(async () => door.connections.slice(before), (c) => c.some((conn) => conn.sent.some((m) => m.member === 'join')), 60_000);
    const members = joined.map((c) => c.sent.map((m) => m.member));
    expect(joined.some((c) => c.sent.some((m) => m.member === 'join')), `a click on Join after the failed find opens a connection that sends join; connections after the click sent ${show(members)}`).toBe(true);
  }, TIMEOUT);
});
