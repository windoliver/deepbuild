import assert from 'node:assert/strict';
import test from 'node:test';
import { sceneDoc } from '../benchmarks/effects-scene.mjs';
import { fitDraws, frameShares } from '../benchmarks/pass-fit.mjs';

const VERTEX_NS = 5;
const GRIDS = [72, 512, 2048, 4608];
const linear = (items) => 2000 * items;
const BASE_NS = 50_000;
const draws = (itemNs, vertexNs = VERTEX_NS) => {
  const ns = (items, vertices) => BASE_NS + itemNs(items) + vertexNs * items * vertices;
  const at = (items, vertices) => ({ items, vertices, ns: ns(items, vertices) });
  return { ns, readings: { grids: GRIDS.map((n) => at(n, 24)), coarse: at(8, 45), fine: at(8, 33153) } };
};
const pricedFrom = (fit, from, items) => from.ns + (items - from.items) * (fit.ns_per_item + fit.ns_per_vertex * 24);

test('a pass\'s per-item and per-vertex terms are fitted apart, so more items are not charged as more vertices', () => {
  const { ns, readings } = draws(linear);
  const fit = fitDraws(readings);
  assert.ok(Math.abs(fit.ns_per_item / 2000 - 1) < 0.01, `ns_per_item ${fit.ns_per_item}, planted 2000`);
  assert.ok(Math.abs(fit.ns_per_vertex / VERTEX_NS - 1) < 0.01, `ns_per_vertex ${fit.ns_per_vertex}, planted ${VERTEX_NS}`);
  const separateItems = fit.ns_per_item * 4000 + fit.ns_per_vertex * 4000 * 24;
  assert.ok(Math.abs(separateItems / (ns(4000, 24) - ns(0, 24)) - 1) < 0.01, `4,000 boxes priced at ${separateItems} ns`);
});

test('when an item costs less as their count rises, no count past the 2,048-box reading is priced under its frame time but within the last step, none there by more than 2%, and 4,608 not past it by more than 5%', () => {
  const { ns, readings } = draws((items) => 30_000 * Math.sqrt(items));
  const fit = fitDraws(readings);
  const from = readings.grids.at(-2);
  for (let items = 2048; items <= 9000; items += 7) {
    const share = items < 4608 ? 0.98 : 0.999;
    assert.ok(pricedFrom(fit, from, items) >= ns(items, 24) * share, `${items} boxes priced ${pricedFrom(fit, from, items)} under ${ns(items, 24)}`);
  }
  assert.ok(pricedFrom(fit, from, 4608) <= ns(4608, 24) * 1.05, `4,608 boxes priced ${pricedFrom(fit, from, 4608)} against ${ns(4608, 24)}`);
});

test('when the vertex term charges a box more than its step, the item term is zero and the step is still covered from the 2,048-box reading, with terms that do not round evenly', () => {
  const { readings } = draws((items) => 300.04 * items, 24.613);
  const fit = fitDraws({ ...readings, grids: readings.grids.map((g) => ({ ...g, ns: g.ns - 20 * g.items * 24 })) });
  assert.equal(fit.ns_per_item, 0);
  const { readings: odd } = draws((items) => 2000.04 * items);
  const oddFit = fitDraws(odd);
  const [from, last] = odd.grids.slice(-2);
  assert.ok(pricedFrom(oddFit, from, last.items) >= last.ns, `${last.items} boxes priced ${pricedFrom(oddFit, from, last.items)} under ${last.ns}`);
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

test('each draw grid keeps the 8-box scene\'s camera, sky, row and box height, so the count of boxes is all that changes', () => {
  const doc = (boxes) => sceneDoc({ title: 'g', budgetClass: 'export', size: [3024, 1964], boxes });
  const base = doc(8);
  const boxes = (d) => Object.values(d.items).filter(({ kind }) => kind === 'mark.box@1');
  const extent = (d, axis) => { const xs = boxes(d).map(({ at }) => at.pos[axis]); return [Math.min(...xs), Math.max(...xs)]; };
  for (const n of [72, 512, 2048, 4608]) {
    const grid = doc(n);
    assert.equal(boxes(grid).length, n);
    assert.deepEqual([grid.items.cam, grid.items.sky], [base.items.cam, base.items.sky]);
    assert.deepEqual(extent(grid, 0), extent(base, 0));
    const [width, height, depth] = boxes(grid)[0].params.size;
    assert.equal(height, 1);
    assert.ok(Math.abs(n * width * depth - 8) < 1e-9, `${n} boxes top ${n * width * depth} m², the 8-box row tops 8 m²`);
  }
});
