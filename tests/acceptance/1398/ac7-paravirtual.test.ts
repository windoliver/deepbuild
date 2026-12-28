import { describe, expect, it } from 'vitest';
import {
  ID, PARAVIRTUAL, TIMEOUT, arr, failsNaming, isObject, laneFailures, laneOf, none, obj, paravirtualAdapters, proof, requireGpu, runGpu, str, useBins, useFolders,
  writeJson, type GpuPlanted, type JsonObject, type LaneFixture,
} from './helpers.ts';

const bin = useBins(['deep-gpu']);
const folder = useFolders();
const LANE_FIXTURES = 8;

function lane(planted?: GpuPlanted): LaneFixture[] {
  const out = folder();
  const what = planted ? `--planted ${planted}` : 'the full lane';
  const [own] = runGpu(bin('deep-gpu'), out, [{ call: 'adapter' }]);
  const features = arr(own!['table'], 'the adapter call: table').filter(isObject).map((r) => str(r['feature'], 'the table\'s feature'));
  const adapters = writeJson(out, 'adapters.json', paravirtualAdapters(features));
  const calls: JsonObject[] = [{ call: 'adapter' }, { call: 'full_lane', store: out }];
  const [seam, ran] = runGpu(bin('deep-gpu'), out, calls, { adapters, ...(planted ? { planted } : {}) });
  const on = obj(seam!['adapter'], `${what}: the adapter call's adapter`);
  expect([on['name'], on['type'], on['test']], `${what}: the seam reads the test adapter ${PARAVIRTUAL}, device type integrated`).toEqual([PARAVIRTUAL, 'integrated_gpu', true]);
  const read = laneOf(ran!, `${what}: full_lane`);
  expect([read.adapter.name, read.adapter.type], `${what}: the lane records the adapter the seam read`).toEqual([PARAVIRTUAL, 'integrated_gpu']);
  expect(read.fixtures.length, `${what}: the lane lists its GPU fixtures`).toBeGreaterThanOrEqual(LANE_FIXTURES);
  proof(what, { adapter: read.adapter, results: read.fixtures.map((f) => f.result), reason: read.fixtures[0]?.reason ?? null });
  return read.fixtures;
}

describe(`${ID[7]} a paravirtual adapter isn't hardware, whatever device type it reports`, () => {
  it(`${ID[7]} on a test adapter named ${PARAVIRTUAL} with device type integrated, every fixture of the hardware lane is BLOCKED, naming the adapter`, () => {
    requireGpu('the full lane');
    none(laneFailures(lane(), PARAVIRTUAL, 'the full lane'), ID[7]);
  }, TIMEOUT);

  it(`${ID[7]} a planted lane that reads only the device type judges on it and fails, naming the adapter`, () => {
    requireGpu('the full lane');
    const fixtures = lane('lane_reads_device_type_only');
    expect(fixtures.some((f) => f.result !== 'BLOCKED'), 'the planted lane judges fixtures on the paravirtual adapter').toBe(true);
    failsNaming(laneFailures(fixtures, PARAVIRTUAL, 'the planted lane'), [PARAVIRTUAL, 'not BLOCKED'], 'the planted lane');
  }, TIMEOUT);
});
