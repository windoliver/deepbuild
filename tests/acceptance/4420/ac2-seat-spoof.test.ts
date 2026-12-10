import { describe, expect, it } from 'vitest';
import { TIMEOUT, none, show, useCertificate } from '../549/helpers.ts';
import { freshMatch, relayFrame, startRelay, useClients, useRelayBins, useRelays, type Relay } from '../281/helpers.ts';
import { AC, closedNaming, startedMatch, type Seat } from './helpers.ts';

const bin = useRelayBins();
const certs = useCertificate();
useRelays();
useClients();

const SPOOF_ENTRY = Buffer.from('spoofed-input-4420');
const OWN_ENTRY = Buffer.from('own-input-4420');
const SETTLE_MS = 10_000;

async function settledOn(peer: Seat, sender: number): Promise<boolean> {
  const until = performance.now() + SETTLE_MS;
  while (performance.now() < until) {
    if (peer.c.frames.some((f) => f[16] === sender && f.includes(OWN_ENTRY)) || closedNaming(peer.c, sender)) return true;
    await peer.c.frame(250);
  }
  return false;
}

async function spoofReachedFailures(relay: Relay, ca: string, what: string): Promise<string[]> {
  const match = freshMatch();
  const [spoofer, victim, third] = await startedMatch(relay, ca, match, 3, what);
  spoofer!.c.send(relayFrame(match, victim!.seat, 0, [SPOOF_ENTRY]));
  spoofer!.c.send(relayFrame(match, spoofer!.seat, 0, [OWN_ENTRY]));
  const failures: string[] = [];
  for (const peer of [victim!, third!]) {
    const who = `seat ${peer.seat}`;
    if (!(await settledOn(peer, spoofer!.seat))) failures.push(`${what}: within ${SETTLE_MS / 1000} s ${who} got neither seat ${spoofer!.seat}'s own frame nor a closed naming seat ${spoofer!.seat}; heard ${show(peer.c.controls, 300)}`);
    const reached = peer.c.frames.filter((f) => f[16] !== spoofer!.seat || f.includes(SPOOF_ENTRY));
    if (reached.length > 0) failures.push(`${what}: ${who} received ${reached.reduce((n, f) => n + f.length, 0)} bytes of a frame stamped player ${reached[0]![16]} that seat ${spoofer!.seat} sent`);
    const closed = closedNaming(peer.c, spoofer!.seat);
    if (closed && closed['reason'] !== 'spoof') failures.push(`${what}: ${who} was told ${show(closed, 200)}, not reason "spoof"`);
  }
  return failures;
}

describe(`${AC[2]} a frame whose player byte is not its sender's seat reaches no other peer`, () => {
  it(`${AC[2]} on the shipped relay, seat 0 of a started three-seat match sending a frame stamped player 1 delivers zero bytes of it to seats 1 and 2, and either its own next frame arrives or the match is told it closed as spoof`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs());
    none(await spoofReachedFailures(relay, certs().ca, 'the shipped relay'), 'the shipped relay forwards no spoofed frame');
  }, TIMEOUT);

  it(`${AC[2]} a planted relay that skips the frame[16] == sender check (deep-relay --planted skips_seat_check) delivers the spoofed frame and fails`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs(), { planted: 'skips_seat_check' });
    const failures = await spoofReachedFailures(relay, certs().ca, 'the planted relay skips_seat_check');
    expect(failures.some((f) => /bytes of a frame stamped player/.test(f)), `the planted relay's spoofed frame is caught:\n  ${failures.join('\n  ')}`).toBe(true);
  }, TIMEOUT);
});
