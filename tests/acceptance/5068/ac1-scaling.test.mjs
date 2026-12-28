import assert from 'node:assert/strict';
import { loadavg } from 'node:os';
import { before, describe, test } from 'node:test';
import { ID, ONE_THREAD, builtDeepShow, deepShowCallMs, median } from './helpers.mjs';

const TIMEOUT = 3 * 3_600_000;
const SMALL = 1_248;
const LARGE = 9_998;
const RUNS = 5;
const MOST = 2 * (LARGE / SMALL);

describe(`${ID[1]} the deep_show call grows linearly with the scene's items, not quadratically`, () => {
  before(() => { builtDeepShow(); }, { timeout: TIMEOUT });

  test(`${ID[1]} eight times the boxes cost the deep_show call at most twice linear, ${MOST.toFixed(0)}x, at DEEP_THREADS=1, where one walk per item costs about 64x`, () => {
    const env = ONE_THREAD();
    deepShowCallMs(SMALL, env);
    const small = [], large = [];
    for (let k = 0; k < RUNS; k++) {
      small.push(deepShowCallMs(SMALL, env));
      large.push(deepShowCallMs(LARGE, env));
    }
    const ratio = median(large) / median(small);
    const shown = `deep_show call ms at ${SMALL} boxes ${small.map((x) => x.toFixed(0)).join(', ')}, at ${LARGE} boxes ${large.map((x) => x.toFixed(0)).join(', ')}: medians' ratio ${ratio.toFixed(1)} against ${MOST.toFixed(0)}; load ${loadavg()[0].toFixed(1)}`;
    console.log(shown);
    assert.ok(median(small) > 0, `INCONCLUSIVE: the small scene's deep_show call read no time over an empty run: ${shown}`);
    assert.ok(ratio <= MOST, `FAIL: ${shown}`);
  }, { timeout: TIMEOUT });
});
