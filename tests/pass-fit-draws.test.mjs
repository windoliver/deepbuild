import assert from 'node:assert/strict';
import test from 'node:test';
import { fitDraws } from '../benchmarks/pass-fit.mjs';

const VERTEX_NS = 5;
const linear = (items) => 2000 * items;
const falling = (items) => 30_000 * Math.sqrt(items);
const frameNs = (itemNs) => (items, vertices) => 50_000 + itemNs(items) + VERTEX_NS * items * vertices;
const draws = (itemNs) => {
  const ns = frameNs(itemNs);
  const at = (items, vertices) => ({ items, vertices, ns: ns(items, vertices) });
  return { ns, grids: [at(64, 24), at(512, 24), at(4000, 24)], coarse: at(8, 45), fine: at(8, 33153) };
};

test('a pass\'s per-item and per-vertex terms are fitted apart, so more items are not charged as more vertices', () => {
  const { ns, ...readings } = draws(linear);
  const fit = fitDraws(readings);
  assert.ok(Math.abs(fit.ns_per_item / 2000 - 1) < 0.01, `ns_per_item ${fit.ns_per_item}, planted 2000`);
  assert.ok(Math.abs(fit.ns_per_vertex / VERTEX_NS - 1) < 0.01, `ns_per_vertex ${fit.ns_per_vertex}, planted ${VERTEX_NS}`);
  const separateItems = fit.ns_per_item * 4000 + fit.ns_per_vertex * 4000 * 24;
  assert.ok(Math.abs(separateItems / (ns(4000, 24) - ns(0, 24)) - 1) < 0.01, `4,000 boxes priced at ${separateItems} ns`);
});

test('when an item costs less as their count rises, no measured grid is priced under its reading', () => {
  const { ns, ...readings } = draws(falling);
  const fit = fitDraws(readings);
  const priced = (items) => ns(64, 24) + (fit.ns_per_item + fit.ns_per_vertex * 24) * (items - 64);
  for (const { items } of readings.grids) assert.ok(priced(items) >= ns(items, 24) * 0.999, `${items} boxes priced ${priced(items)} under ${ns(items, 24)}`);
});

test('a draw reading without a frame time refuses the fit instead of dropping its terms', () => {
  const { ns, ...readings } = draws(linear);
  assert.throws(() => fitDraws({ ...readings, fine: { ...readings.fine, ns: 0 } }), /no frame GPU time/);
  assert.throws(() => fitDraws({ ...readings, grids: readings.grids.map((g) => ({ ...g, ns: readings.grids[0].ns })) }), /not positive/);
});
