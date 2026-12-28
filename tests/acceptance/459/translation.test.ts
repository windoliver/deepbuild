import { expect, it } from 'vitest';
import {
  AC, TIMEOUT, TOOL, arr, comparisonOf, darkerPaint, fixtureName, lightFixtures, obj, oracleWorld, reasonOf, rowOf, runOracle, setPlan,
  toolPlan, toolRow, twoBoxes, type JsonObject, type Spec,
} from './helpers.ts';

const COAT = { item: 'coated', field: 'params/coat' };
const SUBSTITUTION = { ...COAT, used: 'a second base layer', touches: 'color' };
const DROPPER = 'outside-2';

function boxes(slug: string, allow: { item: string; field: string }[]): Spec {
  return {
    slug, doc: twoBoxes(), allow, twins: [darkerPaint('matte')],
    comparisons: [
      { name: 'left-color', pass: 'base_color', item: 'left', max: 0.05 },
      { name: 'right-color', pass: 'base_color', item: 'right', max: 0.05 },
      { name: 'left-depth', pass: 'depth', item: 'left', max: 0.05 },
    ],
  };
}
const substituting = (used = SUBSTITUTION.used) => toolPlan('1.0', '1.0', { fixtures: { [fixtureName('two-boxes')]: { inexact: [{ ...SUBSTITUTION, used }] } } });

it(`${AC[9]} a stub that substitutes the coat lobe on one item makes that item's color comparison INCONCLUSIVE naming the substitution, while the other comparisons keep their verdicts`, () => {
  const row = rowOf(runOracle(oracleWorld([...lightFixtures(), boxes('two-boxes', [COAT])], { [TOOL]: substituting() })), fixtureName('two-boxes'));
  const left = comparisonOf(row, 'left-color');
  expect(left['verdict']).toBe('INCONCLUSIVE');
  expect(reasonOf(left)).toMatch(/^substituted/);
  for (const named of ['coated', 'params/coat', SUBSTITUTION.used]) expect(reasonOf(left), `the reason names ${named}`).toContain(named);
  expect(comparisonOf(row, 'right-color')['verdict'], "the other item's color comparison keeps its verdict").toBe('PASS');
  expect(comparisonOf(row, 'left-depth')['verdict'], "the item's depth comparison keeps its verdict").toBe('PASS');
}, TIMEOUT);

it(`${AC[10]} in strict mode the substituted field stops the run, BLOCKED with one ask naming the item and field, and a planted runner that drops it silently and exits 0 fails naming the field`, () => {
  const w = oracleWorld([...lightFixtures(), boxes('two-boxes', [])], {
    [TOOL]: substituting(),
    [DROPPER]: toolPlan('1.0', '1.0', { fixtures: { [fixtureName('two-boxes')]: { drop: [COAT] } } }),
  });
  const record = runOracle(w);
  const stopped = toolRow(record, 'two-boxes', TOOL);
  expect(stopped['verdict']).toBe('BLOCKED');
  expect(reasonOf(stopped)).toMatch(/^strict/);
  for (const named of [COAT.item, COAT.field]) expect(reasonOf(stopped), `the strict stop names ${named}`).toContain(named);
  const asks = arr(record['asks'], "the oracle record's asks");
  expect(asks.length, `one ask for the strict stop: ${JSON.stringify(asks)}`).toBe(1);
  const ask = JSON.stringify(obj(asks[0], 'the ask'));
  for (const named of [COAT.item, COAT.field]) expect(ask, `the ask names ${named}`).toContain(named);

  const dropped = toolRow(record, 'two-boxes', DROPPER);
  expect(dropped['verdict']).toBe('FAIL');
  expect(reasonOf(dropped)).toMatch(/^dropped/);
  for (const named of [COAT.item, COAT.field]) expect(reasonOf(dropped), `the dropped field is named: ${named}`).toContain(named);
}, TIMEOUT);

it(`${AC[10]} a changed translation record misses the oracle cache and an unchanged one hits it`, () => {
  const w = oracleWorld([...lightFixtures(), boxes('two-boxes', [COAT])], { [TOOL]: substituting() });
  const cacheOf = (record: JsonObject) => {
    const tool = toolRow(record, 'two-boxes');
    return { cache: tool['cache'], key: String(tool['key']) };
  };
  const first = cacheOf(runOracle(w));
  expect(first.cache).toBe('miss');
  expect(cacheOf(runOracle(w)), 'an unchanged translation record hits').toEqual({ cache: 'hit', key: first.key });
  setPlan(w, TOOL, substituting('a thin film layer'));
  const changed = cacheOf(runOracle(w));
  expect(changed.cache, 'a changed translation record misses').toBe('miss');
  expect(changed.key).not.toBe(first.key);
  expect(cacheOf(runOracle(w))).toEqual({ cache: 'hit', key: changed.key });
}, TIMEOUT);
