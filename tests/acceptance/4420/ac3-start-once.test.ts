import { describe, expect, it } from 'vitest';
import { TIMEOUT, none, show, useCertificate } from '../549/helpers.ts';
import { client, freshMatch, startRelay, useClients, useRelayBins, useRelays, type Relay } from '../281/helpers.ts';
import { AC, closedNaming, pause, startedMatch } from './helpers.ts';

const bin = useRelayBins();
const certs = useCertificate();
useRelays();
useClients();

const STRAY_START_MS = 2_000;

async function secondStartFailures(relay: Relay, ca: string, what: string): Promise<string[]> {
  const match = freshMatch();
  const [stays, drops] = await startedMatch(relay, ca, match, 2, what);
  const failures: string[] = [];
  expect(await drops!.c.leave(10_000), `${what}: seat ${drops!.seat} leaves before any frame`).toBe(true);
  await stays!.c.control('closed', 10_000);
  if (!closedNaming(stays!.c, drops!.seat)) failures.push(`${what}: seat ${stays!.seat} was not told seat ${drops!.seat} closed: ${show(stays!.c.controls, 300)}`);
  const late = await client(relay.host, ca);
  late.say({ join: { match, players: 2, open: false } });
  const answer = await late.control(['refused', 'joined'], 30_000);
  await pause(STRAY_START_MS);
  if (!answer) failures.push(`${what}: a new connection's join to match ${match} after its start got no answer`);
  else if ('joined' in answer) failures.push(`${what}: a new connection joined match ${match} after its start, before any frame: ${show(answer, 200)}`);
  else if (answer['refused'] !== 'started') failures.push(`${what}: a new connection's join after the start was answered ${show(answer, 200)}, not refused "started"`);
  if (late.controls.some((m) => 'start' in m)) failures.push(`${what}: the new connection was sent a start`);
  const starts = stays!.c.controls.filter((m) => 'start' in m).length;
  if (starts !== 1) failures.push(`${what}: seat ${stays!.seat} was sent start ${starts} times, not once`);
  return failures;
}

describe(`${AC[3]} a match that broadcast start takes no join and sends no second start, even when a seat drops before any frame`, () => {
  it(`${AC[3]} on the shipped relay, after a two-seat match starts and seat 1 leaves before any binary frame, a new connection's join is refused "started" and seat 0 hears start exactly once`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs());
    none(await secondStartFailures(relay, certs().ca, 'the shipped relay'), 'the shipped relay starts a match once');
  }, TIMEOUT);

  it(`${AC[3]} a planted relay that reads "running" from the first forwarded frame instead of the start (deep-relay --planted joins_after_start_before_frame) seats the new connection, sends a second start and fails`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs(), { planted: 'joins_after_start_before_frame' });
    const failures = await secondStartFailures(relay, certs().ca, 'the planted relay joins_after_start_before_frame');
    expect(failures.some((f) => /sent start 2 times/.test(f)), `the planted relay's second start is caught:\n  ${failures.join('\n  ')}`).toBe(true);
  }, TIMEOUT);
});
