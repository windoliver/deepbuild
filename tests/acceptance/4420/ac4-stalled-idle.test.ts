import { describe, expect, it } from 'vitest';
import { TIMEOUT, none, show, useCertificate } from '../549/helpers.ts';
import {
  DEFAULT_FRAMES_PER_S, DEFAULT_FRAME_BYTES, freshMatch, inconclusive, overLoad, pace, relayFrameOfBytes, residentMiB, startRelay, useClients, useRelayBins, useRelays,
  type Relay,
} from '../281/helpers.ts';
import type { JsonObject } from '../309/helpers.ts';
import { AC, closedNaming, cpuSecondsOf, pause, startedMatch, type Seat } from './helpers.ts';

const bin = useRelayBins();
const certs = useCertificate();
useRelays();
useClients();

const MEMORY_MIB = 64;
const STALLED_CLOSED_MS = 10_000;
const SAMPLE_MS = 100;
const IDLE_CONNECTIONS = 50;
const SETTLE_MS = 2_000;
const IDLE_WINDOW_MS = 30_000;
const IDLE_CPU_PERCENT = 0.1;

async function stalledReaderFailures(relay: Relay, ca: string, what: string): Promise<{ failures: string[]; peak: number }> {
  const match = freshMatch();
  const [sender, stalled] = await startedMatch(relay, ca, match, 2, what, { keepFrames: false });
  const limits = sender!.c.hello['limits'] as JsonObject | undefined;
  const frameBytes = typeof limits?.['frame_bytes'] === 'number' ? limits['frame_bytes'] : DEFAULT_FRAME_BYTES;
  const perSecond = Math.floor((typeof limits?.['frames_per_s'] === 'number' ? limits['frames_per_s'] : DEFAULT_FRAMES_PER_S) * 0.85);
  const frame = relayFrameOfBytes(match, sender!.seat, 0, frameBytes);
  const memory = [residentMiB(relay.pid)];
  let last = 0;
  stalled!.c.stopReading();
  const started = performance.now();
  const told = (): boolean => closedNaming(sender!.c, stalled!.seat) !== undefined;
  const sent = await pace(perSecond, () => { sender!.c.send(frame); }, () => {
    const now = performance.now();
    if (now >= last + SAMPLE_MS) { last = now; memory.push(residentMiB(relay.pid)); }
    return told() || sender!.c.ended() || now - started > STALLED_CLOSED_MS || Math.max(...memory) >= MEMORY_MIB;
  });
  await sender!.c.control('closed', 1_000);
  memory.push(residentMiB(relay.pid));
  const peak = Math.max(...memory);
  const failures: string[] = [];
  const closed = closedNaming(sender!.c, stalled!.seat);
  if (!closed) failures.push(`${what}: after ${sent} frames of ${frameBytes} B at ${perSecond} a second over ${((performance.now() - started) / 1000).toFixed(1)} s, the sender was told no closed for seat ${stalled!.seat}, which stopped reading; heard ${show(sender!.c.controls, 300)}`);
  if (peak >= MEMORY_MIB) failures.push(`${what}: the relay's resident memory reached ${peak.toFixed(1)} MiB with a seat that stopped reading, not under ${MEMORY_MIB} MiB`);
  if (sender!.c.ended()) failures.push(`${what}: the relay closed the sender, which kept within the hello's limits`);
  stalled!.c.readAgain();
  if (closed && !(await stalled!.c.end(30_000))) failures.push(`${what}: the seat that stopped reading still holds its connection once it reads again`);
  return { failures, peak };
}

async function idleCpuPercent(relay: Relay, ca: string, what: string): Promise<{ percent: number; seconds: number; open: number }> {
  const seats: Seat[] = [];
  for (let m = 0; m < IDLE_CONNECTIONS / 2; m++) seats.push(...await startedMatch(relay, ca, freshMatch(), 2, what));
  await pause(SETTLE_MS);
  const before = cpuSecondsOf(relay.pid);
  await pause(IDLE_WINDOW_MS);
  const seconds = cpuSecondsOf(relay.pid) - before;
  const open = seats.filter((s) => !s.c.ended()).length;
  return { percent: (seconds / (IDLE_WINDOW_MS / 1000)) * 100, seconds, open };
}

describe(`${AC[4]} a stalled reader is closed once its bounded outbox fills, and idle connections cost no CPU`, () => {
  it(`${AC[4]} on the shipped relay, a seat that stops reading while its peer sends at 85% of the hello's limits is closed within 10 s, its peer is told, the sender stays, and the relay's resident memory stays under 64 MiB`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs());
    const { failures, peak } = await stalledReaderFailures(relay, certs().ca, 'the shipped relay');
    console.log(`${AC[4]} the shipped relay's peak resident memory with a stalled reader: ${peak.toFixed(1)} MiB`);
    none(failures, 'the shipped relay bounds a stalled reader');
  }, TIMEOUT);

  it(`${AC[4]} a planted relay whose outbox to a seat has no bound (deep-relay --planted unbounded_outbox) keeps the stalled seat while its memory grows, and fails`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs(), { planted: 'unbounded_outbox' });
    const { failures } = await stalledReaderFailures(relay, certs().ca, 'the planted relay unbounded_outbox');
    expect(failures.some((f) => /resident memory reached/.test(f)), `the planted relay's growing memory is caught:\n  ${failures.join('\n  ')}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[4]} on the shipped relay, 50 joined connections idle for 30 s cost it under 0.1% of one CPU, all 50 still open`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs());
    const idle = await idleCpuPercent(relay, certs().ca, 'the shipped relay');
    console.log(`${AC[4]} the shipped relay's CPU with ${IDLE_CONNECTIONS} idle connections: ${idle.seconds.toFixed(3)} s over ${IDLE_WINDOW_MS / 1000} s = ${idle.percent.toFixed(3)}%`);
    const failures: string[] = [];
    if (idle.open !== IDLE_CONNECTIONS) failures.push(`the shipped relay closed ${IDLE_CONNECTIONS - idle.open} of ${IDLE_CONNECTIONS} idle joined connections`);
    if (idle.percent >= IDLE_CPU_PERCENT) {
      const load = overLoad();
      if (load && failures.length === 0) inconclusive(`the shipped relay used ${idle.percent.toFixed(3)}% CPU with ${IDLE_CONNECTIONS} idle connections, with ${load}`);
      failures.push(`the shipped relay used ${idle.seconds.toFixed(3)} s of CPU over ${IDLE_WINDOW_MS / 1000} s with ${IDLE_CONNECTIONS} idle connections, ${idle.percent.toFixed(3)}%, not under ${IDLE_CPU_PERCENT}%`);
    }
    none(failures, 'the shipped relay idles');
  }, TIMEOUT);

  it(`${AC[4]} a planted relay that wakes every 2 ms for each idle connection (deep-relay --planted busy_poll) uses 0.1% of one CPU or more with 50 idle connections, and fails`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs(), { planted: 'busy_poll' });
    const idle = await idleCpuPercent(relay, certs().ca, 'the planted relay busy_poll');
    console.log(`${AC[4]} the planted relay busy_poll's CPU with ${IDLE_CONNECTIONS} idle connections: ${idle.percent.toFixed(3)}%`);
    expect(idle.percent, `the planted relay busy_poll's idle CPU is caught over the ${IDLE_CPU_PERCENT}% bound`).toBeGreaterThanOrEqual(IDLE_CPU_PERCENT);
  }, TIMEOUT);
});
