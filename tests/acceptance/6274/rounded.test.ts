import { beforeAll, describe, expect, it } from 'vitest';
import { AC, NEW, OLD, Unwraps } from './helpers.ts';
import { chartsOf, facesInNoChart, type Chart } from './measure.ts';
import { DENSITY, ROUNDED, asked, roundedGlb, type Rounded } from './meshes.ts';

const DENSITY_WITHIN = 0.1;
const STRETCH_LIMIT = 0.25;
const names = Object.keys(ROUNDED) as Rounded[];
const offLimits = (charts: Chart[]): Chart[] => charts.filter(({ density, stretch }) => !(Math.abs(density / DENSITY - 1) <= DENSITY_WITHIN && stretch <= STRETCH_LIMIT));

let unwraps: Unwraps;
beforeAll(async () => { unwraps = await Unwraps.load(); });

describe(`${AC[1]} a fine sphere, a box with soft edges, a wheel and a waved sheet each pass unwrap.charts at the density asked for`, () => {
  it.each(names)(`${AC[1]} the %s on ${NEW} passes the check, with every face in a chart and every chart within 10% of 200 px/m and 0.25 stretch`, async (name) => {
    const { resolution } = ROUNDED[name];
    const mesh = roundedGlb(name);
    const { findings, uv, receipt } = await unwraps.judged(NEW, asked(resolution), mesh);
    expect(findings).toEqual([]);
    expect(offLimits(chartsOf(uv, resolution))).toEqual([]);
    expect(facesInNoChart(uv, receipt)).toEqual([]);
  });

  it.each(names)(`${AC[1]} the %s on the base's ${OLD} has a chart past 10% of 200 px/m or 0.25 stretch, and the check fails`, async (name) => {
    const { resolution } = ROUNDED[name];
    const { findings, uv } = await unwraps.judged(OLD, asked(resolution), roundedGlb(name));
    expect(offLimits(chartsOf(uv, resolution)).length).toBeGreaterThan(0);
    expect(findings.join('\n')).toMatch(/area stretch at the 99th percentile is|is more than 10% off 200 px\/m/);
  });
});
