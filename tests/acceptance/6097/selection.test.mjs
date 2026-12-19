import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readKnown } from '../../../scripts/known-lists.mjs';
import { selectBinaries } from '../../../scripts/proof-binaries.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const FILE = 'tests/acceptance/3178/suites.test.ts';
const HUB = ['deep-hook', 'deep-show'];
const FIRST_DRAFT = "tests/acceptance/3293/select.test.mjs › " + "#3293" + ".5e7eda0a this checkout's tests/acceptance/3178/suites.test.ts gets deep-hook and deep-show and is in hub, as the before lane selects it";

function redraftRetiring(id) {
  const entry = (readKnown(REPO).skips ?? []).find((skip) => skip.id === id && typeof skip.redraft === 'string');
  return entry && existsSync(join(REPO, entry.redraft)) ? entry.redraft : null;
}

test('#6097.9a239fe2 the before lane gives this checkout\'s tests/acceptance/3178/suites.test.ts deep-hook and deep-show and runs it with the hub binaries', () => {
  const selected = selectBinaries(REPO, [FILE]);
  assert.deepEqual(HUB.filter((name) => selected.target.includes(name)), HUB, `target ${JSON.stringify(selected.target)}`);
  assert.ok(selected.hub.includes(FILE), `hub ${JSON.stringify(selected.hub)}`);
});

test('#6097.9a239fe2 the first draft of #3293 for the 3178 before-lane check either sees exactly deep-hook and deep-show for tests/acceptance/3178/suites.test.ts or is retired to a blind redraft the tree holds', () => {
  const { target } = selectBinaries(REPO, [FILE]);
  const exact = JSON.stringify(target) === JSON.stringify(HUB);
  const redraft = redraftRetiring(FIRST_DRAFT);
  assert.ok(exact || redraft !== null, `target ${JSON.stringify(target)} is not exactly ${JSON.stringify(HUB)}, and no skips entry of known-failures retires the first draft to a redraft in the tree`);
});
