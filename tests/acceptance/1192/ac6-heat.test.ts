import { afterAll, describe, expect, it } from 'vitest';
import { HEAT_PAGE, LOOK, R_KM, SIGMA_KM, heatDoc, insideRows, onePoint } from './fixtures.ts';
import { AC, TIMEOUT, none, num, numbers, obj, plantedFails, removeTemps, render, show, str, type JsonObject, type Planted } from './helpers.ts';

afterAll(removeTemps);

const PEAK_PER_KM2 = 1 / (2 * Math.PI * SIGMA_KM ** 2);
const WHOLE = [0, 0, ...HEAT_PAGE];

interface Heat { columns: number; rows: number; px: number; unit: string; density: Float32Array }
function heatOf(doc: JsonObject, zoom: number, what: string): Heat {
  const [answer] = render('geometry', [{ doc, item: 'heat', t: 0, look: LOOK, view: { zoom, rect: WHOLE } }]);
  const heat = obj(answer!['heat'], `${what}: heat`);
  const [columns, rows] = numbers(heat['grid'], `${what}: heat.grid`) as [number, number];
  const bytes = Buffer.from(str(heat['density'], `${what}: heat.density`), 'base64');
  expect(bytes.length, `${what}: one f32 a grid cell`).toBe(4 * columns * rows);
  return { columns, rows, px: num(heat['px'], `${what}: heat.px`), unit: str(heat['unit'], `${what}: heat.unit`), density: Float32Array.from({ length: columns * rows }, (_, i) => bytes.readFloatLE(4 * i)) };
}
function integral({ columns, rows, px, density }: Heat, zoom: number): number {
  const sine = (row: number): number => Math.sin((HEAT_PAGE[1] / 2 - (row * px) / zoom) / R_KM);
  let sum = 0;
  for (let j = 0; j < rows; j++) {
    const cellKm2 = R_KM * (px / zoom) * (sine(j) - sine(j + 1));
    for (let i = 0; i < columns; i++) sum += density[j * columns + i]! * cellKm2;
  }
  return sum;
}

const PLACE = [380, 250];
const FRAMES = Array.from({ length: 8 }, (_, k) => ({ zoom: 1, rect: [40 * k, 100, 400, 300] }));
function panFailures(doc: JsonObject, planted?: Planted): string[] {
  const colors = render('geometry', FRAMES.map((view) => ({ doc, item: 'heat', t: 0, look: LOOK, view, pick: PLACE })), planted).map((answer, k) => numbers(obj(answer['picked'], `frame ${k}: the pick`)['color'], `frame ${k}: the picked color`));
  return colors.flatMap((color, k) => (color.length === 3 && color.every((v, i) => Math.abs(v - colors[0]![i]!) <= 1) ? [] : [`frame ${k}: the place at (${PLACE.join(', ')}) reads ${show(color)}, and ${show(colors[0])} in frame 0`]));
}

describe(`${AC[6]} heat with a sigma of 10 km`, () => {
  it(`${AC[6]} one point of weight 1 peaks at 1.5915e-3 per km² within 1%, and 5,000 points whose kernels lie inside the view integrate to 5,000 within 1%`, () => {
    const one = heatOf(heatDoc('doc-1192-one', onePoint()), 4, 'one point');
    const peak = one.density.reduce((a, b) => Math.max(a, b), 0);
    expect(one.unit, 'the density\'s unit').toBe('per km²');
    expect(Math.abs(peak / PEAK_PER_KM2 - 1), `the peak is ${peak} per km², want ${PEAK_PER_KM2}`).toBeLessThanOrEqual(0.01);
    const rows = insideRows();
    const sum = integral(heatOf(heatDoc('doc-1192-inside', rows), 1, '5,000 points'), 1);
    expect(Math.abs(sum / rows.length - 1), `the grid integrates to ${sum}, want ${rows.length}`).toBeLessThanOrEqual(0.01);
  }, TIMEOUT);

  it(`${AC[6]} one place keeps its color in every frame of a pan toward a hot spot, and a planted heat that normalizes its domain per frame fails, naming the frame`, () => {
    const doc = heatDoc('doc-1192-pan', insideRows());
    none(panFailures(doc), 'the color of one place as the view pans');
    plantedFails(panFailures(doc, 'heat_domain_per_frame'), `frame ${FRAMES.length - 1}:`, 'heat_domain_per_frame');
  }, TIMEOUT);
});
