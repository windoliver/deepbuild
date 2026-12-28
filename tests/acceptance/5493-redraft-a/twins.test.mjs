import assert from 'node:assert/strict';
import { test } from 'node:test';
import { snapshot } from '../1687/ac3-redraft/graph.mjs';
import { emittedReach, holdsBoundary, holdsLazyStartup, planted, readBuilt, repairedBuilt, repairedSource, root, sourceReach } from './boundary.mjs';

const source = repairedSource(snapshot(root));
const built = repairedBuilt(readBuilt);
const withBuilt = (file, text) => (at) => (at === file ? text : built(at));
const SHARED_RUNS = 'packages/hub/src/shared-runs.ts';
const SHARED_RUNS_BUILT = 'packages/hub/dist/shared-runs.js';
const REVIEW_PASSES = 'packages/hub/src/review-passes.ts';
const LOADER = '\nexport const controlsOf = (name) => import(name);\n';

test('control: the tree with every provider import moved to the outer composition meets the boundary check', () => {
  holdsBoundary({ source: sourceReach(source), emitted: emittedReach(built) });
});

test('twin: review types still named in review-passes are rejected although the emitted JavaScript is clear', () => {
  const twin = planted(source, { [REVIEW_PASSES]: `import type { PostClosePass } from '@deepbuild/checks-review';\n${source.texts.get(REVIEW_PASSES)}` });
  assert.throws(() => holdsBoundary({ source: sourceReach(twin), emitted: emittedReach(built) }), /AC1: the hub core still reaches/);
});

test('twin: shared-runs loading the command provider by a computed name is rejected in source and in emitted JavaScript', () => {
  const twin = planted(source, { [SHARED_RUNS]: source.texts.get(SHARED_RUNS) + LOADER });
  assert.throws(() => holdsBoundary({ source: sourceReach(twin), emitted: emittedReach(built) }), /AC1: the hub core still reaches/);
  const emitted = withBuilt(SHARED_RUNS_BUILT, built(SHARED_RUNS_BUILT) + LOADER);
  assert.throws(() => holdsBoundary({ source: sourceReach(source), emitted: emittedReach(emitted) }), /AC1: the hub core still reaches/);
});

test('twin: an outer composition that loads the command and review providers at startup is rejected', async () => {
  await assert.rejects(holdsLazyStartup([new URL('./twin-eager-composition.mjs', import.meta.url)]), /AC1: hub startup loads a provider/);
});
