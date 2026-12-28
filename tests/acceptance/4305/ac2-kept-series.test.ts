import { describe, expect, it } from 'vitest';
import {
  CRITERIA, DOC, ONE_ELEMENT, TIMEOUT, keptOf, oneOutputScene, playBakeCall, playDrop, plantedIn, prebuildShow, presented, runShow, scenario,
  show, showBin, showCall, useTemp, type JsonObject, type Planted4305,
} from './helpers.ts';

prebuildShow(['full']);
const ID = CRITERIA[2];
const temp = useTemp();
const UNKEPT = ['linear', 'angular', 'contact_impulse'];

function keptIn(scene: JsonObject, what: string, planted?: Planted4305): Record<string, string[]> {
  const d = DOC(4320);
  const [shown, baked] = runShow(showBin('full'), plantedIn(scenario(temp(), [d], [showCall(d, scene), playBakeCall(d)]), planted), what);
  presented(shown, what);
  return keptOf(baked, `${what}: play_bake`);
}

function oneSeriesProblems(kept: Record<string, string[]>): string[] {
  const n = Object.keys(kept).length;
  return n === 1 && kept[ONE_ELEMENT] ? [] : [`the 800 bodies with one output on ${ONE_ELEMENT} keep ${n} series, not 1: ${show(Object.keys(kept).slice(0, 5))}`];
}

describe(`${ID} play's bake keeps a series only for a body an output reads, and no velocity or contact impulse`, () => {
  it(`${ID} in the drop's bake the static ground has no series and no kept state holds a velocity or a contact impulse`, () => {
    const kept = keptIn(playDrop(), 'the drop');
    expect(Object.keys(kept).length, 'the drop\'s 800 read bodies each keep a series').toBe(800);
    expect(Object.hasOwn(kept, 'ground'), 'the static ground, which nothing reads, has no series').toBe(false);
    const holding = Object.entries(kept).filter(([, f]) => f.some((x) => UNKEPT.includes(x)));
    expect(holding.map(([b, f]) => `${b}: ${f.join(',')}`).slice(0, 5), 'no kept state holds a velocity or a contact impulse').toEqual([]);
  }, TIMEOUT);

  it(`${ID} the same 800 bodies with one output on one element, ${ONE_ELEMENT}, keep one series`, () => {
    expect(oneSeriesProblems(keptIn(oneOutputScene(), `the drop with one output on ${ONE_ELEMENT}`)), 'one series').toEqual([]);
  }, TIMEOUT);

  it(`${ID} (twin) a planted bake that keeps every body's fails, naming the count`, () => {
    const problems = oneSeriesProblems(keptIn(oneOutputScene(), 'the one-output drop, planted play_bake_keeps_every_body', 'play_bake_keeps_every_body'));
    expect(problems.length, 'play_bake_keeps_every_body fails the judge that passes the real bake').toBeGreaterThan(0);
    expect(problems.some((p) => /keep 801 series/.test(p)), `a failure names the count: ${problems.join('; ')}`).toBe(true);
  }, TIMEOUT);
});
