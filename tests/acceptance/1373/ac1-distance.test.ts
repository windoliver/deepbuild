import { describe, expect, it } from 'vitest';
import {
  EXPECTED_KM, PICKS, Script, TIMEOUT, flatMap, fmt, geoKm, measureIn, metresPerPx, notPresented, onPlate, readingText, runShow, scenario, show, snapClearance,
  toScreen, useShow, useTemp, type Fixture, type MapKind, type Measure, type Planted,
} from './helpers.ts';

const AC1 = 'AC1 #1373.747dacae';
const bin = useShow();
const temp = useTemp();

function measured(f: Fixture, planted?: Planted): Measure {
  const targets = PICKS.map((p) => onPlate(f.map, p));
  const clear = 16 * metresPerPx(f.cam);
  targets.forEach((t, i) => {
    expect(snapClearance(f.plate, t), `the fixture: ${show(PICKS[i])} at ${fmt(t)} m on the plate lies at least 16 px from every sample, edge midpoint and cell centre`).toBeGreaterThanOrEqual(clear);
    expect(Math.abs(t[0]) < f.plate.size[0] / 2 - 400 && Math.abs(t[1]) < f.plate.size[1] / 2 - 400, `the fixture: ${show(PICKS[i])} lies on the plate`).toBe(true);
  });
  const clicks = targets.map(([x, z]) => toScreen(f.cam, [x, 0, z]));
  const s = new Script();
  const shown = s.present(f.id, f.document);
  const on = s.measure(true);
  const first = s.click(clicks[0]!);
  const second = s.click(clicks[1]!);
  const answer = runShow(bin(), scenario(temp(), f.id, f.size, s.calls, planted ? { planted } : {}), `AC1 ${f.map.kind}${planted ? ` with ${planted}` : ''}`);
  expect(answer.ok, `deep-show run takes the scenario: ${show(answer.raw, 2000)}`).toBe(true);
  const r = answer.replies;
  expect(notPresented(r[shown]), `the ${f.map.kind} plate, a document that offers the measure tool, is presented`).toBe('');
  expect(measureIn(r[on]).on, `the viewer's setting turns the tool on: ${readingText(measureIn(r[on]))}`).toBe(true);
  expect(measureIn(r[first]).a?.item, `the first click places A on the plate: ${readingText(measureIn(r[first]))}`).toBe('ground');
  const m = measureIn(r[second]);
  expect([m.a?.item, m.b?.item], `the two clicks place A and B on the plate: ${readingText(m)}`).toEqual(['ground', 'ground']);
  const off = [m.a!, m.b!].map((p, i) => Math.hypot(p.point[0] - targets[i]![0], p.point[2] - targets[i]![1]));
  expect(Math.max(...off), `A and B lie where the map puts ${show(PICKS)}: A ${fmt(m.a!.point)}, B ${fmt(m.b!.point)}`).toBeLessThanOrEqual(metresPerPx(f.cam));
  return m;
}

describe(`${AC1} two picks at 34°N, 108°E and 34°N, 112°E read 368.7 km through the projection's inverse`, () => {
  for (const [n, kind] of [[1, 'albers'], [2, 'mercator']] as [number, MapKind][]) {
    it(`${AC1} on ${kind}, the two picks read 368.7 km within 0.1 km`, () => {
      expect(Math.abs(geoKm(PICKS[0], PICKS[1]) - EXPECTED_KM), 'the fixture: the closed form of geo_km between the picks').toBeLessThanOrEqual(0.1);
      const m = measured(flatMap(n, kind));
      expect(m.reading?.km, `the reading's km is a number: ${readingText(m)}`).toEqual(expect.any(Number));
      expect(Math.abs(m.reading!.km! - EXPECTED_KM), `on ${kind} the picks read ${m.reading!.km} km, not ${EXPECTED_KM} within 0.1 km`).toBeLessThanOrEqual(0.1);
    }, TIMEOUT);
  }

  it(`${AC1} the planted reader of document units, measure_document_units, reads differently and fails`, () => {
    const m = measured(flatMap(3, 'albers'), 'measure_document_units');
    expect(m.reading?.km, `the planted reader reads a number: ${readingText(m)}`).toEqual(expect.any(Number));
    expect(Math.abs(m.reading!.km! - EXPECTED_KM), `the planted reader of document units reads ${m.reading!.km} km, which the criterion must refuse`).toBeGreaterThan(0.1);
  }, TIMEOUT);
});
