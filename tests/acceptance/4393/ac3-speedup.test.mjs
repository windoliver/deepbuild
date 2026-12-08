import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { judgeLimit } from '../../../scripts/benchmark.mjs';
import { CORES, ID, builtReleases, measured } from './helpers.mjs';

const TIMEOUT = 6 * 3_600_000;
const SHARE = 1 / 4;
const CAP_SLACK = 1.1;

describe(`${ID[3]} 10k-item scene3d build, #1436 chrome-fx@1 CPU interpreter checks and 10k-node graph layout speed up 4x on 8+ cores within the core cap`, () => {
  let failed;
  before(() => { failed = `failed=${Object.keys(builtReleases()).join(',')}`; }, { timeout: TIMEOUT });

  test(`${ID[3]} each stage's time at DEEP_THREADS = the machine's cores is at most a quarter of its time at DEEP_THREADS = 1, on 8 or more cores`, () => {
    if (CORES < 8) assert.fail(`INCONCLUSIVE: ${CORES} cores here, and the criterion is read on 8 or more`);
    const reading = measured(['stages', failed]);
    const missed = Object.entries(reading.stages).flatMap(([name, r]) => {
      if (r.blocked) return [`BLOCKED: ${name}: ${r.blocked}`];
      const v = judgeLimit({ limit: SHARE, runs: r.runs, fingerprint: reading.fingerprint, idle: r.idle });
      const shown = `${name}: time at ${CORES} threads ÷ time at 1 thread ${r.runs.map((x) => x.toFixed(3)).join(', ')} against ${SHARE}; ms ${JSON.stringify(r.raw)}`;
      console.log(`${v.status} ${shown}${v.reason ? `: ${v.reason}` : ''}`);
      return v.status === 'PASS' ? [] : [`${v.status}: ${shown}${v.reason ? `: ${v.reason}` : ''}`];
    });
    assert.deepEqual(missed, []);
  }, { timeout: TIMEOUT });

  test(`${ID[3]} at DEEP_THREADS = 4 no stage keeps more than 4 cores busy: its CPU time over its wall time stays within 4 x ${CAP_SLACK}`, () => {
    const reading = measured(['cap', failed]);
    console.log(JSON.stringify(reading.cap));
    const over = Object.entries(reading.cap).flatMap(([name, shares]) => (shares.blocked ? [`BLOCKED: ${name}: ${shares.blocked}`]
      : shares.filter((s) => !(s <= reading.threads * CAP_SLACK)).map((s) => `${name}: ${s.toFixed(2)} cores busy at DEEP_THREADS = ${reading.threads}`)));
    assert.deepEqual(over, []);
  }, { timeout: TIMEOUT });

  test(`${ID[3]} a planted pool that takes every core whatever DEEP_THREADS says (DEEP_THREADS_PLANT=ignores_core_cap) fails the core-cap test`, () => {
    if (CORES <= 6) assert.fail(`INCONCLUSIVE: ${CORES} cores here, too few for a pool on every core to show over 4 x ${CAP_SLACK}`);
    const reading = measured(['cap', 'plant=ignores_core_cap', failed]);
    console.log(JSON.stringify(reading.cap));
    const over = Object.values(reading.cap).filter(Array.isArray).flat().filter((s) => s > reading.threads * CAP_SLACK);
    assert.ok(over.length > 0, `the planted pool kept within ${reading.threads} cores in every run: ${JSON.stringify(reading.cap)}`);
  }, { timeout: TIMEOUT });
});
