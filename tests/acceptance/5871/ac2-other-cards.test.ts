import { describe, expect, it } from 'vitest';
import { FULL, PHYSICS_PATCH, TIMEOUT, promptOf, show, startDoor, useBuilds, useCertificate, useCleanup, useClosers, useTemp, type Door } from '../549/helpers.ts';
import { lobbyCall, stopChildren, useChildren, type Run } from '../278/helpers.ts';
import { startRelay, useRelays } from '../281/helpers.ts';
import { DOC, MODULE_BUMP, PLANTED, findPiece } from './fixtures.ts';
import { AC, findCopy, foundOn, lobbyOf, otherCardFailures, promptAt, seatedFailures, untilFound, useConns, type Found } from './helpers.ts';

const builds = useBuilds({ show: [FULL, MODULE_BUMP, PHYSICS_PATCH], relay: true });
const certs = useCertificate();
useCleanup();
useChildren();
useRelays();
useConns();
const closing = useClosers();
const temp = useTemp();

async function relayBehindDoor(planted?: string): Promise<Door> {
  const relay = await startRelay(builds.relay(), certs(), planted ? { planted } : {});
  const door = await startDoor(relay.host, certs(), { signals: false });
  closing(() => door.close());
  return door;
}

interface Other { what: string; bin: string; title?: string }
const OTHERS: Other[] = [
  { what: 'a copy of another bundle (another document)', bin: FULL, title: 'Another eight-seat room' },
  { what: 'a copy of the same bundle with another module set', bin: MODULE_BUMP },
  { what: 'a copy of the same bundle with another runtime digest', bin: PHYSICS_PATCH },
];

describe(`${AC[2]} a find never seats a copy whose start card differs`, () => {
  it(`${AC[2]} at the shipped relay a find for another card opens its own room and never lands in the open room of the first; a planted relay that seats finds by arrival order alone fails, naming the match`, async () => {
    const shipped = await startRelay(builds.relay(), certs());
    const honest = await otherCardFailures(shipped.host, certs().ca, 'the shipped relay');
    expect(honest.failures, `${AC[2]} the shipped relay:\n  ${honest.failures.join('\n  ')}`).toEqual([]);
    const planted = await startRelay(builds.relay(), certs(), { planted: PLANTED.arrival });
    const wrong = await otherCardFailures(planted.host, certs().ca, `the planted ${PLANTED.arrival}`);
    expect(wrong.match, `the planted relay opens a room for the first find (${show(wrong.failures)})`).not.toBeNull();
    expect(wrong.failures.some((f) => f.includes(wrong.match!) && /another card/.test(f)), `${AC[2]} the planted relay that seats finds by arrival fails this judge, naming match ${String(wrong.match)}: ${show(wrong.failures)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[2]} in the app, a copy of another bundle, or of the same bundle with another module set or runtime digest, never lands in the first copy's room and opens its own; under the planted relay the other bundle lands there, its Join is refused mismatch naming the document, and the case fails`, async () => {
    const ca = certs().ca;
    const door = await relayBehindDoor();
    const piece = findPiece(DOC.room, door.url);
    const at = await promptAt(builds.show(), temp(), piece, ca, `${AC[2]} the app`);
    let openerLobby = -1;
    const opener = findCopy(builds.show(), temp(), piece, { at: at.find!, relayCa: ca }, (s) => { openerLobby = s.add(lobbyCall(2)); }, 'the first copy');
    await untilFound(door, 1, [opener]);
    const room = foundOn(door)[0];
    const f: string[] = [...seatedFailures(room, { seat: 0 }, 'the first copy\'s find')];
    const rooms: string[] = room?.match ? [room.match] : [];
    for (const o of OTHERS) {
      const p = findPiece(DOC.room, door.url, o.title ? { title: o.title } : {});
      const where = await promptAt(builds.show(o.bin), temp(), p, ca, o.what);
      const before = foundOn(door).length;
      let lobby = -1;
      const run: Run = await findCopy(builds.show(o.bin), temp(), p, { at: where.find!, relayCa: ca }, (s) => { lobby = s.add(lobbyCall(1)); }, o.what);
      const row: Found | undefined = foundOn(door)[before];
      f.push(...seatedFailures(row, { seat: 0, notMatch: rooms }, o.what));
      if (lobbyOf(run, lobby).player !== 1) f.push(`${o.what}: its lobby call answers ${show(run.replies[lobby], 300)}, not player 1 of a room of its own`);
      if (row?.match) rooms.push(row.match);
    }
    const same = findCopy(builds.show(), temp(), piece, { at: at.find!, relayCa: ca }, (s) => { s.playMatch(1); }, 'a copy of the same bundle');
    const first = await opener;
    stopChildren();
    await same.catch(() => undefined);
    f.push(...seatedFailures(foundOn(door)[OTHERS.length + 1], { seat: 1, ...(room?.match ? { match: room.match } : {}) }, 'a copy of the same bundle'));
    if (lobbyOf(first, openerLobby).joined !== 2) f.push(`the first copy's lobby answers ${show(first.replies[openerLobby], 300)}, not 2 joined once a copy of the same bundle found its room`);
    expect(f, `${AC[2]} the app's finds through the shipped relay:\n  ${f.join('\n  ')}`).toEqual([]);

    const plantedDoor = await relayBehindDoor(PLANTED.arrival);
    const plantedPiece = findPiece(DOC.room, plantedDoor.url);
    const other = findPiece(DOC.room, plantedDoor.url, { title: OTHERS[0]!.title! });
    const pAt = await promptAt(builds.show(), temp(), plantedPiece, ca, 'the planted relay\'s first copy');
    const oAt = await promptAt(builds.show(), temp(), other, ca, 'the planted relay\'s other bundle');
    const plantedOpener = findCopy(builds.show(), temp(), plantedPiece, { at: pAt.find!, relayCa: ca }, (s) => { s.add(lobbyCall(2)); }, 'the planted relay\'s first copy');
    await untilFound(plantedDoor, 1, [plantedOpener]);
    let after = -1;
    const refused = await findCopy(builds.show(), temp(), other, { at: oAt.find!, relayCa: ca }, (s) => { s.add(lobbyCall(1)); after = s.scope(); }, 'the planted relay\'s other bundle');
    const [planted0, planted1] = foundOn(plantedDoor);
    const judged = seatedFailures(planted1, { seat: 0, notMatch: planted0?.match ? [planted0.match] : [] }, 'the other bundle under the planted relay');
    expect(judged.some((j) => planted0?.match !== null && planted0?.match !== undefined && j.includes(planted0.match)), `${AC[2]} under ${PLANTED.arrival} the other bundle lands in the first copy's room and the case fails, naming match ${String(planted0?.match)}: ${show(judged)}`).toBe(true);
    const prompt = promptOf(refused.replies[after], 'the other bundle\'s scope after the find');
    const mismatch = prompt?.raw['refused'];
    expect(mismatch, `${AC[2]} the other bundle's Join after the found is refused mismatch, naming the document: ${show(prompt?.raw ?? null, 600)}`).toMatchObject({ mismatch: { what: 'document' } });
    expect(prompt!.text, 'the refusal\'s words name what differs').toContain('document');
  }, TIMEOUT);
});
