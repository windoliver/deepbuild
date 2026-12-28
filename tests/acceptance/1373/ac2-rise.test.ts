import { describe, expect, it } from 'vitest';
import {
  RELIEF, Script, TERRACE, TIMEOUT, fmt, measureIn, notPresented, readingText, runShow, scenario, show, terraces, toScreen, useShow, useTemp, type Measure,
  type Planted,
} from './helpers.ts';

const AC2 = 'AC2 #1373.3f22fac1';
const bin = useShow();
const temp = useTemp();

function rise(planted?: Planted): Measure {
  const f = terraces(4);
  const s = new Script();
  const shown = s.present(f.id, f.document);
  const on = s.measure(true);
  s.click(toScreen(f.cam, TERRACE.low));
  const second = s.click(toScreen(f.cam, TERRACE.high));
  const answer = runShow(bin(), scenario(temp(), f.id, f.size, s.calls, planted ? { planted } : {}), `AC2 the terraces${planted ? ` with ${planted}` : ''}`);
  expect(answer.ok, `deep-show run takes the scenario: ${show(answer.raw, 2000)}`).toBe(true);
  const r = answer.replies;
  expect(notPresented(r[shown]), `the terraces, drawn at exaggerate ${RELIEF}, are presented`).toBe('');
  expect(measureIn(r[on]).on, 'the viewer\'s setting turns the tool on').toBe(true);
  const m = measureIn(r[second]);
  expect([m.a?.item, m.b?.item], `the two clicks place A on the low terrace and B on the high one: ${readingText(m)}`).toEqual(['ground', 'ground']);
  expect(Math.abs(m.a!.point[0] - TERRACE.low[0]) < 200 && Math.abs(m.b!.point[0] - TERRACE.high[0]) < 200, `A and B lie on the flat terraces: A ${fmt(m.a!.point)}, B ${fmt(m.b!.point)}`).toBe(true);
  expect(m.reading?.rise_m, `the reading's rise_m is a number: ${readingText(m)}`).toEqual(expect.any(Number));
  return m;
}

describe(`${AC2} on a plate with exaggerate: 3, a 300 m real rise reads 300 m`, () => {
  it(`${AC2} two picks on terraces whose source heights differ by 300 m read a rise of 300 m within 1 m`, () => {
    const m = rise();
    expect(Math.abs(Math.abs(m.reading!.rise_m!) - TERRACE.rise), `the rise reads ${m.reading!.rise_m} m, not ${TERRACE.rise} m within 1 m`).toBeLessThanOrEqual(1);
  }, TIMEOUT);

  it(`${AC2} the planted reader that keeps the exaggeration, rise_keeps_exaggeration, gives 900 m and fails`, () => {
    const m = rise('rise_keeps_exaggeration');
    expect(Math.abs(Math.abs(m.reading!.rise_m!) - TERRACE.rise), `the planted reader reads ${m.reading!.rise_m} m, which the criterion must refuse`).toBeGreaterThan(1);
    expect(Math.abs(Math.abs(m.reading!.rise_m!) - RELIEF * TERRACE.rise), `the planted reader gives ${RELIEF * TERRACE.rise} m`).toBeLessThanOrEqual(1);
  }, TIMEOUT);
});
