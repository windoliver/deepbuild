import { describe, expect, it } from 'vitest';
import { KM_PER_DEGREE, TURNED, reprojectImport, turnedAffine, turnedOutGrid, turnedTiff, type OutGrid } from './fixtures.ts';
import { AC, TIMEOUT, none, obj, plantedFails, reportOf, runImport, show, type Planted } from './helpers.ts';

interface Counts { never: number; twice: number; closest: number }
function inverseCounts(out: OutGrid): Counts {
  const [a, b, c, d, e, f] = turnedAffine();
  const det = a * e - b * d;
  const samples = new Uint32Array(TURNED.width * TURNED.height);
  let closest = Infinity;
  for (let j = 0; j < out.size[1]; j++) for (let i = 0; i < out.size[0]; i++) {
    const lon = (out.origin[0] + (i + 0.5) * out.cell) / KM_PER_DEGREE;
    const lat = -(out.origin[1] + (j + 0.5) * out.cell) / KM_PER_DEGREE;
    const u = (e * (lon - c) - b * (lat - f)) / det;
    const v = (-d * (lon - c) + a * (lat - f)) / det;
    closest = Math.min(closest, Math.abs(u - Math.round(u)), Math.abs(v - Math.round(v)));
    if (u < 0 || v < 0 || u >= TURNED.width || v >= TURNED.height) continue;
    samples[Math.floor(v) * TURNED.width + Math.floor(u)]!++;
  }
  return { never: samples.filter((n) => n === 0).length, twice: samples.filter((n) => n >= 2).length, closest };
}

function receiptFailures(counted: Counts, out: OutGrid, planted?: Planted): string[] {
  const { params, inputs } = reprojectImport(turnedTiff(), out);
  const what = `the fixture rotated 2° reprojected${planted ? ` with ${planted}` : ''}`;
  const receipt = obj(reportOf(runImport(params, inputs, planted), what)['reprojection'], `${what}: the report's reprojection receipt`);
  const read = (name: string, want: number | string, words: string): string[] =>
    receipt[name] === want ? [] : [`${words}: the receipt's ${name} is ${show(receipt[name])}, an independent inverse transform of every output cell gives ${want}`];
  return [
    ...read('never', counted.never, 'never sampled'),
    ...read('twice', counted.twice, 'sampled twice'),
    ...read('sum', counted.never + counted.twice, 'their sum'),
    ...read('unit', 'count', 'the sum\'s unit'),
  ];
}

describe(`${AC[4]} a ${TURNED.width} × ${TURNED.height} grid rotated 2° reprojected nearest per output cell`, () => {
  it(`${AC[4]} the receipt's never-sampled and sampled-twice counts equal an independent inverse transform of every cell, and a planted receipt off by one fails, naming it`, () => {
    const out = turnedOutGrid();
    const counted = inverseCounts(out);
    expect(counted.closest, 'the fixture: no output cell center falls within 1e-6 of a source cell edge').toBeGreaterThan(1e-6);
    expect(counted.never > 0 && counted.twice > 0, `the fixture: some source cells are never sampled and some twice (${counted.never}, ${counted.twice})`).toBe(true);
    none(receiptFailures(counted, out), 'the reprojection receipt');
    plantedFails(receiptFailures(counted, out, 'receipt_off_by_one'), 'never sampled', 'receipt_off_by_one');
  }, TIMEOUT);
});
