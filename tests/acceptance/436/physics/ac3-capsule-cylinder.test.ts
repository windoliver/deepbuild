import { expect, it } from 'vitest';
import {
  AC, COLLISION, PROFILE, TIMEOUT, askLane, comparisonIn, documentFixture, engineProfiles, folder, importedOf, importedShapes, laneWorld, named, physicsDoc,
  reasonOf, said, verdictOf, writeSuite, type Shape,
} from './helpers.ts';

const TWIN = { name: 'radius-bottom-top-only', comparison: 'physics', planted: 'omi_radius_bottom_top_only' };
const one = (shapes: Shape[], kind: string): Shape => {
  const found = shapes.filter((s) => s.kind === kind);
  expect(found.length, `the import holds one ${kind}: ${JSON.stringify(shapes)}`).toBe(1);
  return found[0]!;
};

it(`${AC[3]} through the ${PROFILE} profile, which writes OMI physics, a capsule of radius 0.3 m and mid height 1.2 m imports at radius 0.3 m and full height 1.8 m and a cylinder of radius 0.3 m and height 1.2 m at radius 0.3 m and height 1.2 m; planted radius-bottom-top-only imports both at radius 0.5 m and fails physics`, () => {
  const row = named(engineProfiles(folder('kinds')), PROFILE, 'the engine profiles');
  expect(row['collision'], `the ${PROFILE} profile writes collision as OMI physics`).toBe('omi_physics');

  const w = laneWorld('installed');
  const fixture = documentFixture(w, 'capsule-cylinder', physicsDoc('capsule-cylinder-436'), { export: { profile: PROFILE, gltf: COLLISION }, comparisons: ['physics'], twins: [TWIN] });
  writeSuite(w, [fixture]);
  const [own, twin] = askLane(w, fixture, [null, TWIN]);

  expect(verdictOf(comparisonIn(own!, 'physics')), said(own!)).toBe('PASS');
  const shapes = importedShapes(importedOf(own!));
  const capsule = one(shapes, 'capsule');
  const cylinder = one(shapes, 'cylinder');
  expect(capsule.radius, 'the capsule\'s radius').toBeCloseTo(0.3, 5);
  expect(capsule.height, 'the capsule\'s full height').toBeCloseTo(1.8, 5);
  expect(cylinder.radius, 'the cylinder\'s radius').toBeCloseTo(0.3, 5);
  expect(cylinder.height, 'the cylinder\'s height').toBeCloseTo(1.2, 5);

  const wrong = comparisonIn(twin!, 'physics');
  expect(verdictOf(wrong), said(twin!)).toBe('FAIL');
  expect(reasonOf(wrong)).toMatch(/^physics/);
  const planted = importedShapes(importedOf(twin!));
  expect(one(planted, 'capsule').radius, 'the planted capsule imports at the importer\'s default radius').toBeCloseTo(0.5, 5);
  expect(one(planted, 'cylinder').radius, 'the planted cylinder imports at the importer\'s default radius').toBeCloseTo(0.5, 5);
}, TIMEOUT);
