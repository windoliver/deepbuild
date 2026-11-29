import assert from 'node:assert/strict';
import { test } from 'node:test';
import { relative, sep } from 'node:path';
import { brief, buildBinaries, evidenceStore, FILE_MS, fixtureDoc, issueAt, listed, issuesOf, startHelper, tempDir, world } from './helper.mjs';

test('#2061 AC1 a vector whose 64-byte src is no hash and reaches an SVG outside the store reads asset_missing at items/v/params/src, and the drawn form holds no outline for v', { timeout: FILE_MS }, async (t) => {
  buildBinaries(['deep-show']);
  const store = evidenceStore(tempDir('ac1'));
  const doc = fixtureDoc('ac1-outside-vector');
  const outside = store.placeAt('outside.svg', doc.items.v.params.src);
  assert.ok(!outside.startsWith(store.evidence + sep), `the outside SVG lies inside the store, at <store>/${relative(store.evidence, outside)}`);
  const helper = await startHelper(world(store.evidence));
  t.after(() => helper.close());
  assert.equal(helper.world.ok, true, `the helper refused the world: ${brief(helper.world)}`);
  const shown = await helper.show(doc);
  assert.equal(shown.ok, true, `the helper gave no answer to the document: ${brief(shown, 1200)}`);
  const drawn = await helper.values(['items/v/params/outline'], ['0s']);
  assert.equal(drawn.ok, true, `the helper gave no answer to the read of the drawn form: ${brief(drawn, 1200)}`);
  const outline = drawn.reply?.values?.['items/v/params/outline']?.[0] ?? null;
  const missing = issueAt(shown, 'asset_missing', 'items/v/params/src');
  assert.ok(missing && outline === null, `helper ${helper.pid}: the check reads ${listed(issuesOf(shown))}, not asset_missing at items/v/params/src; the drawn form's outline for v is ${brief(outline, 400)} (the file outside the store: <store>/${relative(store.evidence, outside)})`);
});
