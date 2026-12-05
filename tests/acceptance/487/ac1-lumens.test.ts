import { describe, expect, it } from 'vitest';
import {
  AC, STAR, TIMEOUT, WALL, failsNaming, meanLuminance, none, normalizedOf, only, readLinear, requireMetal, runGpu, starFunction, starPng, useDir, useGpu,
  view3dCall, wallDoc, wallSpot, writeJson, writeNamed, type Planted,
} from './helpers.ts';

const ID = AC[1];
const bin = useGpu();
const dir = useDir();
const LIGHT = 'gobo_spot';

function lumens(planted?: Planted): { failures: string[]; ratio: number } {
  const out = dir();
  const star = writeNamed(out, starPng(), 'png');
  const plain = writeJson(out, 'plain', wallDoc('wall-plain', wallSpot()));
  const gobo = writeJson(out, 'star', wallDoc('wall-star', wallSpot({ function: 'star', normalize: 'flux' }), { star: starFunction(star.sha) }));
  const [p, s] = runGpu(bin(), out, [
    view3dCall({ doc: plain, size: WALL.size, targets: ['linear'] }),
    view3dCall({ doc: gobo, size: WALL.size, targets: ['linear'], assets: { [star.sha]: star.path }, light_functions: true }),
  ], planted);
  const plainFrame = only(p!, 'the plain spot on the wall');
  const starFrame = only(s!, 'the star spot on the wall');
  const ratio = meanLuminance(readLinear(out, starFrame, WALL.size, 'the star spot')) / meanLuminance(readLinear(out, plainFrame, WALL.size, 'the plain spot'));
  const failures: string[] = [];
  if (!(Math.abs(ratio - 1) <= 0.01)) failures.push(`${LIGHT}: the wall under the star spot reads ${(ratio * 100).toFixed(2)}% of the plain spot's mean luminance, not within 1%`);
  const row = normalizedOf(starFrame, LIGHT, 'the star spot');
  if (row.function !== 'star' || row.normalize !== 'flux') failures.push(`${LIGHT}: the report names function ${row.function} and normalize ${row.normalize}, not star and flux`);
  if (!(Math.abs(row.emitted - WALL.power) / WALL.power <= 0.001)) failures.push(`${LIGHT}: the check integrates ${row.emitted} lm, not ${WALL.power} lm within 0.1%`);
  expect(row.samples.length, `${LIGHT}: the report holds the sample at t = 0`).toBeGreaterThan(0);
  const first = row.samples[0]!;
  if (first.t !== 0) failures.push(`${LIGHT}: its first sampled time is ${first.t}, not 0`);
  first.mean.forEach((m, c) => {
    if (!(Math.abs(m - STAR.cover) <= 0.01)) failures.push(`${LIGHT}: the filter's mean in channel ${c} is ${m.toFixed(4)}, not the star's cover of the cone, ${STAR.cover} within 0.01`);
  });
  return { failures, ratio };
}

describe(`${ID} a light function keeps the lumens`, () => {
  it(`${ID} an 800 lm spot through a star image covering 40% of its cone emits 800 lm within 0.1% by the check's integration and lights a wall within 1% of the plain spot's mean luminance, and a normalization by the filter's maximum leaves the wall at about 40% and fails naming the light`, () => {
    requireMetal();
    none(lumens().failures, 'the star spot keeps its lumens');
    const planted = lumens('normalize_by_max');
    failsNaming(planted.failures, [LIGHT], '--planted normalize_by_max');
    expect(planted.ratio, '--planted normalize_by_max leaves the wall at about 40% of the plain spot').toBeGreaterThan(0.3);
    expect(planted.ratio, '--planted normalize_by_max leaves the wall at about 40% of the plain spot').toBeLessThan(0.5);
  }, TIMEOUT);
});
