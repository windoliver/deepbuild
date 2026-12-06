import { describe, it } from 'vitest';
import { LOSS, RTT_MS, SETTLE, SNAPSHOT_RATE } from './fixtures.ts';
import { AC, FULL, LOSSY_STEPS, TIMEOUT, lossyPeers, none, predictionFailures, serveLossy, useBuilds, useChildren, useTemp } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();

describe(`${AC[2]} client prediction and server reconciliation under ${RTT_MS} ms RTT and ${LOSS * 100}% seeded loss`, () => {
  it(`${AC[2]} over ${LOSSY_STEPS} steps at snapshot_rate ${SNAPSHOT_RATE}, each walking player's input moves its shown position on the input step, and its shown position equals the server's exactly at every step ${SETTLE} or more steps after the last dropped packet`, async () => {
    const s = await serveLossy(builds.show(), temp(), 'AC2 lossy match');
    none(predictionFailures(s, lossyPeers(), LOSSY_STEPS, LOSS, 'AC2'), 'prediction shows inputs at once and reconciles to the server after every drop');
  }, TIMEOUT);
});
