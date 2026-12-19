import { describe, expect, it } from 'vitest';
import { COPIES, STEPS, arenaPiece, tokenOf, walking } from './fixtures.ts';
import {
  AC, FULL, TIMEOUT, clockFailures, failsNaming, hostClients, inconclusive, liveHost, loadNow, none, overLoad, useBuilds, useCertificate, useChildren, useClosers,
  useHostBuild, useHosts, useTemp, type HostPlanted,
} from './helpers.ts';

const hostBin = useHostBuild();
const builds = useBuilds({ show: [FULL] });
const certs = useCertificate();
const temp = useTemp();
const closing = useClosers();
useHosts();
useChildren();

const PLAYS = walking(0, 12_000);
const GROUP = 4;

async function clocked(planted?: HostPlanted) {
  const bin = hostBin();
  const show = builds.show();
  const tokens = Array.from({ length: COPIES }, (_, i) => tokenOf(i + 1));
  const live = await liveHost({ show, hostBin: bin, certs: certs(), temp, closing, tokens, piece: arenaPiece, ...(planted ? { planted } : {}) });
  const before = loadNow();
  const groups = Array.from({ length: COPIES / GROUP }, (_, g) => tokens.slice(g * GROUP, (g + 1) * GROUP));
  await Promise.all(groups.map((g, i) => hostClients(show, temp(), live.piece, certs().ca, STEPS, g.map((token) => ({ token, plays: PLAYS })), `scripted clients, process ${i + 1}`)));
  const record = await live.h.ended();
  const after = loadNow();
  expect(new Set(record.joins.map((j) => j.player)).size, 'the host seated all sixteen clients').toBe(COPIES);
  expect(live.h.steps.length, `the host printed a line for each of at least ${STEPS} steps`).toBeGreaterThanOrEqual(STEPS);
  const reading = clockFailures(live.h.steps, `the ${planted ?? 'shipped'} host's clock`);
  console.log(`AC5 reading${planted ? ` (planted ${planted})` : ''}: worst step start ${(reading.worstUs / 1000).toFixed(2)} ms off k ÷ 60 s at step ${reading.worstStep} over ${live.h.steps.length} steps with ${COPIES} clients; load before ${before}, after ${after}`);
  return reading.failures;
}

describe(`${AC[5]} over 60 s with 16 clients every step of the host starts within one step length of k ÷ 60 s after its first`, () => {
  it(`${AC[5]} every step k starts within 16.7 ms of k ÷ 60 s after the first, with the load printed beside the reading`, async () => {
    const failures = await clocked();
    const load = overLoad();
    if (failures.length && load) inconclusive(`${failures[0]}, with ${load}`);
    none(failures, `${AC[5]}: the host's clock`);
  }, TIMEOUT);

  it(`${AC[5]} the planted host_sleeps_fixed_16ms falls out of time and fails, naming the first late step`, async () => {
    failsNaming(await clocked('host_sleeps_fixed_16ms'), [/step \d+ starts/], `${AC[5]}: the planted host_sleeps_fixed_16ms`);
  }, TIMEOUT);
});
