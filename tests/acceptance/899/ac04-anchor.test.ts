import { describe, expect, it } from 'vitest';
import { ELBOW, ELBOW_CENTROID, ELBOW_POLE, elbow, one } from './fixtures.ts';
import { AC, TIMEOUT, importShapes, labels, none, plantedFails, shapeImport, shapesOf } from './helpers.ts';
import { anchorOf, decodeLayer, inside, pointText, regionAt } from './shapes.ts';

const importElbow = (planted?: 'anchor_centroid'): Buffer => shapesOf(importShapes(shapeImport('geojson', one(elbow()), { key: 'name' }), planted), 'the L-shaped region');

describe(`${AC[4]} the label anchor of an L-shaped region on the equator`, () => {
  it(`${AC[4]} is (0.5858°, 0.5858°) within 0.001°, inside the region, and geo.labels passes it`, async () => {
    const layer = decodeLayer(importElbow(), 'the L-shaped region');
    const region = regionAt(layer, 'Elbow', 2000, 'the L-shaped region');
    const anchor = anchorOf(layer, region.rows[0]!, 'Elbow\'s anchor');
    expect(Math.abs(anchor[0] - ELBOW_POLE[0]), `Elbow's anchor ${pointText(anchor)} is within 0.001° of ${pointText(ELBOW_POLE)} in longitude`).toBeLessThanOrEqual(0.001);
    expect(Math.abs(anchor[1] - ELBOW_POLE[1]), `Elbow's anchor ${pointText(anchor)} is within 0.001° of ${pointText(ELBOW_POLE)} in latitude`).toBeLessThanOrEqual(0.001);
    expect(inside([ELBOW], anchor), `Elbow's anchor ${pointText(anchor)} is inside the L`).toBe(true);
    const verdict = await labels(importElbow());
    none(verdict.failures, 'geo.labels on the L-shaped region');
    expect(verdict.passed, 'geo.labels passes the L-shaped region').toBe(true);
  }, TIMEOUT);

  it(`${AC[4]} the planted centroid anchor sits outside the L at (1.357°, 1.357°) and fails geo.labels, naming the region`, async () => {
    const bytes = importElbow('anchor_centroid');
    const layer = decodeLayer(bytes, 'the planted L-shaped region');
    const anchor = anchorOf(layer, regionAt(layer, 'Elbow', 2000, 'the planted L-shaped region').rows[0]!, 'the planted anchor');
    expect(Math.max(Math.abs(anchor[0] - ELBOW_CENTROID[0]), Math.abs(anchor[1] - ELBOW_CENTROID[1])), `the planted anchor ${pointText(anchor)} is the centroid ${pointText(ELBOW_CENTROID)}`).toBeLessThanOrEqual(0.001);
    const verdict = await labels(bytes);
    expect(verdict.passed, 'geo.labels fails the planted anchor').toBe(false);
    plantedFails(verdict.failures, 'Elbow', 'anchor_centroid');
  }, TIMEOUT);
});
