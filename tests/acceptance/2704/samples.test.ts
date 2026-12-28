import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import {
  AC, DEFAULT_SETTING, NO_SAMPLE_INDEX, PER_FRAME_BOUND, SUB_SAMPLES, TIMEOUT, aoOn, boundProblems, failsNaming, none, patches, readPatches, requireReferenceGpu, settingName, stillGrainy, useGpuBin,
  type Planted, type Read, type Shot, type Shown,
} from './helpers.ts';

const gpu = useGpuBin();
const FIXTURES = ['wall', 'slab'] as const;
const at = `${SUB_SAMPLES} samples per frame at ${settingName(DEFAULT_SETTING)}`;
const WITH_LIGHT: Shot = { label: `${at}, vary [pixel, light]`, ao: aoOn(DEFAULT_SETTING), vary: ['pixel', 'light'] };
const WITHOUT_LIGHT: Shot = { label: `${at}, vary [pixel]`, ao: aoOn(DEFAULT_SETTING), vary: ['pixel'] };
const drawnBy = new Map<string, Map<string, Shown>[]>();

function frames(plant?: Planted): Map<string, Shown>[] {
  const kept = drawnBy.get(plant ?? 'shipped');
  if (kept) return kept;
  const dir = mkdtempSync(join(tmpdir(), 'deep-2704-samples-'));
  try {
    const both = FIXTURES.map((fixture) => readPatches(gpu.bin(), dir, fixture, plant ? [WITH_LIGHT] : [WITH_LIGHT, WITHOUT_LIGHT], plant));
    drawnBy.set(plant ?? 'shipped', both);
    return both;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
function reads(shot: Shot, plant?: Planted): Read[] {
  const all = patches().map((p): Read => ({ patch: p.name, setting: shot.label, closed: p.closed, bound: PER_FRAME_BOUND, ...frames(plant)[FIXTURES.indexOf(p.fixture)]!.get(shot.label)!.reads.get(p.name)! }));
  for (const r of all) console.log(`#2704 ${plant ? `--planted ${plant}` : 'shipped'}: ${r.patch}, ${r.setting}: standard deviation ${r.sd.toFixed(4)} (bound ${r.bound}; at the wall the issue's model reads 0.070 while every sub-sample repeats main's directions and 0.003 once they move), mean ${r.mean.toFixed(4)} (closed form ${r.closed.toFixed(4)}), ${r.n} pixels`);
  return all;
}

describe(`${AC[3]} samples per frame clear the grain when \`light\` is in the look's \`vary\``, () => {
  it(`${AC[3]} a frame of 16 samples per frame with \`vary: [pixel, light]\` at 8 occlusion samples reads at most 0.01 on each patch`, async () => {
    await requireReferenceGpu();
    none(boundProblems(reads(WITH_LIGHT)), 'the frame holds 16 sub-samples, reads each patch\'s closed form on average, and at most 0.01 per pixel');
  }, TIMEOUT);

  it(`${AC[3]} a planted pattern that reads no sample index reads above 0.01 there and fails, naming the patch`, async () => {
    await requireReferenceGpu();
    const all = reads(WITH_LIGHT, NO_SAMPLE_INDEX);
    none(stillGrainy(all), 'the pattern that reads no sample index keeps each patch\'s mean at its closed form and reads above 0.01 on each patch');
    failsNaming(boundProblems(all), patches().map((p) => `${p.name}, ${WITH_LIGHT.label}: the standard deviation of the per-pixel readings is`), 'the pattern that reads no sample index');
  }, TIMEOUT);

  it(`${AC[3]} without \`light\` in \`vary\` the same frame repeats its directions and reads above 0.01 on each patch, as the pattern that reads no sample index does`, async () => {
    await requireReferenceGpu();
    none(stillGrainy(reads(WITHOUT_LIGHT)), 'with `vary: [pixel]` the directions don\'t move with the sample index, so each patch keeps one sample\'s grain');
  }, TIMEOUT);
});
