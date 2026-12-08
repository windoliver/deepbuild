import assert from 'node:assert/strict';
import test from 'node:test';
import { sceneDoc } from '../benchmarks/effects-scene.mjs';
import { fitDraws, frameShares, withDraws } from '../benchmarks/pass-fit.mjs';

const VERTEX_NS = 5;
const GRIDS = [72, 512, 2048, 4608];
const linear = (items) => 2000 * items;
const falling = (items) => 30_000 * Math.sqrt(items);
const BASE_NS = 50_000;
const draws = (itemNs, vertexNs = VERTEX_NS, fixed = BASE_NS) => {
  const ns = (items, vertices) => BASE_NS + itemNs(items) + vertexNs * items * vertices;
  const at = (items, vertices) => ({ items, vertices, ns: ns(items, vertices) });
  return { ns, readings: { grids: GRIDS.map((n) => at(n, 24)), coarse: at(8, 45), fine: at(8, 33153), fixed } };
};
const priced = (fit, { fixed }, items) => fixed + fit.ns_floor + items * (fit.ns_per_item + fit.ns_per_vertex * 24);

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
  const share = (items) => (2048 < items && items < 4608 ? 0.98 : 0.999);
  for (let items = 1; items <= 6000; items += 7) assert.ok(priced(fit, readings, items) >= ns(items, 24) * share(items), `${items} boxes priced ${priced(fit, readings, items)} under ${ns(items, 24)}`);
  assert.ok(priced(fit, readings, 4000) <= ns(4000, 24) * 1.05, `4,000 boxes priced ${priced(fit, readings, 4000)} against ${ns(4000, 24)}`);
});

test('every grid is priced at or over its frame time from the written terms, when the fitted fixed cost reads under the measured base and the terms do not round evenly', () => {
  const { readings } = draws((items) => 2000.04 * items, 4.994, BASE_NS - 100_000 / 3);
  const fit = fitDraws(readings);
  for (const grid of readings.grids) assert.ok(priced(fit, readings, grid.items) >= grid.ns, `${grid.items} boxes priced ${priced(fit, readings, grid.items)} under ${grid.ns}`);
});

test('the geometry floor is priced against every pass\'s written fixed and pixel terms at the draw size, past a traffic step', () => {
  const size = [3024, 1964];
  const pixels = (mb) => mb * 1e3;
  const geometry = { ns_per_pass: 20_000, rw_bytes_per_px: 20, us_per_mb: 0.5, step_mb: 100, us_per_mb_above: 2 };
  const output = { ns_per_pass: 10_000, rw_bytes_per_px: 12, us_per_mb: 1, step_mb: 0, us_per_mb_above: 1 };
  const fixed = 30_000 + pixels((3024 * 1964 * 20) / 1e6) * 2 + pixels((3024 * 1964 * 12) / 1e6) * 1;
  const { readings } = draws((items) => 2000 * items, VERTEX_NS, 0);
  const { fixed: _, ...rest } = readings;
  const shifted = { ...rest, grids: rest.grids.map((g) => ({ ...g, ns: g.ns - BASE_NS + fixed + 7_000 })) };
  const fit = withDraws({ 'scene3d.geometry': geometry, 'scene3d.output': output }, ['scene3d.geometry', 'scene3d.output'], shifted, size);
  const floor = fit.ns_per_pass - geometry.ns_per_pass;
  for (const grid of shifted.grids) {
    const price = priced({ ...fit, ns_floor: floor }, { fixed }, grid.items);
    assert.ok(price >= grid.ns && price <= grid.ns * 1.001, `${grid.items} boxes priced ${price} against ${grid.ns}`);
  }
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
