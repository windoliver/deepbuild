import assert from 'node:assert/strict';
import test from 'node:test';
import { references } from '../../../scripts/benchmark.mjs';
import { judgeBuildSpeedup } from './helpers.mjs';

const { model, chip, memoryBytes } = references.find((reference) => reference.model === 'Mac17,10');
const referenceMac = { model, chip, memoryBytes, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: '26A100' };
const quietRuns = (seconds, busyCoresBefore = 0.3) => seconds.map((s) => ({ ms: s * 1000, busyCoresBefore }));
const judged = (base, head, machine = referenceMac) => judgeBuildSpeedup({ base, head, machines: [machine, machine] });
const BASE_SECONDS = [600, 610, 590, 605, 640];

test('a planted head no faster than the merge base fails the 15% p50 gain', () => {
  assert.equal(judged(quietRuns(BASE_SECONDS), quietRuns(BASE_SECONDS)).status, 'FAIL');
});

test('a planted head 14% faster at p50 fails and one 16% faster passes', () => {
  assert.equal(judged(quietRuns(BASE_SECONDS), quietRuns([520, 521, 519, 530, 540])).status, 'FAIL');
  assert.equal(judged(quietRuns(BASE_SECONDS), quietRuns([505, 508, 500, 510, 515])).status, 'PASS');
});

test('a planted head with two fast outliers but a p50 only 10% faster fails, since the gain is judged at p50', () => {
  assert.equal(judged(quietRuns(BASE_SECONDS), quietRuns([300, 310, 545, 545, 545])).status, 'FAIL');
});

test('a planted fast head reads INCONCLUSIVE, never PASS, when a run started with a core busy elsewhere or the Mac is off the reference list', () => {
  const loaded = quietRuns([400, 400, 400, 400, 400]);
  loaded[2].busyCoresBefore = 2.5;
  assert.equal(judged(quietRuns(BASE_SECONDS), loaded).status, 'INCONCLUSIVE');
  assert.equal(judged(quietRuns(BASE_SECONDS), quietRuns([400, 400, 400, 400, 400]), { ...referenceMac, model: 'Mac14,2', chip: 'Apple M2' }).status, 'INCONCLUSIVE');
  assert.equal(judged(quietRuns(BASE_SECONDS), quietRuns([400, 400, 400, 400, 400]), { ...referenceMac, power: 'battery' }).status, 'INCONCLUSIVE');
});

test('four clean builds a side are BLOCKED, since the gain is judged on five', () => {
  assert.equal(judged(quietRuns(BASE_SECONDS.slice(0, 4)), quietRuns([400, 400, 400, 400])).status, 'BLOCKED');
});
