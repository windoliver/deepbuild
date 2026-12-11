import { describe, expect, it } from 'vitest';
import { CRATE_VOLUME, TURNED_CRATE, assetScene, fromAsset, staticWorld } from '../927/fixtures.ts';
import { AC, TIMEOUT, agreeCall, agreedOf, builtOf, builtShape, builtShapesCall, show, type JsonObject } from '../927/helpers.ts';
import { envPlantsOn, prebuildWithEnvPlants } from './env-plants.ts';

prebuildWithEnvPlants();

const crate = () => assetScene([TURNED_CRATE], { crate_w: staticWorld({ crate: { kind: 'box', from: fromAsset(TURNED_CRATE, 'crate') } }) });
const halfOf = (s: JsonObject, what: string): number[] => {
  const h = s['half'];
  expect(Array.isArray(h) && h.length === 3 && h.every((x) => typeof x === 'number'), `${what} has three half extents: ${show(s)}`).toBe(true);
  return h as number[];
};

describe(`${AC[6]} box {from} fits the oriented bounds of a crate and each part of a chair (redraft 5297)`, () => {
  it(`${AC[6]} a planted fit taking the axis-aligned bounds of the turned crate (box_axis_aligned) gives over 1.3 times the oriented box's volume and fails physics.agree, naming the shape (redraft 5297)`, () => {
    const c = crate();
    const [built, agreed] = envPlantsOn([builtShapesCall(c), agreeCall(c, ['crate'])], 'box_axis_aligned');
    const half = halfOf(builtShape(builtOf(built, 'the planted fit'), 'crate', 'box', 'the planted fit'), 'the planted box');
    expect(8 * half[0]! * half[1]! * half[2]!, 'the planted fit holds over 1.3 times the oriented box\'s volume').toBeGreaterThan(1.3 * CRATE_VOLUME);
    const a = agreedOf(agreed, 'the planted fit');
    expect(a.verdict, `physics.agree fails the planted fit: ${show(a.raw)}`).toBe('FAIL');
    expect(a.failures.filter((f) => f['shape'] === 'crate').length, `a failure names the shape crate: ${show(a.failures.slice(0, 5))}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
