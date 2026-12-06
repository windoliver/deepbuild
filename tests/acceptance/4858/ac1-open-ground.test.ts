import { describe, it } from 'vitest';
import {
  AC, GROUND_HALF, type GpuPlanted, type Image, type Method, SIZE, failsNaming, groundDistance, groundPointAt, none, onlyFrame, openGroundDoc, readFinal, requireMetal, runGpu,
  useDir, useGpu, view3dFinalCall, writeJson,
} from './helpers.ts';

const ID = AC[1];
const bin = useGpu();
const dir = useDir();
const ELEVATIONS = [2, 4, 6, 8, 10] as const;
const EDGE_MARGIN = 2;
const FAR_GROUND = 150;
const LEAST_ROWS = 60;
const UNCLIPPED: [number, number] = [4, 251];

function wholePixelOnGround(x: number, y: number): number | null {
  let farthest = 0;
  for (const [u, v] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]] as const) {
    const p = groundPointAt(u, v);
    if (p === null || Math.abs(p[0]) > GROUND_HALF - EDGE_MARGIN || Math.abs(p[2]) > GROUND_HALF - EDGE_MARGIN) return null;
    farthest = Math.max(farthest, groundDistance(p));
  }
  return farthest;
}

const LIT_GROUND: { rows: Map<number, number[]>; farthest: number } = (() => {
  const rows = new Map<number, number[]>();
  let farthest = 0;
  for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) {
    const d = wholePixelOnGround(x, y);
    if (d === null) continue;
    rows.set(y, [...(rows.get(y) ?? []), x]);
    farthest = Math.max(farthest, d);
  }
  return { rows, farthest };
})();

function rowsOffByMoreThanOneLevel(method: Method, elevation: number, shadowed: Image, unshadowed: Image): string[] {
  const failures: string[] = [];
  const at = `${method} ${elevation}°`;
  if (LIT_GROUND.rows.size < LEAST_ROWS) failures.push(`${at}: only ${LIT_GROUND.rows.size} rows of ${SIZE[1]} show lit ground, not at least ${LEAST_ROWS}`);
  if (LIT_GROUND.farthest < FAR_GROUND) failures.push(`${at}: the farthest lit ground compared lies ${LIT_GROUND.farthest.toFixed(0)} m out, not ${FAR_GROUND} m or more`);
  let sum = 0; let count = 0;
  const offRows: string[] = [];
  let worst = 0; let wx = 0; let wy = 0; let wc = 0;
  for (const [y, xs] of LIT_GROUND.rows) {
    let rowWorst = 0;
    for (const x of xs) for (let c = 0; c < 3; c++) {
      const d = Math.abs(shadowed.at(x, y, c) - unshadowed.at(x, y, c));
      rowWorst = Math.max(rowWorst, d);
      if (d > worst) { worst = d; wx = x; wy = y; wc = c; }
      sum += unshadowed.at(x, y, c); count++;
    }
    if (rowWorst > 1) offRows.push(`${y} (${rowWorst})`);
  }
  if (offRows.length > 0) {
    failures.push(`${at}: row ${wy} differs by up to ${worst} levels (column ${wx}, channel ${wc}: ${shadowed.at(wx, wy, wc)} with shadow: true, ${unshadowed.at(wx, wy, wc)} with shadow: false); ${offRows.length} of ${LIT_GROUND.rows.size} rows of lit ground differ by more than one level, row (levels): ${offRows.join(', ')}`);
  }
  const mean = sum / Math.max(count, 1);
  if (!(mean >= UNCLIPPED[0] && mean <= UNCLIPPED[1])) failures.push(`${at}: the lit ground reads ${mean.toFixed(1)} on average over its channels with shadow: false, outside ${UNCLIPPED[0]}..${UNCLIPPED[1]}, so a level's difference can't show`);
  return failures;
}

function openGroundFailures(method: Method, planted?: GpuPlanted): string[] {
  const out = dir();
  const calls = ELEVATIONS.flatMap((elevation) => [true, false].map((shadow) =>
    view3dFinalCall(writeJson(out, `open-${method}-${elevation}-${shadow}`, openGroundDoc(method, elevation, shadow)))));
  const replies = runGpu(bin(), out, calls, planted);
  return ELEVATIONS.flatMap((elevation, i) => {
    const shadowed = readFinal(out, onlyFrame(replies[2 * i]!, `${method} ${elevation}° with shadow: true`), `${method} ${elevation}° with shadow: true`);
    const unshadowed = readFinal(out, onlyFrame(replies[2 * i + 1]!, `${method} ${elevation}° with shadow: false`), `${method} ${elevation}° with shadow: false`);
    return rowsOffByMoreThanOneLevel(method, elevation, shadowed, unshadowed);
  });
}

describe(`${ID} a flat ground under a grazing key sun with a soft shadow filter draws as it does with its shadow off`, () => {
  for (const method of ['pcf', 'pcss'] as const) {
    it(`${ID} light_policy.soft.method ${method}: the issue's probe, a 600 m matte 0.2 ground seen from 2 m out to the horizon, nothing above it, under a key sun at 2°, 4°, 6°, 8° and 10° with shadow: true, draws every pixel of every row of its lit ground within one 8-bit level of the same scene with shadow: false`, () => {
      requireMetal();
      none(openGroundFailures(method), `${method}: rows of the lit ground off by more than one level`);
    }, 1_800_000);

    it(`${ID} the planted twin sun_shadow_acne, the sun's shadow compared at the ground's own depth with no offset, fails this check under ${method} naming a grazing elevation and a row`, () => {
      requireMetal();
      failsNaming(openGroundFailures(method, 'sun_shadow_acne'), [new RegExp(`^${method} (2|4|6|8|10)°: row \\d+ differs`)], `sun_shadow_acne under ${method}`);
    }, 1_800_000);
  }
});
