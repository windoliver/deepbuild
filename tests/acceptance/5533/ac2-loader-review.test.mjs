import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { boundary, snapshot } from '../1687/ac3-redraft/graph.mjs';
import { changedSnapshot, review, reviewedGraph } from '../1687/ac3-redraft/reviewed-loaders.mjs';
import { loadsIn } from './loads.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const PLANTED = 'packages/hub/src/planted-parts.ts';
const identity = ({ from, expressionDigest, scopeDigest }) => `${from}:${expressionDigest}:${scopeDigest}`;

const WRONG = {
  'createRequire called on the spot, as the facts-file loader was': "import { createRequire } from 'node:module';\nimport { join } from 'node:path';\nexport function parts(name: string): unknown {\n  const folder = process.env.DEEP_HUB_TEST_FACTS ?? '';\n  return createRequire(import.meta.url)(join(folder, `${name}.parts.mjs`));\n}\n",
  'createRequire bound to a name of its own': "import { createRequire } from 'node:module';\nconst load = createRequire(import.meta.url);\nexport const parts = (file: string): unknown => load(file);\n",
  'createRequire imported under another name': "import { createRequire as requireFrom } from 'node:module';\nexport const parts = (file: string): unknown => requireFrom(import.meta.url)(file);\n",
  'createRequire reached through the module namespace': "import * as mod from 'node:module';\nexport const parts = (file: string): unknown => mod.createRequire(import.meta.url)(file);\n",
  'require made by createRequire': "import { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);\nexport const parts = (file: string): unknown => require(file);\n",
};

test('#5533.74e6dcc9 a planted wrong program that adds a createRequire or require load fails the #1687 loader review', () => {
  const tree = snapshot(ROOT);
  const clean = reviewedGraph(tree);
  const frozen = { ...review.current, sites: clean.unknown, inputs: {} };
  const before = new Set(reviewedGraph(tree, frozen).reviewProblems);
  const missed = [];
  for (const [form, text] of Object.entries(WRONG)) {
    const after = reviewedGraph(changedSnapshot(tree, PLANTED, text), frozen).reviewProblems;
    if (!after.some((problem) => !before.has(problem))) missed.push(form);
  }
  assert.deepEqual(missed, [], 'each planted load is a new computed loader the review must reject against a table frozen to the tree without it');
});

test('#5533.74e6dcc9 a literal createRequire load from the core to an extension is an edge the #1687 review counts', () => {
  const tree = snapshot(ROOT);
  const file = 'packages/record/src/planted-wiki.ts';
  const text = "import { createRequire } from 'node:module';\nexport const wiki = (): unknown => createRequire(import.meta.url)('@deepbuild/wiki');\n";
  const planted = boundary(reviewedGraph(changedSnapshot(tree, file, text)));
  const clean = boundary(reviewedGraph(tree));
  const added = planted.violations.filter((edge) => !clean.violations.includes(edge));
  assert.deepEqual(added, [`${file} -> packages/wiki/src/index.ts`], 'the core reaching an extension through createRequire is a boundary violation');
});

test('#5533.74e6dcc9 every createRequire or require load of a computed path in the tree is a site the #1687 review lists and has reviewed', () => {
  const tree = snapshot(ROOT);
  const value = reviewedGraph(tree);
  const reviewed = new Set(review.current.sites.map(identity));
  const unseen = [], unreviewed = [];
  for (const file of [...value.nodes].sort()) {
    for (const load of loadsIn(file, tree.texts.get(file)).found) {
      if (load.literal || load.kind === 'import') continue;
      const site = value.unknown.find((row) => row.from === file && row.line === load.line);
      if (!site) unseen.push(`${file}:${load.line} ${load.expression}`);
      else if (!reviewed.has(identity(site))) unreviewed.push(`${file}:${load.line} ${load.expression}`);
    }
  }
  assert.deepEqual(unseen, [], 'a createRequire or require load the review does not see');
  assert.deepEqual(unreviewed, [], 'a createRequire or require load the review sees but has not reviewed');
});
