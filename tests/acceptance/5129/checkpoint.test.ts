import { describe, expect, it } from 'vitest';
import {
  FIFTH, MOVING_ROUNDTRIP_TIMES, PLANT_FEATURE, TIMEOUT, bench, facts, inconclusive, judgedRoundtrip, loaded, measuredRoundtrips, median,
  restoreFailures, runsText, show, sizeFailures, tilde, tree, verdictText,
} from './helpers.ts';

const AC1 = 'AC1 #5129';
const AC2 = 'AC2 #5129';
const AC3 = 'AC3 #5129';
const SCENES = ['pile', 'moving', 'portability'] as const;

describe(`${AC1} the 200-box pile stack(5, 8, 5) after 120 steps against #4379's merge base`, () => {
  it(`${AC1} the pile's checkpoint is at most a fifth of the merge base's bincode 1 world as base64 JSON`, () => {
    const failures = sizeFailures(facts(tree('mergebase'), 'pile'), facts(tree('head'), 'pile'), 'pile');
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC1} on a reference Mac the pile's checkpoint + restore p50 is at most a fifth of the merge base's, and the same judge fails the merge base's own roundtrip`, async () => {
    const b = await bench();
    const r = measuredRoundtrips();
    const limit = median(r.mergebase_pile.runs) / FIFTH;
    const verdict = judgedRoundtrip(b, limit, r.head_pile, r.fingerprint);
    const twin = judgedRoundtrip(b, limit, r.mergebase_pile, r.fingerprint);
    const reading = `${runsText('merge base', r.mergebase_pile)}; ${runsText('head', r.head_pile)}; limit ${limit.toFixed(4)} ms; ${verdictText('head', verdict)}; ${verdictText('twin', twin)}; machine ${show(r.fingerprint)}`;
    console.log(`${AC1}: ${tilde(reading)}`);
    if (verdict.status === 'FAIL') expect.fail(`FAIL: ${tilde(reading)}`);
    if (verdict.status !== 'PASS' || loaded(r.mergebase_pile)) inconclusive(reading);
    if (twin.status !== 'FAIL') inconclusive(`the merge base's own roundtrip isn't failed by the same judge, so this run decides nothing: ${reading}`);
  }, TIMEOUT);
});

describe(`${AC2} #4379's moving pile checkpointed at step 120 against the merge base`, () => {
  it(`${AC2} the moving pile's checkpoint is at least ${FIFTH}x smaller than the merge base's bincode 1 world as base64 JSON`, () => {
    const failures = sizeFailures(facts(tree('mergebase'), 'moving'), facts(tree('head'), 'moving'), 'moving pile');
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC1} ${AC2} the size judge fails the merge base's own checkpoint of the pile and of the moving pile`, () => {
    const pile = facts(tree('mergebase'), 'pile');
    const moving = facts(tree('mergebase'), 'moving');
    expect(sizeFailures(pile, pile, 'pile').length, 'the merge base\'s pile checkpoint fails on size').toBeGreaterThan(0);
    expect(sizeFailures(moving, moving, 'moving pile').length, 'the merge base\'s moving pile checkpoint fails on size').toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC2} on a reference Mac the moving pile's checkpoint + restore takes at most ${MOVING_ROUNDTRIP_TIMES}x the merge base's, and the same judge fails the merge base's roundtrip done four times`, async () => {
    const b = await bench();
    const r = measuredRoundtrips();
    const limit = MOVING_ROUNDTRIP_TIMES * median(r.mergebase_moving.runs);
    const verdict = judgedRoundtrip(b, limit, r.head_moving, r.fingerprint);
    const twin = judgedRoundtrip(b, limit, r.twin_moving, r.fingerprint);
    const reading = `${runsText('merge base', r.mergebase_moving)}; ${runsText('head', r.head_moving)}; ${runsText('fourfold twin', r.twin_moving)}; limit ${limit.toFixed(4)} ms; ${verdictText('head', verdict)}; ${verdictText('twin', twin)}; machine ${show(r.fingerprint)}`;
    console.log(`${AC2}: ${tilde(reading)}`);
    if (verdict.status === 'FAIL') expect.fail(`FAIL: ${tilde(reading)}`);
    if (verdict.status !== 'PASS' || loaded(r.mergebase_moving)) inconclusive(reading);
    if (twin.status !== 'FAIL') inconclusive(`the fourfold twin isn't failed by the same judge, so this run decides nothing: ${reading}`);
  }, TIMEOUT);
});

describe(`${AC3} a restored world steps on as the straight run, bit for bit`, () => {
  it(`${AC3} the pile, the moving pile and #2012's portability scene restored into a fresh and a rolled-back backend step 120 steps as the straight run`, () => {
    const failures = SCENES.flatMap((scene) => restoreFailures(facts(tree('head'), scene), scene));
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC3} a planted codec that drops the warm-start impulses (feature ${PLANT_FEATURE}) fails the same judge on the pile and the moving pile`, () => {
    const plant = tree('plant');
    for (const scene of ['pile', 'moving'] as const) {
      const failures = restoreFailures(facts(plant, scene), scene);
      expect(failures.length, `the planted codec's ${scene} restore: ${show(facts(plant, scene))}`).toBeGreaterThan(0);
    }
  }, TIMEOUT);
});
