import { expect, it } from 'vitest';
import {
  AC, OMI_FIXTURE, TIMEOUT, arr, comparisonIn, engineProfiles, folder, fromRepo, importedBodies, importedOf, importedShapes, laneWorld, named, obj, readJson,
  reasonOf, rowOf, runLane, said, show, shippedFixture, unmatched, verdictOf, worldOf, writeSuite,
} from './helpers.ts';

it(`${AC[1]} ${OMI_FIXTURE} exports its document through a profile whose collision is omi_physics, keeps every body type, shape kind and size through the free headless importer's import, and its box-half-extents-doubled twin fails physics`, () => {
  const fixture = shippedFixture(OMI_FIXTURE);
  expect(arr(fixture['comparisons'], `${OMI_FIXTURE}'s comparisons`)).toContain('physics');
  const twin = named(fixture['twins'], 'box-half-extents-doubled', `${OMI_FIXTURE}'s twins`);
  expect(twin['comparison'], 'the doubled box is judged by the physics comparison').toBe('physics');
  expect(typeof fixture['document'], `${OMI_FIXTURE} names the document it exports`).toBe('string');
  const profile = String(obj(fixture['export'], `${OMI_FIXTURE}'s export`)['profile']);
  const row = named(engineProfiles(folder('kinds')), profile, 'the engine profiles');
  expect(row['collision'], `the ${profile} profile writes collision as OMI physics`).toBe('omi_physics');

  const world = worldOf(readJson(fromRepo(String(fixture['document']))));
  expect(world.shapes.map((s) => s.kind), 'the fixture\'s world holds a box').toContain('box');

  const w = laneWorld('installed');
  writeSuite(w, [fixture]);
  const own = rowOf(runLane(w), OMI_FIXTURE);
  expect(verdictOf(own), said(own)).toBe('PASS');
  const physics = comparisonIn(own, 'physics');
  expect(verdictOf(physics), said(own)).toBe('PASS');
  expect(verdictOf(obj(physics['twin'], 'the physics comparison\'s twin')), 'the doubled box fails physics').toBe('FAIL');
  const doubled = named(own['twins'], 'box-half-extents-doubled', `${OMI_FIXTURE}'s twin rows`);
  expect(verdictOf(doubled), show(doubled, 800)).toBe('FAIL');
  expect(reasonOf(doubled)).toMatch(/^physics/);

  const imported = importedOf(own);
  expect([...importedBodies(imported)].sort(), 'the imported body types are the document\'s').toEqual([...world.bodies].sort());
  const shapes = importedShapes(imported);
  expect(shapes.length, `the import holds one shape per shape the document's bodies use: ${JSON.stringify(shapes)}`).toBe(world.shapes.length);
  expect(unmatched(world.shapes, shapes), `every shape kind and size of the document imports within 1e-5: ${JSON.stringify(shapes)}`).toEqual([]);
}, TIMEOUT);
