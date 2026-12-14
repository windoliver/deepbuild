import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const CHECKOUT = join(import.meta.dirname, '..', '..', '..');
const FIRST_DRAFT = 'tests/acceptance/3529/';

test('#5551.88bfae14 scripts/lanes-lists.mjs retires the first draft\'s ac1-core and ac1-logic files of tests/acceptance/3529/ to a 3529-redraft folder that runs in their place, as #2054\'s are, and leaves its other criteria\'s files as they were', async () => {
  const { byHand, redrafted } = await import(pathToFileURL(join(CHECKOUT, 'scripts/lanes.mjs')).href);
  const handOnly = (path) => byHand.some((entry) => path === entry || (entry.endsWith('/') && path.startsWith(entry)));

  for (const name of ['ac1-core', 'ac1-logic']) {
    const original = `${FIRST_DRAFT}${name}.test.mjs`;
    const redraft = redrafted[original];
    assert.match(redraft ?? 'nothing', /^tests\/acceptance\/3529-redraft-[^/]+\/$/, `scripts/lanes-lists.mjs maps ${original} to ${redraft ?? 'nothing'}, not to a tests/acceptance/3529-redraft-*/ folder`);
    assert.ok(existsSync(join(CHECKOUT, redraft)) && readdirSync(join(CHECKOUT, redraft)).some((file) => file.endsWith('.test.mjs')), `${redraft}, which scripts/lanes-lists.mjs retires ${original} to, holds no test file`);
    assert.ok(handOnly(original), `scripts/lanes-lists.mjs doesn't keep ${original} by hand only`);
    assert.ok(!handOnly(redraft), `scripts/lanes-lists.mjs keeps ${redraft} by hand, so nothing runs in place of ${original}`);
  }

  for (const name of ['ac2-goldens', 'ac3-items', 'ac4-budget']) {
    const original = `${FIRST_DRAFT}${name}.test.mjs`;
    assert.equal(redrafted[original], undefined, `scripts/lanes-lists.mjs retires ${original}, which judges another criterion, to ${redrafted[original]}`);
    assert.ok(!handOnly(original), `scripts/lanes-lists.mjs keeps ${original}, which judges another criterion, by hand`);
  }
});
