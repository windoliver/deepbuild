import { describe, expect, it } from 'vitest';
import {
  CONE, FLANKS, RELIEF, Script, TIMEOUT, cone, flankPoint, fmt, measureIn, notPresented, readingText, runShow, scenario, show, toScreen, useShow, useTemp,
  type Measure, type Planted,
} from './helpers.ts';

const AC3 = 'AC3 #1373.cf0d7894';
const bin = useShow();
const temp = useTemp();
const PLANTED_SLOPE = (Math.atan(RELIEF * Math.tan((CONE.slope * Math.PI) / 180)) * 180) / Math.PI;

function hovers(names: (keyof typeof FLANKS)[], planted?: Planted): Record<string, Measure> {
  const f = cone(5);
  const s = new Script();
  const shown = s.present(f.id, f.document);
  const on = s.measure(true);
  const at = Object.fromEntries(names.map((name) => [name, s.hover(toScreen(f.cam, flankPoint(FLANKS[name])))]));
  const answer = runShow(bin(), scenario(temp(), f.id, f.size, s.calls, planted ? { planted } : {}), `AC3 the cone${planted ? ` with ${planted}` : ''}`);
  expect(answer.ok, `deep-show run takes the scenario: ${show(answer.raw, 2000)}`).toBe(true);
  const r = answer.replies;
  expect(notPresented(r[shown]), `the cone, drawn at exaggerate ${RELIEF}, is presented`).toBe('');
  expect(measureIn(r[on]).on, 'the viewer\'s setting turns the tool on').toBe(true);
  return Object.fromEntries(names.map((name) => {
    const m = measureIn(r[at[name]!]);
    expect(m.reading?.geo?.slope_deg, `the hover on the ${name} flank at ${fmt(flankPoint(FLANKS[name]))} reads a slope: ${readingText(m)}`).toEqual(expect.any(Number));
    return [name, m];
  }));
}

describe(`${AC3} on a cone of real slope 30° drawn at exaggerate: 3, slope reads 30.0° on any flank`, () => {
  it(`${AC3} a hover on the north, east, south, west, northeast and southwest flanks reads 30.0° within 0.1°`, () => {
    const names = Object.keys(FLANKS) as (keyof typeof FLANKS)[];
    const read = hovers(names);
    const off = names.flatMap((name) => {
      const slope = read[name]!.reading!.geo!.slope_deg!;
      return Math.abs(slope - CONE.slope) <= 0.1 ? [] : [`the ${name} flank reads ${slope}°`];
    });
    expect(off, `every flank reads ${CONE.slope}.0° within 0.1°`).toEqual([]);
  }, TIMEOUT);

  it(`${AC3} the planted reader that keeps the exaggeration, slope_keeps_exaggeration, gives 60.0° and fails`, () => {
    const slope = hovers(['east'], 'slope_keeps_exaggeration')['east']!.reading!.geo!.slope_deg!;
    expect(Math.abs(slope - CONE.slope), `the planted reader reads ${slope}°, which the criterion must refuse`).toBeGreaterThan(0.1);
    expect(Math.abs(slope - PLANTED_SLOPE), `the planted reader gives ${PLANTED_SLOPE.toFixed(1)}°`).toBeLessThanOrEqual(0.1);
  }, TIMEOUT);
});
