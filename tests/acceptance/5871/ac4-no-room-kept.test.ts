import { describe, expect, it } from 'vitest';
import { TIMEOUT, show, useBuilds, useCertificate, useCleanup } from '../549/helpers.ts';
import { residentMiB, startRelay, useRelays } from '../281/helpers.ts';
import { MEMORY_SLACK, PLANTED, ROOMS } from './fixtures.ts';
import { AC, listedRoomsFailures, roomsOpenedAndClosed, useConns } from './helpers.ts';

const builds = useBuilds({ show: [], relay: true });
const certs = useCertificate();
useCleanup();
useRelays();
useConns();

async function afterRooms(planted?: string): Promise<{ start: number; end: number; failures: string[] }> {
  const relay = await startRelay(builds.relay(), certs(), planted ? { planted } : {});
  const start = residentMiB(relay.pid);
  const what = planted ? `the planted ${planted}` : 'the shipped relay';
  const opened = await roomsOpenedAndClosed(relay.host, certs().ca, what);
  expect(opened.failures, `${what}: ${ROOMS} rooms open by a find and a join, and close when their one connection leaves:\n  ${opened.failures.join('\n  ')}`).toEqual([]);
  const end = residentMiB(relay.pid);
  const failures: string[] = [];
  if (end > start * (1 + MEMORY_SLACK)) failures.push(`${what}: after ${ROOMS} rooms opened and closed its resident memory is ${end.toFixed(2)} MiB, more than 5% over its ${start.toFixed(2)} MiB after its first line`);
  failures.push(...await listedRoomsFailures(relay.host, certs().ca, opened.rooms, what));
  return { start, end, failures };
}

describe(`${AC[4]} the relay keeps nothing of a room once its last connection closes`, () => {
  it(`${AC[4]} after 1,000 rooms open and close the shipped relay's memory is within 5% of its start and it lists no room`, async () => {
    const r = await afterRooms();
    expect(r.failures, `${AC[4]} the shipped relay (${r.start.toFixed(2)} MiB at its first line, ${r.end.toFixed(2)} MiB after):\n  ${r.failures.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[4]} a planted relay that keeps closed rooms fails, naming the count`, async () => {
    const r = await afterRooms(PLANTED.keepsRooms);
    expect(r.failures.some((f) => new RegExp(`\\b[1-9]\\d* of ${ROOMS} closed rooms are still listed`).test(f)), `${AC[4]} the planted ${PLANTED.keepsRooms} fails, naming how many closed rooms it still lists: ${show(r.failures)}`).toBe(true);
  }, TIMEOUT);
});
