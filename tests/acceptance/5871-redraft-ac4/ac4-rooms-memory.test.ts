import { loadavg } from 'node:os';
import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, isObject, none, show, useCertificate } from '../549/helpers.ts';
import { residentMiB, startRelay, useRelayBins, useRelays, type Relay } from '../281/helpers.ts';
import { AC4, PLANTED_KEEPS_CLOSED_ROOMS, PROTOCOL, freshCard, relay3Copy, useCopies } from './helpers.ts';

const bin = useRelayBins();
const certs = useCertificate();
useRelays();
useCopies();

const FIRST_CONNECTIONS = 1000;
const ROOMS = 1000;
const WAVE = 50;
const WITHIN = 0.05;
const ANSWER_MS = 30_000;
const MATCH_ID = /^[0-9a-f]{32}$/;

interface Room { card: string; match: string }

async function inWaves<T>(n: number, one: (i: number) => Promise<T>): Promise<T[]> {
  const out: T[] = [];
  for (let at = 0; at < n; at += WAVE) out.push(...(await Promise.all(Array.from({ length: Math.min(WAVE, n - at) }, (_, k) => one(at + k)))));
  return out;
}

async function helloProtocolOfOpenedAndClosed(relay: Relay, ca: string): Promise<string> {
  const c = await relay3Copy(relay.host, ca, ANSWER_MS);
  const protocol = String(c.hello['protocol']);
  await c.leave(ANSWER_MS);
  c.destroy();
  return protocol;
}

async function roomOpenedAndClosed(relay: Relay, ca: string, card: string): Promise<Room | string> {
  const c = await relay3Copy(relay.host, ca, ANSWER_MS);
  c.say({ find: { card } });
  const answer = await c.answer(['found', 'refused', 'closed'], ANSWER_MS);
  const found = isObject(answer?.['found']) ? answer['found'] : null;
  if (!found || typeof found['match'] !== 'string' || !MATCH_ID.test(found['match']) || found['seat'] !== 0) {
    c.destroy();
    return `a find for card ${card}, which no room was open for, was answered ${show(answer, 200)}, not found {match: 32 hex digits, seat: 0}`;
  }
  const match = found['match'];
  c.say({ join: { match, players: 2, min: 2, open: true } });
  const joined = await c.answer(['joined', 'refused'], ANSWER_MS);
  if (!isObject(joined?.['joined'])) { c.destroy(); return `the join to found match ${match} was answered ${show(joined, 200)}, not joined`; }
  await c.leave(ANSWER_MS);
  c.destroy();
  return { card, match };
}

async function listedBecause(relay: Relay, ca: string, room: Room, closed: ReadonlySet<string>): Promise<string[]> {
  const why: string[] = [];
  const joiner = await relay3Copy(relay.host, ca, ANSWER_MS);
  joiner.say({ join: { match: room.match, players: 2, min: 2, open: false } });
  const joined = await joiner.answer(['joined', 'refused'], ANSWER_MS);
  joiner.destroy();
  if (joined?.['refused'] !== 'unknown') why.push(`a join to closed room ${room.match} was answered ${show(joined, 200)}, not refused unknown`);
  const finder = await relay3Copy(relay.host, ca, ANSWER_MS);
  finder.say({ find: { card: room.card } });
  const answer = await finder.answer(['found', 'refused'], ANSWER_MS);
  finder.destroy();
  const found = isObject(answer?.['found']) ? answer['found'] : null;
  if (!found || found['seat'] !== 0 || typeof found['match'] !== 'string' || !MATCH_ID.test(found['match']) || closed.has(found['match'])) {
    why.push(`a find for closed room ${room.match}'s card was answered ${show(answer, 200)}, not seat 0 in a match ID none of the ${ROOMS} closed rooms had`);
  }
  return why;
}

async function thousandRooms(relay: Relay, ca: string): Promise<string[]> {
  const failures: string[] = [];
  const protocols = await inWaves(FIRST_CONNECTIONS, () => helloProtocolOfOpenedAndClosed(relay, ca));
  const other = protocols.filter((p) => p !== PROTOCOL);
  if (other.length > 0) failures.push(`${other.length} of ${FIRST_CONNECTIONS} connections asking for relay.3 got a hello naming ${[...new Set(other)].join(', ')}, not ${PROTOCOL}`);
  const start = residentMiB(relay.pid);
  const made = await inWaves(ROOMS, () => roomOpenedAndClosed(relay, ca, freshCard()));
  const end = residentMiB(relay.pid);
  console.log(`${AC4} the relay's resident memory (ps -o rss=), MiB: start ${start.toFixed(2)} after ${FIRST_CONNECTIONS} connections, ${end.toFixed(2)} after ${ROOMS} rooms opened and closed; 1-minute load ${(loadavg()[0] ?? 0).toFixed(1)}`);
  const rooms = made.filter((r): r is Room => typeof r !== 'string');
  const unmade = made.filter((r): r is string => typeof r === 'string');
  if (unmade.length > 0) failures.push(`${unmade.length} of ${ROOMS} rooms did not open: ${unmade.slice(0, 3).join('; ')}`);
  const closed = new Set(rooms.map((r) => r.match));
  if (closed.size !== rooms.length) failures.push(`${ROOMS} finds for distinct cards were answered with only ${closed.size} distinct match IDs`);
  if (Math.abs(end - start) > WITHIN * start) failures.push(`the relay's resident memory after ${ROOMS} rooms opened and closed is ${end.toFixed(2)} MiB, not within 5% of its start, ${start.toFixed(2)} MiB`);
  const reasons = await inWaves(rooms.length, (i) => listedBecause(relay, ca, rooms[i]!, closed));
  const listed = reasons.filter((r) => r.length > 0);
  if (listed.length > 0) failures.push(`the relay still lists ${listed.length} of ${ROOMS} closed rooms: ${listed.slice(0, 3).flat().join('; ')}`);
  return failures;
}

describe(`${AC4} after 1,000 rooms open and close the relay keeps nothing of them`, () => {
  it(`${AC4} after 1,000 found rooms open and close, the shipped relay's resident memory is within 5% of its start and it lists no room`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs());
    none(await thousandRooms(relay, certs().ca), 'the shipped relay through 1,000 rooms');
  }, TIMEOUT);

  it(`${AC4} a planted relay that keeps closed rooms fails, naming the count`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs(), { planted: PLANTED_KEEPS_CLOSED_ROOMS });
    failsNaming(await thousandRooms(relay, certs().ca), [new RegExp(`still lists [1-9]\\d* of ${ROOMS} closed rooms`)], `deep-relay --planted ${PLANTED_KEEPS_CLOSED_ROOMS}`);
  }, TIMEOUT);
});
