import assert from 'node:assert/strict';
import test from 'node:test';
import { fitDraws, frameShares } from '../benchmarks/pass-fit.mjs';

const VERTEX_NS = 5;
const GRIDS = [64, 512, 2000, 4000];
const linear = (items) => 2000 * items;
const falling = (items) => 30_000 * Math.sqrt(items);
const draws = (itemNs) => {
  const ns = (items, vertices) => 50_000 + itemNs(items) + VERTEX_NS * items * vertices;
  const at = (items, vertices) => ({ items, vertices, ns: ns(items, vertices) });
  return { ns, readings: { grids: GRIDS.map((n) => at(n, 24)), coarse: at(8, 45), fine: at(8, 33153), alone: at(8, 24) } };
};
const priced = (fit, alone, items) => alone.ns + fit.ns_floor + items * (fit.ns_per_item + fit.ns_per_vertex * 24);

test('a pass\'s per-item and per-vertex terms are fitted apart, so more items are not charged as more vertices', () => {
  const { ns, readings } = draws(linear);
  const fit = fitDraws(readings);
  assert.ok(Math.abs(fit.ns_per_item / 2000 - 1) < 0.01, `ns_per_item ${fit.ns_per_item}, planted 2000`);
  assert.ok(Math.abs(fit.ns_per_vertex / VERTEX_NS - 1) < 0.01, `ns_per_vertex ${fit.ns_per_vertex}, planted ${VERTEX_NS}`);
  assert.equal(fit.ns_floor, 0);
  const separateItems = fit.ns_per_item * 4000 + fit.ns_per_vertex * 4000 * 24;
  assert.ok(Math.abs(separateItems / (ns(4000, 24) - ns(0, 24)) - 1) < 0.01, `4,000 boxes priced at ${separateItems} ns`);
});

test('when an item costs less as their count rises, no count outside the last step is priced under its frame time, none inside it by more than 2%, and 4,000 items are not priced past it by more than a small share', () => {
  const { ns, readings } = draws(falling);
  const fit = fitDraws(readings);
  const share = (items) => (2000 < items && items < 4000 ? 0.98 : 0.999);
  for (let items = 1; items <= 6000; items += 7) assert.ok(priced(fit, readings.alone, items) >= ns(items, 24) * share(items), `${items} boxes priced ${priced(fit, readings.alone, items)} under ${ns(items, 24)}`);
  assert.ok(priced(fit, readings.alone, 4000) <= ns(4000, 24) * 1.05, `4,000 boxes priced ${priced(fit, readings.alone, 4000)} against ${ns(4000, 24)}`);
});

test('a draw reading without a frame time refuses the fit instead of dropping its terms', () => {
  const { readings } = draws(linear);
  assert.throws(() => fitDraws({ ...readings, fine: { ...readings.fine, ns: 0 } }), /no frame GPU time/);
  assert.throws(() => fitDraws({ ...readings, grids: readings.grids.map((g) => ({ ...g, ns: readings.grids[0].ns })) }), /not positive/);
});

test('the output pass is charged the frame\'s time past geometry\'s, so passes whose intervals nest add up to the frame', () => {
  const shares = frameShares({ 'scene3d.geometry': 2_420_000, 'scene3d.output': 5_080_000, frame: 5_190_000 });
  assert.equal(shares['scene3d.geometry'] + shares['scene3d.output'], 5_190_000);
});
