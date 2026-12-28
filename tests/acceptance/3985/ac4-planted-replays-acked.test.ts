import { describe, it } from 'vitest';
import { LOSS } from './fixtures.ts';
import { AC, FULL, LOSSY_STEPS, TIMEOUT, failsNaming, lossyPeers, none, predictionFailures, serveLossy, useBuilds, useChildren, useTemp } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();

describe(`${AC[4]} a client that replays acknowledged inputs fails criterion 2`, () => {
  it(`${AC[4]} the shipped client passes criterion 2's judgement, and the planted client_replays_acked_inputs fails it on position convergence`, async () => {
    const shipped = await serveLossy(builds.show(), temp(), 'AC4 shipped client');
    none(predictionFailures(shipped, lossyPeers(), LOSSY_STEPS, LOSS, 'AC4 shipped'), 'the shipped client reconciles to the server');
    const planted = await serveLossy(builds.show(), temp(), 'AC4 planted client', 'client_replays_acked_inputs');
    failsNaming(predictionFailures(planted, lossyPeers(), LOSSY_STEPS, LOSS, 'AC4 planted'), [/position at step \d+ is/, /not the server's/, /position convergence/], 'the planted client that replays acknowledged inputs');
  }, TIMEOUT);
});
