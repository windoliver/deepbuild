import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, BOUND, MAIN_PATTERN, MEAN_TOLERANCE, SETTINGS, TIMEOUT, aoOn, boundProblems, failsNaming, none, notSmaller, patches, readPatches, requireReferenceGpu, settingName, stillGrainy, useGpuBin,
  type Pair, type Planted, type Read, type Setting, type Shown,
} from './helpers.ts';

const gpu = useGpuBin();
const FIXTURES = ['wall', 'slab'] as const;
const SHOTS = SETTINGS.map((s) => ({ label: settingName(s), ao: aoOn(s) }));
const drawnBy = new Map<string, Map<string, Shown>[]>();

function atEverySetting(plant?: Planted): Map<string, Shown>[] {
  const kept = drawnBy.get(plant ?? 'shipped');
  if (kept) return kept;
  const dir = mkdtempSync(join(tmpdir(), 'deep-2704-pattern-'));
  try {
    const both = FIXTURES.map((fixture) => readPatches(gpu.bin(), dir, fixture, SHOTS, plant));
    drawnBy.set(plant ?? 'shipped', both);
    return both;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const frameOf = (plant: Planted | undefined, fixture: (typeof FIXTURES)[number], s: Setting): Shown => atEverySetting(plant)[FIXTURES.indexOf(fixture)]!.get(settingName(s))!;

function reads(plant?: Planted): Read[] {
  const all = SETTINGS.flatMap((s) => patches().map((p): Read => ({ patch: p.name, setting: settingName(s), closed: p.closed, bound: BOUND[s.samples], ...frameOf(plant, p.fixture, s).reads.get(p.name)! })));
  for (const s of SETTINGS) for (const p of patches()) {
    const r = all.find((x) => x.patch === p.name && x.setting === settingName(s))!;
    const model = p.model ? `the issue's model reads ${p.model.main[s.samples]} with main's pattern and ${p.model.own[s.samples]} with every pixel on a run of its own` : 'the issue\'s model gives no number here';
    console.log(`#2704 ${plant ? `--planted ${plant}` : 'shipped'}: ${p.name}, ${r.setting}: standard deviation ${r.sd.toFixed(4)} (bound ${r.bound}; ${model}), mean ${r.mean.toFixed(4)} (closed form ${r.closed.toFixed(4)}), ${r.n} pixels`);
  }
  return all;
}
const offItsClosedForm = (all: Read[]): string[] => all.filter((r) => !(Math.abs(r.mean - r.closed) <= MEAN_TOLERANCE)).map((r) => `${r.patch}, ${r.setting}: the mean reading is ${r.mean.toFixed(4)}, outside ${r.closed.toFixed(4)} ± ${MEAN_TOLERANCE}`);

describe(`${AC[1]} each patch's per-pixel readings stay within the bounds`, () => {
  it(`${AC[1]} on each of the three patches, at half and full resolution, the standard deviation of the per-pixel readings is at most 0.03 at 8 samples and 0.02 at 16`, async () => {
    await requireReferenceGpu();
    none(boundProblems(reads()), 'every patch reads its closed form on average, and its per-pixel bound, at every setting');
  }, TIMEOUT);

  it(`${AC[1]} the pattern as it is on main, planted, fails on each patch, naming the patch and its reading`, async () => {
    await requireReferenceGpu();
    const all = reads(MAIN_PATTERN);
    none(offItsClosedForm(all), 'main\'s pattern keeps the estimate: each patch\'s mean stays at its closed form');
    const problems = boundProblems(all);
    failsNaming(problems, [], 'main\'s pattern');
    for (const p of patches()) {
      const named = all.filter((r) => r.patch === p.name).map((r) => `${p.name}, ${r.setting}: the standard deviation of the per-pixel readings is ${r.sd.toFixed(4)}, above ${r.bound}`);
      expect(problems.some((line) => named.includes(line)), `main's pattern fails on ${p.name}, and the failure names the patch and its reading; the failures were:\n  ${problems.join('\n  ')}`).toBe(true);
    }
  }, TIMEOUT);
});

describe(`${AC[2]} 8 samples read cleaner than main's pattern at 16`, () => {
  it(`${AC[2]} at 8 samples each patch reads a smaller standard deviation than main's pattern, planted, reads at 16 samples in the same run`, async () => {
    await requireReferenceGpu();
    const shipped = reads();
    const planted = reads(MAIN_PATTERN);
    const sixteen = SETTINGS.filter((s) => s.samples === 16);
    for (const fixture of FIXTURES) for (const s of sixteen) {
      expect(frameOf(MAIN_PATTERN, fixture, s).linear, `the ${fixture} fixture at ${settingName(s)}: main's pattern, planted, draws another frame than the shipped program`).not.toBe(frameOf(undefined, fixture, s).linear);
    }
    none(stillGrainy(planted.filter((r) => sixteen.some((s) => settingName(s) === r.setting))), 'main\'s pattern at 16 samples reads its closed form on average and above criterion 1\'s 0.02 on each patch, as the issue expects of it');
    const pairs = patches().flatMap((p) => sixteen.map((s): Pair => ({
      patch: p.name, resolution: s.resolution,
      shipped: shipped.find((r) => r.patch === p.name && r.setting === settingName({ samples: 8, resolution: s.resolution }))!.sd,
      planted: planted.find((r) => r.patch === p.name && r.setting === settingName(s))!.sd,
    })));
    for (const pair of pairs) console.log(`#2704 ${pair.patch}, ${pair.resolution} resolution: ${pair.shipped.toFixed(4)} at 8 samples, against ${pair.planted.toFixed(4)} for main's pattern at 16`);
    none(notSmaller(pairs), 'at 8 samples every patch reads a smaller standard deviation than main\'s pattern at 16');
  }, TIMEOUT);
});
