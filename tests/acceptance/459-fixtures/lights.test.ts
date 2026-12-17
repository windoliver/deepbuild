import { describe, expect, it } from 'vitest';
import { AC, FAITHFUL, TIMEOUT, commitNumber, expectShippedLightFixture, obj, oracleOf, pointSunFixture, probeOf, rectFixture, rowOf, runLane, show, spotFixture, toolOf, within, world, writeOracleSuite, type JsonObject, type Stub, type World } from './helpers.ts';

const TOOL = 'outside-1';
const DISTANCE_2 = /(?<![\d.])2(?:\.0+)?(?![\d.])/;

function lightRow(fixture: (w: World, tools: string[]) => JsonObject, stub: Stub, n: number): JsonObject {
  const w = world();
  const made = fixture(w, [TOOL]);
  writeOracleSuite(w, [made], [{ name: TOOL, kind: 'outside', stub }]);
  return rowOf(runLane(w, 'oracle', commitNumber(n)), String(made['name']));
}

function expectReadings(row: JsonObject, readings: Record<string, number>, relative: number): void {
  const sides: [JsonObject, string][] = [[toolOf(row, TOOL), TOOL], [obj(oracleOf(row)['ours'], 'oracle.ours'), 'ours']];
  for (const [side, what] of sides) {
    for (const [name, expected] of Object.entries(readings)) {
      const probe = probeOf(side, name, what);
      within(probe['reading'], expected, relative, `${what}'s ${name}`);
      expect(probe['verdict'], `${what}'s ${name} passes (${show(probe)})`).toBe('PASS');
    }
  }
  expect(row['verdict'], `${String(row['fixture'])} passes (${show(row, 1500)})`).toBe('PASS');
}

function expectProbeFails(row: JsonObject, name: string, reading: number, relative: number, named: (string | RegExp)[]): void {
  const probe = probeOf(toolOf(row, TOOL), name, TOOL);
  within(probe['reading'], reading, relative, `${TOOL}'s ${name}`);
  expect(probe['verdict'], `${TOOL}'s ${name} fails (${show(probe)})`).toBe('FAIL');
  const reason = String(probe['reason'] ?? '');
  for (const part of named) {
    if (typeof part === 'string') expect(reason, `${TOOL}'s ${name} reason names ${part}`).toContain(part);
    else expect(reason, `${TOOL}'s ${name} reason names the distance`).toMatch(part);
  }
  expect(row['verdict'], `${String(row['fixture'])} fails (${show(row, 1500)})`).toBe('FAIL');
}

describe(`${AC[13]} a point light and a sun read the issue's illuminance on the floor`, () => {
  it(`${AC[13]} against a stub runner a 12.566 lm point light reads 1 lx at 1 m and 0.25 lx at 2 m, and a 100 lx sun reads 100 lx at both, within 1%`, () => {
    expectShippedLightFixture('parity/oracle/light-point-sun', 'light.point@1', { power: 12.566 }, [
      { name: 'point-1m', expected: 1, within: 0.01, distance: 1 },
      { name: 'point-2m', expected: 0.25, within: 0.01, distance: 2 },
    ]);
    expectShippedLightFixture('parity/oracle/light-point-sun', 'light.sun@1', { illuminance: 100 }, [
      { name: 'sun-1m', expected: 100, within: 0.01, distance: 1 },
      { name: 'sun-2m', expected: 100, within: 0.01, distance: 2 },
    ]);
    const row = lightRow(pointSunFixture, FAITHFUL(TOOL), 20);
    expectReadings(row, { 'point-1m': 1, 'point-2m': 0.25, 'sun-1m': 100, 'sun-2m': 100 }, 0.01);
  }, TIMEOUT);

  it(`${AC[13]} a stub with inverse-distance falloff reads 0.5 lx at 2 m and fails, naming the light and the distance`, () => {
    const row = lightRow(pointSunFixture, { ...FAITHFUL(TOOL), falloff: 'inverse-distance' }, 21);
    expectProbeFails(row, 'point-2m', 0.5, 0.01, ['bulb', DISTANCE_2]);
  }, TIMEOUT);
});

describe(`${AC[14]} a spot reads the issue's illuminance, and a tool counting cone flux is handed 0.8418 lm`, () => {
  it(`${AC[14]} a 12.566 lm spot with inner and outer 30 degrees reads 1 lx at 1 m and 0.25 lx at 2 m within 1%, through a tool whose translation states 0.8418 lm inside the cone`, () => {
    expectShippedLightFixture('parity/oracle/light-spot', 'light.spot@1', { power: 12.566, inner: 30, outer: 30 }, [
      { name: 'spot-1m', expected: 1, within: 0.01, distance: 1 },
      { name: 'spot-2m', expected: 0.25, within: 0.01, distance: 2 },
    ]);
    const row = lightRow(spotFixture, { ...FAITHFUL(TOOL), spot: 'cone', spot_translation: 'converted' }, 22);
    expectReadings(row, { 'spot-1m': 1, 'spot-2m': 0.25 }, 0.01);
  }, TIMEOUT);

  it(`${AC[14]} a stub translation that hands a cone-flux tool 12.566 lm reads 14.93 lx at 1 m and fails, naming the light and the convention`, () => {
    const row = lightRow(spotFixture, { ...FAITHFUL(TOOL), spot: 'cone', spot_translation: 'unconverted' }, 23);
    expectProbeFails(row, 'spot-1m', 14.93, 0.01, ['downlight', 'power inside the cone']);
  }, TIMEOUT);
});

describe(`${AC[15]} a rect light reads the issue's illuminance as its size changes`, () => {
  it(`${AC[15]} an 800 lm rect light reads 235.1 lx 1 m under its centre at 0.5 by 0.5 m and 191.6 lx at 1 by 1 m, within 2%`, () => {
    expectShippedLightFixture('parity/oracle/light-rect', 'light.area@1', { power: 800, shape: 'rect' }, [
      { name: 'rect-0.5-1m', expected: 235.1, within: 0.02, distance: 1 },
      { name: 'rect-1-1m', expected: 191.6, within: 0.02, distance: 1 },
    ]);
    const row = lightRow(rectFixture, { ...FAITHFUL(TOOL), area: 'power' }, 24);
    expectReadings(row, { 'rect-0.5-1m': 235.1, 'rect-1-1m': 191.6 }, 0.02);
  }, TIMEOUT);

  it(`${AC[15]} a stub translation that keeps the emitter's radiance as it grows reads 766.3 lx and fails, naming the light and the convention`, () => {
    const row = lightRow(rectFixture, { ...FAITHFUL(TOOL), area: 'radiance', radiance_size: [0.5, 0.5] }, 25);
    expectProbeFails(row, 'rect-1-1m', 766.3, 0.02, ['panel', 'radiance kept as its size changes']);
  }, TIMEOUT);
});
