import { afterAll, describe, expect, it } from 'vitest';
import { CHANGED_IN_1900, FOUR, LOOK, UNCHANGED, bordersDoc, twoPeriodFiles } from './fixtures.ts';
import { AC, TIMEOUT, answers, arr, importShapes, none, obj, plantedFails, removeStores, sha256, shapeImport, shapesOf, storeOf, type Planted } from './helpers.ts';
import { arcsOf, decodeLayer, regionAt, regionsIn, sameChain, type Layer } from './shapes.ts';

afterAll(removeStores);

function importTwoPeriods(planted?: Planted): { layer: Layer; bytes: Buffer } {
  const bytes = shapesOf(importShapes(shapeImport('geojson', twoPeriodFiles(), { key: 'id' }), planted), 'the two period files');
  return { layer: decodeLayer(bytes, 'the two period files'), bytes };
}
const arcsAlong = (layer: Layer, chain: [number, number][]): number[] => layer.arcs.flatMap((points, arc) => (sameChain(points, chain) ? [arc] : []));
const sorted = (arcs: number[]): number[] => [...arcs].sort((a, b) => a - b);

function strokeFailures(layer: Layer, bytes: Buffer): string[] {
  const sha = sha256(bytes);
  const [answer] = answers('geometry', [{ doc: bordersDoc(sha, 1950), item: 'land', t: 0, look: LOOK, view: { zoom: 1 }, store: storeOf(bytes) }]);
  const strokes = arr(answer!['strokes'], 'the 1950 geometry\'s strokes').map((s, i) => obj(s, `stroke ${i}`));
  const ghost = sorted(strokes.filter((s) => s['ghost'] === true).map((s) => Number(s['arc'])));
  const border = sorted(strokes.filter((s) => s['ghost'] !== true).map((s) => Number(s['arc'])));
  const wantGhost = sorted(CHANGED_IN_1900.flatMap(({ chain }) => arcsAlong(layer, chain)));
  const wantBorder = sorted([...new Set(regionsIn(layer, 1950).flatMap(arcsOf))]);
  return [
    ...(JSON.stringify(ghost) === JSON.stringify(wantGhost) ? [] : [`the ghost strokes ${ghost.length} arcs, ${JSON.stringify(ghost)}, want the ${wantGhost.length} arcs of the three changed 1900 borders, ${JSON.stringify(wantGhost)}`]),
    ...(JSON.stringify(border) === JSON.stringify(wantBorder) ? [] : [`the borders stroke ${border.length} arcs, ${JSON.stringify(border)}, want every arc of the 1950 regions, ${JSON.stringify(wantBorder)}`]),
  ];
}

describe(`${AC[2]} two period files of four regions whose unchanged borders share one arc`, () => {
  it(`${AC[2]} the two unchanged borders are one arc each, named by both periods' regions on both sides`, () => {
    const { layer } = importTwoPeriods();
    none(UNCHANGED.flatMap(({ pair, chain }) => {
      const found = arcsAlong(layer, chain);
      if (found.length !== 1) return [`${pair.join('|')}'s border ${JSON.stringify(chain)} is ${found.length} arcs, not one`];
      return [1900, 1950].flatMap((from) => pair.flatMap((side) => {
        const region = regionAt(layer, FOUR[side], from, 'the two period files');
        return arcsOf(region).includes(found[0]!) ? [] : [`${FOUR[side]} in the period from ${from} does not name arc ${found[0]} of ${pair.join('|')}'s border`];
      }));
    }), 'the unchanged borders');
    expect(CHANGED_IN_1900.flatMap(({ chain }) => arcsAlong(layer, chain)).length, 'each changed 1900 border is one arc of its own').toBe(3);
  }, TIMEOUT);

  it(`${AC[2]} at 1950 the geo module's ghost strokes only the three changed borders; the planted importer that shares no arc across periods ghosts every 1900 border and fails, naming 9 arcs`, () => {
    const good = importTwoPeriods();
    none(strokeFailures(good.layer, good.bytes), 'the 1950 strokes');
    const planted = importTwoPeriods('arcs_per_period');
    plantedFails(strokeFailures(planted.layer, planted.bytes), 'the ghost strokes 9 arcs', 'arcs_per_period');
  }, TIMEOUT);
});
