import { describe, it } from 'vitest';
import { LOSS, RATE, RTT_MS, SEED, STEPS, WATCH, arenaPiece, tokenOf, walking } from './fixtures.ts';
import {
  AC, FULL, TIMEOUT, appCopy, failsNaming, liveHost, lossFailures, none, playedSnapshot, rowsOf, settledFailures, startShaper, useBuilds, useCertificate, useChildren,
  useClosers, useHostBuild, useHosts, useTemp, type Shaper,
} from './helpers.ts';

const hostBin = useHostBuild();
const builds = useBuilds({ show: [FULL] });
const certs = useCertificate();
const temp = useTemp();
const closing = useClosers();
useHosts();
useChildren();

const TOKEN = tokenOf(1);
const PLAYS = walking(0, 12_000);

async function shaped(planted?: 'client_replays_acked_inputs'): Promise<{ shaper: Shaper; failures: string[] }> {
  const at: { shaper?: Shaper } = {};
  const live = await liveHost({
    hostBin: hostBin(), show: builds.show(), certs: certs(), temp, closing, tokens: [TOKEN], piece: arenaPiece,
    front: async (target) => (at.shaper = await startShaper(target, certs(), { oneWayMs: RTT_MS / 2, loss: LOSS, seed: SEED, leadSteps: Math.ceil((RTT_MS * RATE) / 1000) })),
  });
  const what = `the app's copy behind the shaped link${planted ? ` (planted ${planted})` : ''}`;
  const copy = await appCopy(builds.show(), { evidence: temp(), piece: live.piece, host: live.host, ca: certs().ca, link: live.page(TOKEN, what), steps: STEPS, plays: PLAYS, watch: WATCH, ...(planted ? { planted } : {}) }, what);
  playedSnapshot(copy.reply, what);
  await live.h.ended();
  const shaper = at.shaper!;
  return { shaper, failures: settledFailures(rowsOf(copy.reply, what), [...shaper.drops.down, ...shaper.drops.up], live.h, PLAYS, what) };
}

describe(`${AC[4]} behind 80 ms round trip and 5% seeded loss the app's copy shows its own entries at once and lands on the host's positions within 2 snapshot intervals after every loss`, () => {
  it(`${AC[4]} at every step 11 or more after the last lost packet the app's copy shows the host's state, and its entries move its position on their own steps`, async () => {
    const { shaper, failures } = await shaped();
    none([...lossFailures(shaper, 'the shaped link'), ...failures], `${AC[4]}: the app's copy on the shaped link`);
  }, TIMEOUT);

  it(`${AC[4]} the app's copy under the planted client_replays_acked_inputs fails the same judgement, naming a settled step`, async () => {
    const { failures } = await shaped('client_replays_acked_inputs');
    failsNaming(failures, [/settled step \d+/], `${AC[4]}: the planted client_replays_acked_inputs`);
  }, TIMEOUT);
});
