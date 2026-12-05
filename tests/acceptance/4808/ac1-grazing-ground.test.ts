import { describe, it } from 'vitest';
import {
  AC, type GpuPlanted, type Image, SIZE, failsNaming, groundDoc, none, onlyFrame, readFinal, requireMetal, runGpu, sunIlluminance, useDir, useGpu, view3dCall, writeJson,
} from './helpers.ts';

const ID = AC[1];
const bin = useGpu();
const dir = useDir();
const ELEVATIONS = [2, 3, 4, 6, 8, 10] as const;
const GROUND_FLOOR = 24;
const LEAST_GROUND_ROWS = 60;

function groundRows(img: Image): number[] {
  const rows: number[] = [];
  for (let y = 0; y < img.height; y++) {
    let lit = true;
    for (let x = 0; x < img.width && lit; x++) lit = img.at(x, y, 1) >= GROUND_FLOOR;
    if (lit) rows.push(y);
  }
  return rows;
}

function rowsOffByMoreThanOneLevel(elevation: number, shadowed: Image, unshadowed: Image): string[] {
  const failures: string[] = [];
  const rows = groundRows(unshadowed);
  if (rows.length < LEAST_GROUND_ROWS) failures.push(`${elevation}°: only ${rows.length} rows of ${SIZE[1]} show lit ground with shadow: false, not at least ${LEAST_GROUND_ROWS}`);
  for (const y of rows) {
    let worst = 0; let wx = 0; let wc = 0;
    for (let x = 0; x < shadowed.width; x++) for (let c = 0; c < 3; c++) {
      const d = Math.abs(shadowed.at(x, y, c) - unshadowed.at(x, y, c));
      if (d > worst) { worst = d; wx = x; wc = c; }
    }
    if (worst > 1) failures.push(`${elevation}°: row ${y} differs by up to ${worst} levels (column ${wx}, channel ${wc}: ${shadowed.at(wx, y, wc)} with shadow: true, ${unshadowed.at(wx, y, wc)} with shadow: false)`);
  }
  return failures;
}

function grazingGroundFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const calls = ELEVATIONS.flatMap((elevation) => [true, false].map((shadow) =>
    view3dCall(writeJson(out, `ground-${elevation}-${shadow}`, groundDoc({ elevation, illuminance: sunIlluminance(elevation), shadow })), ['final'])));
  const replies = runGpu(bin(), out, calls, planted);
  return ELEVATIONS.flatMap((elevation, i) => {
    const shadowed = readFinal(out, onlyFrame(replies[2 * i]!, `${elevation}° with shadow: true`), `${elevation}° with shadow: true`);
    const unshadowed = readFinal(out, onlyFrame(replies[2 * i + 1]!, `${elevation}° with shadow: false`), `${elevation}° with shadow: false`);
    return rowsOffByMoreThanOneLevel(elevation, shadowed, unshadowed);
  });
}

describe(`${ID} a flat ground under a grazing key sun with its shadow on draws as it does with its shadow off`, () => {
  it(`${ID} a 600 m ground seen from 2 m, nothing above it, under a key sun at 2°, 3°, 4°, 6°, 8° and 10° with shadow: true draws every pixel of every row of its lit ground within one 8-bit level of the same scene with shadow: false`, () => {
    requireMetal();
    none(grazingGroundFailures(), 'rows of the lit ground off by more than one level');
  }, 1_800_000);

  it(`${ID} the planted twin sun_shadow_acne, the sun's shadow compared at the ground's own depth with no offset, fails this check naming a grazing elevation and a row`, () => {
    requireMetal();
    failsNaming(grazingGroundFailures('sun_shadow_acne'), [/^(2|3|4)°: row \d+ differs/], 'sun_shadow_acne');
  }, 1_800_000);
});
