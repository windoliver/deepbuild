import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { addedProblems, atBase, PLANT, problemsOf, review, ROOT, SERVER, SUITE, tree, withFile } from './review.mjs';

test('#5540.637d9c91 the recorded #1687 loader review matches the current tree, still freezes every input it froze at the base, and leaves the #1687 checks unchanged', () => {
  const changedChecks = ['graph.mjs', 'reviewed-loaders.mjs', 'ac3.test.mjs']
    .filter((name) => readFileSync(join(ROOT, SUITE, name), 'utf8') !== atBase(`${SUITE}/${name}`));
  assert.deepEqual(changedChecks, [], 'the #1687 AC3 checks are not edited to make the review pass');
  const frozenAtBase = Object.keys(JSON.parse(atBase(`${SUITE}/reviewed-loaders.json`)).current.inputs);
  const dropped = frozenAtBase.filter((file) => !(file in review.current.inputs));
  assert.deepEqual(dropped, [], 'no input or guard frozen at the base is dropped from the review');
  const baseSites = JSON.parse(atBase(`${SUITE}/reviewed-loaders.json`)).current.sites.length;
  assert.ok(review.current.sites.length >= baseSites, 'no reviewed loader site is dropped from the review');
  assert.deepEqual(problemsOf(tree()), [], 'BLOCKED: the recorded review does not match the current tree');
});

test('#5540.637d9c91 the recorded review rejects plant.ts without the four live-picture plant names and server.ts without the live.release role entry', () => {
  const clean = tree();
  const plant = clean.texts.get(PLANT);
  const server = clean.texts.get(SERVER);
  const names = ["'live-shows-then-checks', 'live-cap-hosted-only', 'live-license-unchecked', 'live-first-release-keeps',\n", "| 'live-shows-then-checks' | 'live-cap-hosted-only' | 'live-license-unchecked' | 'live-first-release-keeps'\n"];
  const lessPlants = names.reduce((text, line) => text.replace(line, ''), plant);
  const lessRole = server.replace(", ['live.release', ['app', 'cli']]", '');
  assert.notEqual(lessPlants, plant, 'the plant-name mutant was actually planted');
  assert.notEqual(lessRole, server, 'the role-entry mutant was actually planted');
  assert.deepEqual(addedProblems(clean, withFile(clean, PLANT, lessPlants)), [`reviewed input/guard changed: ${PLANT}`]);
  assert.deepEqual(addedProblems(clean, withFile(clean, SERVER, lessRole)), [`reviewed input/guard changed: ${SERVER}`]);
});
