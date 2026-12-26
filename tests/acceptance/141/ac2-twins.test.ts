import { expect, it } from 'vitest';
import {
  AC, FAITHFUL, SETTINGS, SKIN, TIMEOUT, arr, askLane, comparisonsListed, gltfPath, isObject, jointsOf, named, nameOf, numbers, obj, parentsOf, readJson,
  reasonOf, rowOf, runImport, said, shippedFixture, shippedImportFixtures, twinOf, variantOf, verdictOf, worldWith, type JsonObject,
} from './helpers.ts';

function boxSizes(doc: JsonObject): number[][] {
  const extensions = isObject(doc['extensions']) ? doc['extensions'] : {};
  const shapes = isObject(extensions['OMI_physics_shape']) ? arr(extensions['OMI_physics_shape']['shapes'], 'the OMI shapes') : [];
  return shapes.map((s) => obj(s, 'an OMI shape')).filter((s) => s['type'] === 'box').map((s) => {
    const box = isObject(s['box']) ? s['box'] : {};
    return box['size'] === undefined ? [1, 1, 1] : numbers(box['size'], "an OMI box's size");
  });
}

const comparisonIn = (reply: JsonObject, name: string): JsonObject => named(reply['comparisons'], name, "the lane's reply comparisons");

it(`${AC[2]} each comparison of the shipped import fixtures has a twin naming it; joint-under-wrong-parent moves a skin joint under another parent and box-half-extents-doubled doubles the OMI box`, () => {
  for (const fixture of shippedImportFixtures()) {
    const twins = arr(fixture['twins'], `${nameOf(fixture)}'s twins`).map((t) => obj(t, 'a twin'));
    for (const comparison of comparisonsListed(fixture)) {
      expect(twins.some((t) => t['comparison'] === comparison), `${nameOf(fixture)}'s ${comparison} comparison has a twin naming it`).toBe(true);
    }
    for (const twin of twins) {
      const pointers = Object.keys(obj(twin['set'], `${nameOf(fixture)}'s twin ${String(twin['name'])}'s set`));
      expect(pointers.length, `${String(twin['name'])} edits the glTF`).toBeGreaterThan(0);
      for (const pointer of pointers) expect(pointer, `${String(twin['name'])}'s set keys are JSON pointers`).toMatch(/^\//);
    }
  }

  const skin = shippedFixture(SKIN);
  const moved = twinOf(skin, 'joint-under-wrong-parent');
  expect(moved['comparison']).toBe('hierarchy');
  const doc = readJson(gltfPath(skin));
  const after = variantOf(doc, moved);
  const [was, now] = [parentsOf(doc), parentsOf(after)];
  expect(now.size, 'the twin keeps every node').toBe(was.size);
  const changed = jointsOf(doc).filter((joint) => now.get(joint) !== was.get(joint));
  expect(changed.length, 'a skin joint has another parent in the twin').toBeGreaterThan(0);
  for (const joint of changed) expect(typeof now.get(joint), `joint ${joint} sits under a parent in the twin`).toBe('number');

  const settings = shippedFixture(SETTINGS);
  const doubled = twinOf(settings, 'box-half-extents-doubled');
  expect(doubled['comparison']).toBe('physics');
  const sizes = readJson(gltfPath(settings));
  const [before, written] = [boxSizes(sizes), boxSizes(variantOf(sizes, doubled))];
  expect(before.length, `${SETTINGS} holds an OMI box`).toBeGreaterThan(0);
  expect(before.some((size, i) => size.every((v, k) => written[i]?.[k] === 2 * v)), `the twin doubles a box's size: ${JSON.stringify(before)} → ${JSON.stringify(written)}`).toBe(true);
}, TIMEOUT);

it(`${AC[2]} with a faithful importer each shipped import fixture passes, every twin fails, and the named twins fail on their own comparison`, () => {
  const fixtures = shippedImportFixtures();
  const w = worldWith(fixtures, FAITHFUL);
  const record = runImport(w);
  for (const fixture of fixtures) {
    const row = rowOf(record, nameOf(fixture));
    expect(verdictOf(row), `${nameOf(fixture)}: ${said(row)}`).toBe('PASS');
    for (const twin of arr(row['twins'], `${nameOf(fixture)}'s twins`).map((t) => obj(t, 'a twin'))) {
      expect(verdictOf(twin), `${nameOf(fixture)}'s twin ${String(twin['name'])}`).toBe('FAIL');
    }
    for (const c of arr(row['comparisons'], `${nameOf(fixture)}'s comparisons`).map((x) => obj(x, 'a comparison'))) {
      expect(verdictOf(c), `${nameOf(fixture)}'s ${String(c['name'])}`).toBe('PASS');
      expect(verdictOf(obj(c['twin'], `${String(c['name'])}'s twin`)), `${nameOf(fixture)}'s ${String(c['name'])} twin`).toBe('FAIL');
    }
  }

  const skin = shippedFixture(SKIN);
  const [wrongParent] = askLane(w, skin, [twinOf(skin, 'joint-under-wrong-parent')]);
  expect(verdictOf(comparisonIn(wrongParent!, 'hierarchy')), said(wrongParent!)).toBe('FAIL');
  expect(reasonOf(comparisonIn(wrongParent!, 'hierarchy'))).toMatch(/^hierarchy/);
  expect(verdictOf(comparisonIn(wrongParent!, 'counts')), 'moving a joint keeps the counts').toBe('PASS');

  const settings = shippedFixture(SETTINGS);
  const [doubledBox] = askLane(w, settings, [twinOf(settings, 'box-half-extents-doubled')]);
  expect(verdictOf(comparisonIn(doubledBox!, 'physics')), said(doubledBox!)).toBe('FAIL');
  expect(reasonOf(comparisonIn(doubledBox!, 'physics'))).toMatch(/^physics/);
  for (const kept of ['counts', 'hierarchy', 'clips']) expect(verdictOf(comparisonIn(doubledBox!, kept)), `a doubled box keeps ${kept}`).toBe('PASS');
}, TIMEOUT);
