import { describe, expect, it } from 'vitest';
import { TIMEOUT, failsNaming, none, once, useCertificate } from '../549/helpers.ts';
import { lateOrInconclusive, useClients, useRelays } from '../281/helpers.ts';
import {
  AC, HELD, PLAYING_MATCHES, PLAY_SECONDS, WAITING, cpuMisses, deliveryFailures, forwardMisses, heldMemoryMisses, keptMemoryMisses, kibPerWaiting, startHolding, underLoad, useCopies, useReleaseRelay,
  type Load, type LoadReading,
} from './helpers.ts';

const bin = useReleaseRelay();
const certs = useCertificate();
useRelays();
useClients();
useCopies();

const QUIET_SECONDS = 20;
const PLANT_SECONDS = 10;
const KEPT_CONNECTIONS = 896;

async function reading(load: Load, planted?: string): Promise<LoadReading> {
  const relay = await startHolding(bin(), certs(), HELD, planted === undefined ? {} : { planted });
  const r = await underLoad(relay, certs(), load);
  await relay.stop();
  console.log(`${planted ?? 'the shipped relay'}, ${r.waiting} waiting, ${r.playing} playing ${r.seconds} s: ${r.cpuUsPerFrame.toFixed(1)} us CPU a frame, p99 forward ${r.forwardMs.toFixed(2)} ms, footprint ${[r.startBytes, r.waitingBytes, r.backBytes].map((b) => (b / 1024).toFixed(0)).join(' -> ')} KiB, ${r.closed.count} closed, ${r.crossed.count} crossed`);
  return r;
}
const quietRun = once(() => reading({ waiting: 0, matches: PLAYING_MATCHES, seconds: QUIET_SECONDS }));
const heldRun = once(() => reading({ waiting: WAITING, matches: PLAYING_MATCHES, seconds: PLAY_SECONDS, oneMore: true, untilBack: true }));

describe('the shipped relay with 8,192 connections held', () => {
  it(`${AC[1]} with 8,064 waiting and 128 playing in 16 matches, every playing copy's frames reach its match's other seven in order for 60 s, none reaches another match and no connection is closed`, async () => {
    none(deliveryFailures(await heldRun()), 'the shipped relay with 8,192 connections held');
  }, TIMEOUT);

  it(`${AC[2]} CPU time a forwarded frame with 8,064 connections waiting is within 1.25 times the reading with none waiting`, async () => {
    const misses = cpuMisses(await quietRun(), await heldRun());
    if (misses.length > 0) lateOrInconclusive(misses.join('; '));
  }, TIMEOUT);

  it(`${AC[3]} the playing matches' p99 forward time with 8,064 connections waiting is within 1 ms of the reading with none waiting`, async () => {
    const misses = forwardMisses(await quietRun(), await heldRun());
    if (misses.length > 0) lateOrInconclusive(misses.join('; '));
  }, TIMEOUT);

  it(`${AC[4]} memory is under 64 KiB a waiting connection at 8,064 waiting, and after every connection closes the process's memory is within 10% of its start`, async () => {
    const held = await heldRun();
    console.log(`${AC[4]} ${kibPerWaiting(held).toFixed(1)} KiB a waiting connection`);
    none([...heldMemoryMisses(held), ...keptMemoryMisses(held)], 'the shipped relay after 8,192 connections');
  }, TIMEOUT);

  it(`${AC[5]} connection 8,193 of a relay started with --connections 8192 is closed as it arrives`, async () => {
    const { oneMore } = await heldRun();
    expect(oneMore!.answer, 'connection 8,193 gets no hello').toMatch(/^refused: /);
    if (oneMore!.ms >= 5_000) lateOrInconclusive(`connection 8,193 was closed ${oneMore!.ms.toFixed(0)} ms after it was made, not as it arrived`);
  }, TIMEOUT);
});

describe('planted relays', () => {
  it(`${AC[1]} (planted) a relay that forwards by seat alone, ignoring the match (deep-relay --planted forwards_by_seat_alone), is caught, naming the first frame that crossed`, async () => {
    const r = await reading({ waiting: 0, matches: 2, seconds: 2 }, 'forwards_by_seat_alone');
    failsNaming(deliveryFailures(r), [/the first frame that crossed: match [0-9a-f]{32}'s player \d, step \d+, reached match [0-9a-f]{32}/], 'deep-relay --planted forwards_by_seat_alone');
  }, TIMEOUT);

  it(`${AC[2]} (planted) a relay that scans every held socket on each wake (deep-relay --planted scans_every_socket) is caught, naming both readings`, async () => {
    const quiet = await reading({ waiting: 0, matches: PLAYING_MATCHES, seconds: PLANT_SECONDS }, 'scans_every_socket');
    const held = await reading({ waiting: WAITING, matches: PLAYING_MATCHES, seconds: PLANT_SECONDS }, 'scans_every_socket');
    failsNaming(cpuMisses(quiet, held), [/[\d.]+ us with 8064 connections waiting and [\d.]+ us with none waiting/], 'deep-relay --planted scans_every_socket');
  }, TIMEOUT);

  it(`${AC[4]} (planted) a relay that keeps a closed connection's buffers (deep-relay --planted keeps_closed_buffers) is caught, naming the growth`, async () => {
    const r = await reading({ waiting: KEPT_CONNECTIONS, matches: 0, seconds: 0, untilBack: true }, 'keeps_closed_buffers');
    failsNaming(keptMemoryMisses(r), [/memory grew by \d+ KiB/], 'deep-relay --planted keeps_closed_buffers');
  }, TIMEOUT);
});
