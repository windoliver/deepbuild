import { describe, expect, it } from 'vitest';
import { CHAIR, CHAIR_PARTS, CRATE_HALF, CRATE_VOLUME, TURNED_CRATE, assetScene, fromAsset, staticWorld } from './fixtures.ts';
import { AC, TIMEOUT, agreeCall, agreePasses, agreedOf, builtOf, builtShape, builtShapesCall, physicsOn, prebuild, show, type JsonObject } from './helpers.ts';

prebuild();

const crate = () => assetScene([TURNED_CRATE], { crate_w: staticWorld({ crate: { kind: 'box', from: fromAsset(TURNED_CRATE, 'crate') } }) });
const chair = () => assetScene([CHAIR], { chair_w: staticWorld({ chair: { kind: 'box', from: fromAsset(CHAIR, CHAIR_PARTS) } }) });
const halfOf = (s: JsonObject, what: string): number[] => {
  const h = s['half'];
  expect(Array.isArray(h) && h.length === 3 && h.every((x) => typeof x === 'number'), `${what} has three half extents: ${show(s)}`).toBe(true);
  return h as number[];
};

describe(`${AC[6]} box {from} fits the oriented bounds of a crate and each part of a chair`, () => {
  it(`${AC[6]} a crate turned 30° gets a box whose half extents are within 1 mm of its oriented bounds and which passes physics.agree, and a chair's seat and four legs give 5 boxes that pass it`, () => {
    const c = crate();
    const k = chair();
    const [crateBuilt, crateAgreed, chairBuilt, chairAgreed] = physicsOn([builtShapesCall(c), agreeCall(c, ['crate']), builtShapesCall(k), agreeCall(k, ['chair'])]);
    const half = halfOf(builtShape(builtOf(crateBuilt, 'the turned crate'), 'crate', 'box', 'the turned crate'), 'the crate\'s box');
    const sorted = [...half].sort((a, b) => a - b);
    const want = [...CRATE_HALF].sort((a, b) => a - b);
    expect(sorted.map((h, i) => Math.abs(h - want[i]!)).filter((d) => d > 0.001), `the crate's box half extents ${show(half)} are within 1 mm of ${show(CRATE_HALF)}`).toEqual([]);
    agreePasses(agreedOf(crateAgreed, 'the crate\'s box'), 'the crate\'s box');
    const compound = builtShape(builtOf(chairBuilt, 'the chair'), 'chair', 'compound', 'the chair');
    const kids = Array.isArray(compound['children']) ? (compound['children'] as JsonObject[]) : [];
    expect(kids.map((x) => x['kind']), 'the chair is 5 boxes, one per part').toEqual(Array(5).fill('box'));
    agreePasses(agreedOf(chairAgreed, 'the chair\'s boxes'), 'the chair\'s boxes');
  }, TIMEOUT);

  it(`${AC[6]} a planted fit taking the axis-aligned bounds of the turned crate (box_axis_aligned) gives over 1.3 times the oriented box's volume and fails physics.agree, naming the shape`, () => {
    const c = crate();
    const [built, agreed] = physicsOn([builtShapesCall(c), agreeCall(c, ['crate'])], 'box_axis_aligned');
    const half = halfOf(builtShape(builtOf(built, 'the planted fit'), 'crate', 'box', 'the planted fit'), 'the planted box');
    expect(8 * half[0]! * half[1]! * half[2]!, 'the planted fit holds over 1.3 times the oriented box\'s volume').toBeGreaterThan(1.3 * CRATE_VOLUME);
    const a = agreedOf(agreed, 'the planted fit');
    expect(a.verdict, `physics.agree fails the planted fit: ${show(a.raw)}`).toBe('FAIL');
    expect(a.failures.filter((f) => f['shape'] === 'crate').length, `a failure names the shape crate: ${show(a.failures.slice(0, 5))}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
