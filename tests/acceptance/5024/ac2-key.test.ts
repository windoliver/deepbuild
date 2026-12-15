import { describe, it } from 'vitest';
import { AC, type GpuPlanted, failsNaming, none, only, requireMetal, runGpu, shown, sliceDoc, useDir, useGpu, view3dCall, volumesOf, writeJson, writeRisingGrid } from './helpers.ts';

const ID = AC[2];
const bin = useGpu();
const dir = useDir();

function keyFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const grid = writeRisingGrid(out);
  const [off] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'slice', sliceDoc(grid)), grid, rung: 'effects_off', volumes: true })], planted);
  const key = volumesOf(only(off!, 'volumes off'), 'volumes off');
  const failures: string[] = [];
  if (key.on) failures.push('the frame drawn at the effects_off rung reports volumes on');
  if (key.items['scan'] !== 'slices') failures.push(`the frame's key names the data volume scan as drawn by ${shown(key.items['scan'])}, not slices`);
  return failures;
}

describe(`${ID} the frame's key under volumes off`, () => {
  it(`${ID} the frame's key under volumes off names the data volume as drawn by its slices`, () => {
    requireMetal();
    none(keyFailures(), 'the key of the rising slice with volumes off');
  }, 1_800_000);

  it(`${ID} a planted key that leaves the data volume out fails`, () => {
    requireMetal();
    failsNaming(keyFailures('data_key_leaves_out_slices'), ['the data volume scan'], '--planted data_key_leaves_out_slices');
  }, 1_800_000);
});
