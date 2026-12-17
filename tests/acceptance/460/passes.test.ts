import { expect, it } from 'vitest';
import {
  AC, TIMEOUT, comparisonsInOrder, fixtureName, perceptualOracleBuilt, perceptualRow, perceptualWorld, reasonOf, runOracleLane, show, studioPicture,
  toolResult, twinOf, writeWorld,
} from './helpers.ts';

const STUDIO = fixtureName('studio');
const WRONG_BASE_COLOR = { name: 'wrong-base-color', path: '/items/subject-paint/params/base_color', value: [0.9, 0.1, 0.1, 1] };

it(`${AC[2]} a planted twin with a wrong base color fails on the base-color pass, named as the first pass that differs though a later pass differs too and the fixture lists base color last`, () => {
  const w = perceptualWorld();
  writeWorld(w, [perceptualRow(w, {
    slug: 'studio',
    perceptual: { pooling: 'subject', subject: 'subject' },
    comparisons: comparisonsInOrder(['shadow', 'direct', 'depth', 'normal', 'base_color']),
    twins: [WRONG_BASE_COLOR],
  })], {
    ours: { [STUDIO]: studioPicture({ variants: { [WRONG_BASE_COLOR.name]: { passes: { shadow: 0.5 } } } }) },
    tool: { [STUDIO]: studioPicture() },
  });
  perceptualOracleBuilt();
  const record = runOracleLane(w);

  const own = toolResult(record, STUDIO);
  expect(own['first_differs'], `with every pass the same, none differs: ${show(own, 900)}`).toBeNull();
  expect(reasonOf(own)).not.toMatch(/^first_differs/);

  const twin = twinOf(record, STUDIO, WRONG_BASE_COLOR.name);
  expect(twin['verdict'], show(twin, 600)).toBe('FAIL');
  expect(reasonOf(twin)).toMatch(/^first_differs: base_color\b/);
}, TIMEOUT);
