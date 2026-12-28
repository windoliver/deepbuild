import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { BINARIES, CORES, ID, granted, tail } from '../4393/helpers.mjs';
import { judged, measured } from './timing.mjs';

const TIMEOUT = 6 * 3_600_000;
const SHARE = 1 / 4;
const CAP_SLACK = 1.1;
const TIMED_BINARIES = ['deep-show', 'deep-replica'];

function failedReleaseBuilds() {
  return BINARIES.filter(([name]) => TIMED_BINARIES.includes(name)).flatMap(([name, args]) => {
    const run = granted('build', ['cargo', 'build', '--locked', '--release', ...args]);
    if (run.status !== 0) console.log(`BLOCKED ${name}: cargo build --locked --release ${args.join(' ')} exited ${run.status}: ${tail(run.stderr)}`);
    return run.status === 0 ? [] : [name];
  });
}

const blockedStages = (stages) => Object.entries(stages).filter(([, r]) => r.blocked).map(([name, r]) => `BLOCKED: ${name}: ${r.blocked}`);

describe(`${ID[3]} 10k-item scene3d build and #1436 chrome-fx@1 CPU interpreter checks speed up 4x on 8+ cores within the core cap`, () => {
  let failed;
  before(() => { failed = `failed=${failedReleaseBuilds().join(',')}`; }, { timeout: TIMEOUT });

  test(`${ID[3]} each stage's time at DEEP_THREADS = the machine's cores is at most a quarter of its time at DEEP_THREADS = 1, on 8 or more cores`, () => {
    if (CORES < 8) assert.fail(`INCONCLUSIVE: ${CORES} cores here, and the criterion is read on 8 or more`);
    const reading = measured(['stages', failed]);
    const missed = Object.entries(reading.stages).flatMap(([name, r]) => (r.blocked ? [`BLOCKED: ${name}: ${r.blocked}`]
      : judged(`${name}: time at ${CORES} threads ÷ time at 1 thread (ms ${JSON.stringify(r.raw)})`, r, reading.fingerprint, SHARE)));
    assert.deepEqual(missed, []);
  }, { timeout: TIMEOUT });

  test(`${ID[3]} a pool held to one thread whatever DEEP_THREADS says, read as each stage at DEEP_THREADS = 1 timed against itself, misses the 4x in all five runs`, () => {
    const reading = measured(['stages', 'against=1', failed]);
    console.log(JSON.stringify(reading.stages));
    assert.deepEqual(blockedStages(reading.stages), []);
    const within = Object.entries(reading.stages).filter(([, r]) => !r.runs.every((x) => x > SHARE)).map(([name, r]) => `${name}: ${r.runs.join(', ')}`);
    assert.deepEqual(within, [], 'a stage timed against itself read at or under a quarter, so the speed test could pass a program with no speedup');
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
