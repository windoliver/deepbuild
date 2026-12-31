import { hostname } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, show, startDoor, startRelay, useBuilds, useCertificate, useCleanup, useClosers, useTemp, type Door } from '../549/helpers.ts';
import { lobbyCall, useChildren } from '../278/helpers.ts';
import { DOC, PLANTED, findPiece } from './fixtures.ts';
import { AC, findCopy, findMessageFailures, foundOn, linkCard, promptAt } from './helpers.ts';

const builds = useBuilds({ show: [FULL], relay: true });
const certs = useCertificate();
useCleanup();
useChildren();
const closing = useClosers();
const temp = useTemp();

async function proxied(): Promise<Door> {
  const relay = await startRelay(builds.relay(), certs());
  closing(() => relay.stop());
  const door = await startDoor(relay.host, certs());
  closing(() => door.close());
  return door;
}

describe(`${AC[3]} a find's message holds the start card's hash and nothing else`, () => {
  it(`${AC[3]} behind the recording proxy the app's find is {find: {card}}, card the SHA-256 of the start card its link carries, with no cookie, credential, name or reading`, async () => {
    const door = await proxied();
    const piece = findPiece(DOC.proxied, door.url);
    const ca = certs().ca;
    const at = await promptAt(builds.show(), temp(), piece, ca, `${AC[3]} the app`);
    const card = await linkCard(builds.show(), temp(), piece, at, ca, join(temp(), 'link'), 'the start card');
    expect(card, 'the start card\'s hash').toMatch(/^[0-9a-f]{64}$/);
    const run = await findCopy(builds.show(), temp(), piece, { at: at.find!, relayCa: ca }, (s) => { s.add(lobbyCall(1)); }, 'the finding copy');
    expect(run.ok, `the finding copy: ${run.why}`).toBe(true);
    const finds = foundOn(door);
    expect(finds.length, `exactly one find crossed the proxy: ${show(finds.map((r) => r.message))}`).toBe(1);
    const f = findMessageFailures(door, card, 'the app\'s find');
    expect(f, `${AC[3]} the find's message:\n  ${f.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} a planted backend whose find adds the machine's host name fails, naming the field`, async () => {
    const door = await proxied();
    const piece = findPiece(DOC.proxied, door.url);
    const ca = certs().ca;
    const at = await promptAt(builds.show(), temp(), piece, ca, `${AC[3]} the planted backend's app`);
    const run = await findCopy(builds.show(), temp(), piece, { at: at.find!, relayCa: ca, planted: PLANTED.sendsHost }, (s) => { s.add(lobbyCall(1)); }, `the planted ${PLANTED.sendsHost}`);
    expect(run.ok, `deep-show run takes the planted ${PLANTED.sendsHost}: ${run.why}`).toBe(true);
    const sent = foundOn(door)[0];
    expect(sent?.bytes.includes(Buffer.from(hostname())), `the planted backend's find holds this machine's host name: ${show(sent?.message ?? null, 400)}`).toBe(true);
    const f = findMessageFailures(door, null, 'the planted backend\'s find');
    expect(f.some((x) => /holds the field (?:find\.)?\w+/.test(x)), `${AC[3]} the judge fails the planted backend, naming the field it added: ${show(f)}`).toBe(true);
  }, TIMEOUT);
});
