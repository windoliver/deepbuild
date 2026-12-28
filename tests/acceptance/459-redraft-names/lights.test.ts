import { describe, expect, it } from 'vitest';
import {
  AC, POINT_SUN, RECT, SPOT, TIMEOUT, buildDeepShow, commitId, documentOf, forTool, isObject, namesDistance, near, oracleWorld,
  oursSide, probeOf, rowOf, runLane, shippedFixture, shippedProbe, shippedSuite, show, toolSide, type Behavior, type JsonObject,
} from './helpers.ts';

const TOOL = 'outside-1';

function lightItem(fixture: JsonObject, probe: JsonObject): JsonObject {
  const document = documentOf(fixture);
  const items = Array.isArray(document['items']) ? document['items'] : Object.values(isObject(document['items']) ? document['items'] : {});
  const found = items.find((item) => isObject(item) && item['id'] === probe['light']);
  expect(found, `${String(fixture['name'])}'s document holds the light ${String(probe['light'])} its probe ${String(probe['name'])} names`).toBeDefined();
  return found as JsonObject;
}

function expectShippedProbe(fixture: JsonObject, name: string, expected: number, within: number, distance: number): JsonObject {
  const probe = shippedProbe(fixture, name);
  expect({ expected: probe['expected'], within: probe['within'], distance: probe['distance'] }, `${String(fixture['name'])}'s probe ${name}`).toEqual({ expected, within, distance });
  return probe;
}

function lightRun(fixtureName: string, behavior: Behavior = {}): { fixture: JsonObject; row: JsonObject; tool: JsonObject; ours: JsonObject } {
  const shipped = shippedSuite();
  const fixture = shippedFixture(shipped, fixtureName);
  buildDeepShow();
  const w = oracleWorld(shipped, [forTool(fixture, TOOL)], { [TOOL]: { kind: 'outside', behavior } });
  const row = rowOf(runLane(w, 'oracle', { commit: commitId(1) }), fixtureName);
  return { fixture, row, tool: toolSide(row, TOOL), ours: oursSide(row) };
}

function expectReads(side: JsonObject, sideName: string, readings: Record<string, number>, relative: number): void {
  for (const [name, value] of Object.entries(readings)) {
    const probe = probeOf(side, name);
    expect(near(probe['reading'], value, relative), `${sideName}'s ${name} reads ${value} within ${relative * 100}%: ${show(probe)}`).toBe(true);
    expect(probe['verdict'], `${sideName}'s ${name}: ${show(probe)}`).toBe('PASS');
  }
}

describe(`${AC[13]} a point light of 4π lm reads 1 lx at 1 m and 0.25 lx at 2 m, a 100 lx sun 100 lx at both`, () => {
  it(`${AC[13]} against a matching stub the shipped point-and-sun fixture reads 1, 0.25, 100 and 100 lx on both sides, each within 1%, and passes`, () => {
    const shipped = shippedSuite();
    const fixture = shippedFixture(shipped, POINT_SUN);
    const point = expectShippedProbe(fixture, 'point-1m', 1, 0.01, 1);
    expectShippedProbe(fixture, 'point-2m', 0.25, 0.01, 2);
    const sun = expectShippedProbe(fixture, 'sun-1m', 100, 0.01, 1);
    expectShippedProbe(fixture, 'sun-2m', 100, 0.01, 2);
    const pointLight = lightItem(fixture, point);
    const sunLight = lightItem(fixture, sun);
    expect(String(pointLight['kind'])).toBe('light.point@1');
    expect(near((pointLight['params'] as JsonObject)['power'], 4 * Math.PI, 1e-3), show(pointLight)).toBe(true);
    expect(String(sunLight['kind'])).toBe('light.sun@1');
    expect((sunLight['params'] as JsonObject)['illuminance']).toBe(100);

    const { row, tool, ours } = lightRun(POINT_SUN);
    const readings = { 'point-1m': 1, 'point-2m': 0.25, 'sun-1m': 100, 'sun-2m': 100 };
    expectReads(ours, 'ours', readings, 0.01);
    expectReads(tool, TOOL, readings, 0.01);
    expect(row['verdict'], show(row, 3000)).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[13]} a stub with inverse-distance falloff reads 0.5 lx at 2 m and fails, naming the light and the distance`, () => {
    const { fixture, row, tool } = lightRun(POINT_SUN, { falloff: 'inverse_distance' });
    const light = String(shippedProbe(fixture, 'point-2m')['light']);
    const probe = probeOf(tool, 'point-2m');
    expect(near(probe['reading'], 0.5, 0.01), show(probe)).toBe(true);
    expect(probe['verdict'], show(probe)).toBe('FAIL');
    const reason = String(probe['reason'] ?? '');
    expect(reason.includes(light), `the reason names the light ${light}: ${reason}`).toBe(true);
    expect(namesDistance(reason, 2), `the reason names the distance, 2 m: ${reason}`).toBe(true);
    expect(row['verdict'], show(row, 3000)).toBe('FAIL');
  }, TIMEOUT);
});

describe(`${AC[14]} a 12.566 lm spot with a 30° cone reads 1 lx at 1 m and 0.25 lx at 2 m`, () => {
  it(`${AC[14]} against a stub that counts cone flux the shipped spot fixture reads 1 and 0.25 lx on its axis on both sides, each within 1%, and passes`, () => {
    const shipped = shippedSuite();
    const fixture = shippedFixture(shipped, SPOT);
    const probe = expectShippedProbe(fixture, 'spot-1m', 1, 0.01, 1);
    expectShippedProbe(fixture, 'spot-2m', 0.25, 0.01, 2);
    const spot = lightItem(fixture, probe);
    const params = spot['params'] as JsonObject;
    expect(String(spot['kind'])).toBe('light.spot@1');
    expect(near(params['power'], 12.566, 1e-4) && params['inner'] === 30 && params['outer'] === 30, show(spot)).toBe(true);

    const { row, tool, ours } = lightRun(SPOT);
    const readings = { 'spot-1m': 1, 'spot-2m': 0.25 };
    expectReads(ours, 'ours', readings, 0.01);
    expectReads(tool, TOOL, readings, 0.01);
    expect(row['verdict'], show(row, 3000)).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[14]} a stub translation that hands a cone-flux tool 12.566 lm reads 14.93 lx at 1 m and fails, naming the light and the convention`, () => {
    const { fixture, row, tool } = lightRun(SPOT, { spot: 'sphere_flux_as_cone_flux' });
    const light = String(shippedProbe(fixture, 'spot-1m')['light']);
    const probe = probeOf(tool, 'spot-1m');
    expect(near(probe['reading'], 14.93, 0.01), show(probe)).toBe(true);
    expect(probe['verdict'], show(probe)).toBe('FAIL');
    const reason = String(probe['reason'] ?? '');
    expect(reason.includes(light), `the reason names the light ${light}: ${reason}`).toBe(true);
    expect(reason.includes('cone_flux'), `the reason names the convention the stub's translation record states, cone_flux: ${reason}`).toBe(true);
    expect(row['verdict'], show(row, 3000)).toBe('FAIL');
  }, TIMEOUT);
});

describe(`${AC[15]} an 800 lm rect light reads 235.1 lx at 0.5 × 0.5 m and 191.6 lx at 1 × 1 m`, () => {
  it(`${AC[15]} against a stub that keeps the emitter's power the shipped rect fixture reads 235.1 and 191.6 lx 1 m under its centre on both sides, each within 2%, and passes`, () => {
    const shipped = shippedSuite();
    const fixture = shippedFixture(shipped, RECT);
    const probe = expectShippedProbe(fixture, 'rect-0.5-1m', 235.1, 0.02, 1);
    expectShippedProbe(fixture, 'rect-1-1m', 191.6, 0.02, 1);
    const rect = lightItem(fixture, probe);
    const params = rect['params'] as JsonObject;
    expect(String(rect['kind'])).toBe('light.area@1');
    expect({ shape: params['shape'], power: params['power'] }, show(rect)).toEqual({ shape: 'rect', power: 800 });

    const { row, tool, ours } = lightRun(RECT);
    const readings = { 'rect-0.5-1m': 235.1, 'rect-1-1m': 191.6 };
    expectReads(ours, 'ours', readings, 0.02);
    expectReads(tool, TOOL, readings, 0.02);
    expect(row['verdict'], show(row, 3000)).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[15]} a stub translation that keeps the emitter's radiance as it grows reads 766.3 lx at 1 × 1 m and fails, naming the light and the convention`, () => {
    const { fixture, row, tool } = lightRun(RECT, { area: 'radiance_kept', radiance_from_size: [0.5, 0.5] });
    const light = String(shippedProbe(fixture, 'rect-1-1m')['light']);
    const probe = probeOf(tool, 'rect-1-1m');
    expect(near(probe['reading'], 766.3, 0.01), show(probe)).toBe(true);
    expect(probe['verdict'], show(probe)).toBe('FAIL');
    const reason = String(probe['reason'] ?? '');
    expect(reason.includes(light), `the reason names the light ${light}: ${reason}`).toBe(true);
    expect(reason.includes('radiance_kept'), `the reason names the convention the stub's translation record states, radiance_kept: ${reason}`).toBe(true);
    expect(row['verdict'], show(row, 3000)).toBe('FAIL');
  }, TIMEOUT);
});
