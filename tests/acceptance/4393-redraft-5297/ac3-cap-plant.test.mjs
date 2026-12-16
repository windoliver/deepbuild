import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { CORES, ID } from '../4393/helpers.mjs';
import { measured } from '../4393-redraft-speed/timing.mjs';
import { PLANTED_BUILDS, PLANTED_TARGET, failedPlantedBuilds, unbuilt } from './planted.mjs';

const TIMEOUT = 6 * 3_600_000;
const CAP_SLACK = 1.1;

describe(`${ID[3]} 10k-item scene3d build and #1436 chrome-fx@1 CPU interpreter checks speed up 4x on 8+ cores within the core cap (redraft 5297)`, () => {
  let failed;
  before(() => {
    process.env.CARGO_TARGET_DIR = PLANTED_TARGET;
    failed = failedPlantedBuilds();
  }, { timeout: TIMEOUT });

  test(`${ID[3]} a planted pool that takes every core whatever DEEP_THREADS says (DEEP_THREADS_PLANT=ignores_core_cap) fails the core-cap test (redraft 5297)`, () => {
    if (CORES <= 6) assert.fail(`INCONCLUSIVE: ${CORES} cores here, too few for a pool on every core to show over 4 x ${CAP_SLACK}`);
    if (Object.keys(failed).length === PLANTED_BUILDS.length) assert.fail(unbuilt(failed).join('\n'));
    const reading = measured(['cap', 'plant=ignores_core_cap', `failed=${Object.keys(failed).join(',')}`]);
    console.log(JSON.stringify(reading.cap));
    const over = Object.values(reading.cap).filter(Array.isArray).flat().filter((s) => s > reading.threads * CAP_SLACK);
    const blocked = [...unbuilt(failed), ...Object.entries(reading.cap).filter(([name, r]) => r.blocked && !failed[name.split(' ')[0]]).map(([name, r]) => `BLOCKED: ${name}: ${r.blocked}`)];
    assert.ok(over.length > 0, blocked.length ? blocked.join('\n') : `the planted pool kept within ${reading.threads} cores in every run: ${JSON.stringify(reading.cap)}`);
  }, { timeout: TIMEOUT });
});
