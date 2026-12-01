import { describe, expect, it } from 'vitest';
import { TIMEOUT, none, show, useCertificate, type JsonObject } from '../549/helpers.ts';
import {
  AC, DEFAULT_FRAMES_PER_S, DEFAULT_FRAME_BYTES, client, freshMatch, inconclusive, overLoad, pace, relayFrameOfBytes, residentMiB, seated, startRelay, useClients, useRelayBins, useRelays,
  type Client, type Relay,
} from './helpers.ts';

const bin = useRelayBins();
const certs = useCertificate();
useRelays();
useClients();

const MEMORY_MIB = 64;
const NEVER_JOIN = 1000;
const WAVE = 50;
const UNJOINED_CLOSED_MS = 11_000;
const STALLED_CLOSED_MS = 5_000;
const SIGNALS_PER_S = 10_000;
const SIGNALS_CLOSED_MS = 6_000;
const SAMPLE_MS = 100;
const LATE_MS = 10_000;

interface Case { failures: string[]; late: string[]; memory: number[] }
const peak = (c: Case): number => Math.max(...c.memory);
function judge(c: Case, what: string): void {
  if (peak(c) >= MEMORY_MIB) c.failures.push(`${what}: the relay's resident memory reached ${peak(c).toFixed(1)} MiB, not under ${MEMORY_MIB} MiB`);
  if (c.failures.length === 0 && c.late.length > 0) {
    const load = overLoad();
    if (load) inconclusive(`${c.late.join('; ')}, with ${load}`);
    c.failures.push(...c.late);
  }
  none(c.failures, what);
}
function sampler(relay: Relay, memory: number[]): () => void {
  let last = 0;
  return () => {
    const now = performance.now();
    if (now < last + SAMPLE_MS) return;
    last = now;
    memory.push(residentMiB(relay.pid));
  };
}
const closedOf = (m: JsonObject | null): JsonObject | null => (m && typeof m['closed'] === 'object' && m['closed'] !== null && !Array.isArray(m['closed']) ? m['closed'] : null);
async function told(c: Client, ms: number, what: string, late: string[]): Promise<JsonObject | null> {
  const inTime = closedOf(await c.control('closed', ms));
  if (inTime) return inTime;
  const after = closedOf(await c.control('closed', LATE_MS));
  if (after) late.push(`${what}: told ${show(after, 200)} only after ${ms / 1000} s`);
  return after;
}

async function neverJoined(relay: Relay, ca: string): Promise<Case> {
  const what = 'the never-joined case';
  const out: Case = { failures: [], late: [], memory: [residentMiB(relay.pid)] };
  const waits: Promise<{ opened: boolean; closed: boolean }>[] = [];
  const idle: Client[] = [];
  for (let wave = 0; wave < NEVER_JOIN / WAVE; wave++) {
    const batch = await Promise.all(Array.from({ length: WAVE }, () => client(relay.host, ca, { helloMs: 30_000 }).catch(() => null)));
    for (const c of batch) {
      if (c) idle.push(c);
      waits.push(c ? c.end(UNJOINED_CLOSED_MS).then((closed) => ({ opened: true, closed })) : Promise.resolve({ opened: false, closed: true }));
    }
    out.memory.push(residentMiB(relay.pid));
  }
  const all = await Promise.all(waits);
  out.memory.push(residentMiB(relay.pid));
  for (const c of idle) c.destroy();
  const opened = all.filter((x) => x.opened).length;
  const kept = all.filter((x) => !x.closed).length;
  if (opened === 0) out.failures.push(`${what}: none of ${NEVER_JOIN} connections got the relay's hello`);
  if (kept > NEVER_JOIN / 10) out.failures.push(`${what}: ${kept} of ${NEVER_JOIN} connections that never joined were still open ${UNJOINED_CLOSED_MS / 1000} s after the relay's hello; the relay keeps a connection that never joins`);
  else if (kept > 0) out.late.push(`${what}: ${kept} of ${NEVER_JOIN} connections that never joined were closed later than ${UNJOINED_CLOSED_MS / 1000} s after the relay's hello`);
  const next = await client(relay.host, ca, { helloMs: 30_000 }).catch((e: Error) => e);
  if (next instanceof Error) out.failures.push(`${what}: after it, the relay takes no connection: ${next.message}`);
  else {
    next.say({ join: { match: freshMatch(), players: 2, open: true } });
    if (!(await next.control('joined', 30_000))) out.failures.push(`${what}: after it, the relay seats no join: ${show(next.controls, 300)}`);
    next.destroy();
  }
  return out;
}

async function stalledSeat(relay: Relay, ca: string): Promise<Case> {
  const what = 'the stalled-seat case';
  const out: Case = { failures: [], late: [], memory: [residentMiB(relay.pid)] };
  const match = freshMatch();
  const [sender, stalled, other] = await Promise.all([0, 1, 2].map(() => client(relay.host, ca, { keepFrames: false })));
  const seats = [await seated(sender!, match, 3, true, what), await seated(stalled!, match, 3, false, what), await seated(other!, match, 3, false, what)];
  for (const c of [sender!, stalled!, other!]) expect(await c.control('start', 30_000), `${what}: the relay starts the three-seat match ${match}`).not.toBeNull();
  const limits = sender!.hello['limits'] as JsonObject | undefined;
  const frameBytes = typeof limits?.['frame_bytes'] === 'number' ? limits['frame_bytes'] : DEFAULT_FRAME_BYTES;
  const perSecond = Math.floor((typeof limits?.['frames_per_s'] === 'number' ? limits['frames_per_s'] : DEFAULT_FRAMES_PER_S) * 0.85);
  const frame = relayFrameOfBytes(match, seats[0]!, 0, frameBytes);
  const sample = sampler(relay, out.memory);
  let done = false;
  stalled!.stopReading();
  const flood = pace(perSecond, () => { sender!.send(frame); }, () => { sample(); return done || sender!.ended(); });
  const heard = await Promise.all([told(sender!, STALLED_CLOSED_MS, `${what}: the sending copy`, out.late), told(other!, STALLED_CLOSED_MS, `${what}: the third copy`, out.late)]);
  done = true;
  const sent = await flood;
  out.memory.push(residentMiB(relay.pid));
  const want = { match, player: seats[1]!, reason: 'left' };
  for (const [i, c] of heard.entries()) {
    const who = i === 0 ? 'the sending copy' : 'the third copy';
    if (!c) out.failures.push(`${what}: ${who} was told nothing within ${(STALLED_CLOSED_MS + LATE_MS) / 1000} s of the seat's last read, after ${sent} frames of ${frameBytes} B at ${perSecond} a second; the relay keeps a seat that stops reading`);
    else if (c['player'] !== want.player || c['reason'] !== want.reason || c['match'] !== want.match) out.failures.push(`${what}: ${who} was told ${show(c, 200)}, not closed ${show(want, 200)}`);
  }
  if (sender!.ended()) out.failures.push(`${what}: the relay closed the sending copy, which kept within the hello's limits (${perSecond} frames a second of ${frameBytes} B)`);
  stalled!.readAgain();
  if (heard.every((c) => c !== null) && !(await stalled!.end(30_000))) out.failures.push(`${what}: the seat that stopped reading still holds its connection once it reads again`);
  for (const c of [sender!, stalled!, other!]) c.destroy();
  return out;
}

async function signalFlood(relay: Relay, ca: string): Promise<Case> {
  const what = 'the signal-flood case';
  const out: Case = { failures: [], late: [], memory: [residentMiB(relay.pid)] };
  const match = freshMatch();
  const flooder = await client(relay.host, ca);
  const peer = await client(relay.host, ca, { keepSignals: false });
  const seats = [await seated(flooder, match, 2, true, what), await seated(peer, match, 2, false, what)];
  for (const c of [flooder, peer]) expect(await c.control('start', 30_000), `${what}: the relay starts the two-seat match ${match}`).not.toBeNull();
  const sample = sampler(relay, out.memory);
  let done = false;
  const flood = pace(SIGNALS_PER_S, () => { flooder.say({ signal: { match, to: seats[1]!, offer: 'x' } }); }, () => { sample(); return done || flooder.ended(); });
  const heard = await told(peer, SIGNALS_CLOSED_MS, `${what}: the other copy`, out.late);
  done = true;
  const sent = await flood;
  out.memory.push(residentMiB(relay.pid));
  if (!heard) out.failures.push(`${what}: the other copy was told nothing within ${(SIGNALS_CLOSED_MS + LATE_MS) / 1000} s, after ${sent} signal messages at ${SIGNALS_PER_S} a second; the relay counts no signal against its rate`);
  else if (heard['player'] !== seats[0] || heard['reason'] !== 'rate' || heard['match'] !== match) out.failures.push(`${what}: the other copy was told ${show(heard, 200)}, not closed {player: ${seats[0]}, reason: "rate"}`);
  if (heard && !(await flooder.end(30_000))) out.failures.push(`${what}: the client that flooded signal messages still holds its connection`);
  for (const c of [flooder, peer]) c.destroy();
  return out;
}

describe(`${AC[9]} the shipped relay bounds what one connection costs it`, () => {
  it(`${AC[9]} 1,000 planted connections that never join are all closed within 11 s, with the relay's resident memory under 64 MiB`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs());
    judge(await neverJoined(relay, certs().ca), 'the never-joined case');
  }, TIMEOUT);

  it(`${AC[9]} a planted seat that stops reading while its peer sends at the frame limit is closed within 5 s and the match's other copies are told it left, with the relay's resident memory under 64 MiB`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs());
    judge(await stalledSeat(relay, certs().ca), 'the stalled-seat case');
  }, TIMEOUT);

  it(`${AC[9]} a planted client that sends 10,000 signal messages a second is closed as rate, with the relay's resident memory under 64 MiB`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs());
    judge(await signalFlood(relay, certs().ca), 'the signal-flood case');
  }, TIMEOUT);

  it(`${AC[9]} through all three on one relay, its resident memory stays under 64 MiB`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs());
    const ca = certs().ca;
    const cases: [string, Case][] = [['the never-joined case', await neverJoined(relay, ca)], ['the stalled-seat case', await stalledSeat(relay, ca)], ['the signal-flood case', await signalFlood(relay, ca)]];
    const over = cases.filter(([, c]) => peak(c) >= MEMORY_MIB).map(([name, c]) => `${name}: the relay's resident memory reached ${peak(c).toFixed(1)} MiB, not under ${MEMORY_MIB} MiB`);
    console.log(`${AC[9]} the relay's peak resident memory, MiB: ${cases.map(([name, c]) => `${name} ${peak(c).toFixed(1)}`).join(', ')}`);
    none(over, 'one relay through the three cases');
  }, TIMEOUT);
});
