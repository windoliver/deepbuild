import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FULL, TIMEOUT, failsNaming, isObject, linkFrom, none, putEvidence, show, startDoor, useBuilds, useCertificate, useChildren, useClosers, useTemp, type Door, type JsonObject,
} from '../549/helpers.ts';
import { DOC, paddle, programs, rally } from './fixtures.ts';
import {
  AC, SEAT_MS, client, joinButton, lateOrInconclusive, memberOf, pace, relayFrame, relayFrameOfBytes, relaySuite, seated, sit, startRelay, suiteFailures, useClients, useRelayBins,
  useRelays, type Client, type Sat,
} from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
const bin = useRelayBins();
const certs = useCertificate();
const temp = useTemp();
const closing = useClosers();
useChildren();
useRelays();
useClients();

const FLOOD_PER_S = 1000;
const RATE_CLOSED_MS = 4_000;
const OVERSIZE_BYTES = 70_000;
const EIGHT = 8;
const EIGHT_STEPS = 600;
const DRAWN_HZ = 120;

interface Flooded { door: Door; match: string; seat: number; flooder: Client; other: Promise<Sat> }
async function matchWithPlantedCopy(what: string): Promise<Flooded> {
  const relay = await startRelay(bin('deep-relay'), certs());
  const door = await startDoor(relay.host, certs());
  closing(() => door.close());
  const ca = certs().ca;
  const document = paddle(DOC.paddle, { relay: door.url, timeout: 120 });
  const evidence = temp();
  for (const p of programs()) putEvidence(evidence, p.bytes);
  const seat = { bin: builds.show(), evidence, document, relayCa: ca };
  const button = await joinButton(seat, door.host, what);
  const file = join(temp(), 'link');
  const other = sit({ ...seat, button, steps: 100_000, linkTo: file }, `${what}: the match's other copy`, SEAT_MS);
  other.catch(() => undefined);
  const link = await linkFrom(file, what, other);
  const match = /[0-9a-f]{32}/.exec(link.slice(link.indexOf('#')))?.[0] ?? '';
  const flooder = await client(relay.host, ca);
  const taken = await seated(flooder, match, 2, false, `${what}: the planted copy`);
  expect(await flooder.control('start', 60_000), `${what}: the relay starts match ${match} once the planted copy joined`).not.toBeNull();
  return { door, match, seat: taken, flooder, other };
}
function endedFailures(sat: Sat, door: Door, m: Flooded, reason: string, what: string): string[] {
  const f: string[] = [];
  const r = sat.reply;
  const player = m.seat + 1;
  if (r['code'] !== undefined) f.push(`${what}: the other copy's play_match answers ${show(r, 300)}, not its report`);
  if (r['end'] !== 'left') f.push(`${what}: the other copy ends the match as ${show(r['end'])}, not left`);
  const ended = isObject(r['ended']) ? r['ended'] : {};
  if (ended['player'] !== player || ended['reason'] !== reason) f.push(`${what}: the other copy's report says the match ended on ${show(r['ended'], 200)}, not {player: ${player}, reason: "${reason}"}`);
  const text = sat.after?.text ?? '';
  if (sat.after?.state !== 'ended') f.push(`${what}: the app's prompt after the match is ${show(sat.after?.state)}, not ended`);
  if (!new RegExp(`player ${player}\\b`, 'i').test(text) || !new RegExp(`\\b${reason}\\b`, 'i').test(text)) f.push(`${what}: the other copy's notice doesn't name player ${player} and ${reason}: "${text}"`);
  const told = door.connections.flatMap((c) => c.received).filter((x) => x.member === 'closed').map((x) => x.json!['closed'] as JsonObject);
  if (!told.some((c) => c['match'] === m.match && c['player'] === m.seat && c['reason'] === reason)) f.push(`${what}: the relay sent the other copy ${show(told, 300)}, not closed {match, player: ${m.seat}, reason: "${reason}"}`);
  return f;
}

describe(`${AC[4]} the shipped relay closes a connection past its limits, the other copies end the match as left with the reason, and an honest eight-copy match is never closed`, () => {
  it(`${AC[4]} a planted copy that sends 1,000 frames a second is closed by the shipped relay within 4 s of its first frame, and the match's other copy ends it as left with a notice naming the player and rate`, async () => {
    const what = 'AC4 the rate flood';
    const m = await matchWithPlantedCopy(what);
    const frame = relayFrame(m.match, m.seat, 0, []);
    let done = false;
    const closed = m.flooder.end(RATE_CLOSED_MS);
    const flood = pace(FLOOD_PER_S, () => { m.flooder.send(frame); }, () => done || m.flooder.ended());
    const inTime = await closed;
    const everClosed = inTime || (await m.flooder.end(20_000));
    done = true;
    const sent = await flood;
    if (!everClosed) expect.fail(`${what}: the relay never closed the planted copy, which sent ${sent} frames at ${FLOOD_PER_S} a second for ${(RATE_CLOSED_MS + 20_000) / 1000} s`);
    if (!inTime) lateOrInconclusive(`${what}: the relay closed the planted copy later than ${RATE_CLOSED_MS / 1000} s after its first frame`);
    none(endedFailures(await m.other, m.door, m, 'rate', what), 'the copy the rate flood reached');
  }, TIMEOUT);

  it(`${AC[4]} a planted copy that sends one frame of 70,000 B is closed at once, and the match's other copy ends it as left with a notice naming the player and size`, async () => {
    const what = 'AC4 the oversize frame';
    const m = await matchWithPlantedCopy(what);
    m.flooder.send(relayFrame(m.match, m.seat, 0, []));
    expect(await m.flooder.frame(120_000), `${what}: the match's other copy plays, its first frame reaching the planted copy`).toBe(true);
    m.flooder.send(relayFrameOfBytes(m.match, m.seat, 0, OVERSIZE_BYTES));
    if (!(await m.flooder.end(30_000))) expect.fail(`${what}: the relay kept the connection of the planted copy that sent one frame of ${OVERSIZE_BYTES} B and nothing after it`);
    const sat = await m.other;
    const f = endedFailures(sat, m.door, m, 'size', what);
    const carried = m.door.connections.flatMap((c) => c.received).filter((x) => memberOf(x) === 'frame' && x.bytes.length >= OVERSIZE_BYTES).length;
    if (carried) f.push(`${what}: the relay forwarded the ${OVERSIZE_BYTES} B frame to the other copy`);
    none(f, 'the copy the oversize frame\'s match held');
  }, TIMEOUT);

  it(`${AC[4]} an eight-copy match of the paddle piece drawn at 120 frames a second is never closed`, async () => {
    const what = 'AC4 the eight-copy match';
    const relay = await startRelay(bin('deep-relay'), certs());
    const door = await startDoor(relay.host, certs(), { signals: false });
    closing(() => door.close());
    const document = paddle(DOC.eight, { relay: door.url, players: EIGHT, timeout: 120 });
    const plays = rally(EIGHT, EIGHT_STEPS);
    const stores = Array.from({ length: EIGHT }, () => { const e = temp(); for (const p of programs()) putEvidence(e, p.bytes); return e; });
    const seat = (k: number): { bin: string; evidence: string; document: JsonObject; relayCa: string; refreshHz: number } => ({ bin: builds.show(), evidence: stores[k]!, document, relayCa: certs().ca, refreshHz: DRAWN_HZ });
    const button = await joinButton(seat(0), door.host, what);
    const file = join(temp(), 'link');
    const first = sit({ ...seat(0), button, steps: EIGHT_STEPS, plays: plays['1'] ?? [], linkTo: file }, `${what}: copy 1`, 2 * SEAT_MS);
    first.catch(() => undefined);
    const link = await linkFrom(file, what, first);
    const rest = Array.from({ length: EIGHT - 1 }, (_, k) => sit({ ...seat(k + 1), button, link, steps: EIGHT_STEPS, plays: plays[String(k + 2)] ?? [] }, `${what}: copy ${k + 2}`, 2 * SEAT_MS));
    const all = await Promise.all([first, ...rest]);
    const f: string[] = [];
    for (const [k, sat] of all.entries()) {
      const r = sat.reply;
      if (r['code'] !== undefined) { f.push(`${what}: copy ${k + 1}'s play_match answers ${show(r, 300)}, not its report`); continue; }
      const ended = isObject(r['ended']) ? r['ended'] : {};
      if (ended['reason'] === 'rate' || ended['reason'] === 'size') f.push(`${what}: copy ${k + 1}'s match ended on ${show(ended, 200)}: the relay closed a copy of an honest match`);
      if (!(typeof r['ran'] === 'number' && r['ran'] >= EIGHT_STEPS - 60)) f.push(`${what}: copy ${k + 1} ran ${show(r['ran'])} of ${EIGHT_STEPS} match steps before the match ended as ${show(r['end'])} on ${show(r['ended'], 200)}`);
    }
    const closed = door.connections.flatMap((c) => c.received).filter((x) => x.member === 'closed').map((x) => x.json!['closed'] as JsonObject);
    const forLimits = closed.filter((c) => c['reason'] !== 'left');
    if (forLimits.length) f.push(`${what}: the relay closed a copy for ${show(forLimits, 300)}`);
    const frames = door.connections.map((c) => c.sent.filter((x) => memberOf(x) === 'frame').length);
    if (frames.filter((n) => n >= EIGHT_STEPS - 60).length < EIGHT) f.push(`${what}: fewer than ${EIGHT} copies sent the relay a frame a match step; frames by connection: ${show(frames)}`);
    none(f, 'the eight-copy match of the paddle piece');
  }, TIMEOUT);

  it(`${AC[4]} a relay without the limits fails the relay suite's flood case, naming the case, where the shipped relay passes the suite`, async () => {
    const ca = certs().ca;
    const shipped = await startRelay(bin('deep-relay'), certs());
    const passed = await relaySuite(bin('deep-relay-suite'), shipped, ca, 'AC4 the relay suite on the shipped relay');
    expect([passed.status, passed.exit, suiteFailures(passed)], 'the shipped relay passes the relay suite').toEqual(['PASS', 0, []]);
    expect(passed.checks['closing']?.status, 'the relay suite plays its closing check, the oversize frame and the flood').toBe('PASS');
    const relay = await startRelay(bin('deep-relay'), certs(), { planted: 'no_limits' });
    const suite = await relaySuite(bin('deep-relay-suite'), relay, ca, 'AC4 the relay suite on the relay without the limits');
    expect([suite.status, suite.exit === 0], `the relay suite fails the relay without the limits: ${show(suite.checks, 800)}`).toEqual(['FAIL', false]);
    expect(suite.checks['closing']?.status, 'the closing check fails').toBe('FAIL');
    failsNaming(suite.checks['closing']?.failures ?? [], [/\brate\b/], 'the relay suite\'s flood case on the relay without the limits');
  }, TIMEOUT);
});
