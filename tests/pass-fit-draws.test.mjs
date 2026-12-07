import assert from 'node:assert/strict';
import test from 'node:test';
import { fitDraws } from '../benchmarks/pass-fit.mjs';

const ITEM_NS = 2000;
const VERTEX_NS = 0.5;
const passNs = (items, vertices) => 50_000 + ITEM_NS * items + VERTEX_NS * items * vertices;
const reading = (items, vertices) => ({ items, vertices, ns: passNs(items, vertices) });

test('a pass\'s per-item and per-vertex terms are fitted apart, so more items are not charged as more vertices', () => {
  const fit = fitDraws({ few: reading(512, 24), many: reading(4000, 24), coarse: reading(8, 45), fine: reading(8, 33153) });
  assert.ok(Math.abs(fit.ns_per_item / ITEM_NS - 1) < 0.01, `ns_per_item ${fit.ns_per_item}, planted ${ITEM_NS}`);
  assert.ok(Math.abs(fit.ns_per_vertex / VERTEX_NS - 1) < 0.01, `ns_per_vertex ${fit.ns_per_vertex}, planted ${VERTEX_NS}`);
  const separateItems = fit.ns_per_item * 4000 + fit.ns_per_vertex * 4000 * 24;
  assert.ok(Math.abs(separateItems / (passNs(4000, 24) - passNs(0, 24)) - 1) < 0.01, `4,000 boxes priced at ${separateItems} ns`);
});
