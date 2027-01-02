import { expect, it } from 'vitest';
import { interiorCornerDoc, type Shading } from './corner.ts';
import { AC2, TIMEOUT, fmt, framesLitBy, lastAt, look, luminanceOf, none, runWithRayQueriesWithheld, useDir, useGpu, writeJson, type JsonObject, type Luminance, type Size } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: Size = [480, 300];
const FRAME = 0;
const BANDS_PX: [number, number][] = Array.from({ length: 9 }, (_, k) => [6 + 10 * k, 16 + 10 * k]);
const MONOTONE_SLACK = 0.005;
const LEAST_DARKENING_AT_CORNER = 0.05;

function drawn(out: string, shading: Shading): JsonObject {
  return {
    call: 'view3d', class: 'export', doc: writeJson(out, shading, interiorCornerDoc(SIZE, shading, 'none')), look: look(4),
    size: SIZE, fps: 10, from: FRAME, frames: 1, capture: [FRAME], targets: ['linear'], receipt: true,
  };
}

function bandMean(image: Luminance, [inner, outer]: [number, number]): number {
  const [cx, cy] = [SIZE[0] / 2, SIZE[1] / 2];
  let sum = 0; let n = 0;
  for (let y = Math.floor(cy - outer); y < Math.ceil(cy + outer); y++) {
    for (let x = Math.floor(cx - outer); x < Math.ceil(cx + outer); x++) {
      const r = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (r >= inner && r < outer) { sum += image(x, y); n++; }
    }
  }
  return sum / n;
}

function darkeningProblems(fallback: Luminance, probeOnly: Luminance): string[] {
  const ratios = BANDS_PX.map((band) => {
    const reference = bandMean(probeOnly, band);
    expect(reference, `probe-only shading lights the band ${band[0]} to ${band[1]} px from the corner`).toBeGreaterThan(0);
    return bandMean(fallback, band) / reference;
  });
  console.log(`${AC2}: SDF fallback over probe-only luminance, corner outward in ${BANDS_PX.map(([a, b]) => `${a}-${b} px`).join(', ')}: ${ratios.map(fmt).join(', ')}`);
  const problems: string[] = [];
  ratios.forEach((ratio, k) => {
    const band = `${BANDS_PX[k]![0]} to ${BANDS_PX[k]![1]} px from the corner`;
    if (ratio > 1 + MONOTONE_SLACK) problems.push(`${band}: the SDF fallback is ${fmt(ratio)} times probe-only shading, brighter, not darker`);
    const outward = ratios[k + 1];
    if (outward !== undefined && ratio > outward + MONOTONE_SLACK) problems.push(`${band}: ${fmt(ratio)} of probe-only shading, lighter than ${fmt(outward)} one band farther out, so darkening does not grow toward the corner`);
  });
  if (ratios[0]! > 1 - LEAST_DARKENING_AT_CORNER) problems.push(`nearest the corner the SDF fallback is ${fmt(ratios[0]!)} of probe-only shading; at most ${1 - LEAST_DARKENING_AT_CORNER} wanted`);
  return problems;
}

it(`${AC2} with ray queries withheld, an interior corner under an open sky drawn by the SDF fallback darkens toward the corner, more the nearer it gets, than the same corner drawn with probe-only shading`, () => {
  const out = dir();
  const [fallback, probeOnly] = runWithRayQueriesWithheld(gpu(), out, [drawn(out, 'sdf_fallback'), drawn(out, 'probe_only')]);
  const fallbackFrame = lastAt(framesLitBy(fallback!, 'sdf_fallback', 'the corner with rays on auto'), FRAME, 'the corner with rays on auto');
  const probeFrame = lastAt(framesLitBy(probeOnly!, 'without_history', 'the corner with rays off'), FRAME, 'the corner with rays off');
  none(darkeningProblems(luminanceOf(out, fallbackFrame, SIZE, 'the SDF fallback'), luminanceOf(out, probeFrame, SIZE, 'probe-only shading')), 'the interior corner');
}, TIMEOUT);
