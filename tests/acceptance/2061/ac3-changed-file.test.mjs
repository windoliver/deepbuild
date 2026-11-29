import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brief, buildBinaries, evidenceStore, FILE_MS, fixtureDoc, issueAt, issuesOf, listed, startHelper, tempDir, world } from './helper.mjs';

async function shownAndFrameHash(store, name) {
  const helper = await startHelper(world(store.evidence));
  try {
    assert.equal(helper.world.ok, true, `the helper refused the world: ${brief(helper.world)}`);
    const doc = fixtureDoc(name);
    const shown = await helper.show(doc);
    assert.equal(shown.ok, true, `${name}: the helper gave no answer: ${brief(shown, 1200)}`);
    const frames = await helper.frames(1, '1s');
    const sha = doc.assets?.['board-look']?.sha256 ?? '';
    const issues = issuesOf(shown).map((i) => JSON.stringify(i).replaceAll(sha, '<look sha256>')).sort();
    return { pid: helper.pid, issues, frame: frames.reply?.frames?.[0]?.pixel_hash ?? null, said: brief(frames, 300) };
  } finally {
    helper.close();
  }
}

test('#2061 AC3 a store file changed after it was stored reads asset_mismatch at items/v/params/src for a vector, and a look naming it is answered as a look naming a hash the store does not hold, with the same issues and frame hash', { timeout: FILE_MS }, async () => {
  buildBinaries(['deep-show']);
  const store = evidenceStore(tempDir('ac3'));
  store.overwrite(store.put('vector.svg'), 'vector-changed.svg');
  store.overwrite(store.put('look.json'), 'look-changed.json');
  const failures = [];
  const helper = await startHelper(world(store.evidence));
  try {
    const shown = await helper.show(fixtureDoc('ac3-changed-vector'));
    const outline = (await helper.values(['items/v/params/outline'], ['0s'])).reply?.values?.['items/v/params/outline']?.[0] ?? null;
    if (!issueAt(shown, 'asset_mismatch', 'items/v/params/src')) failures.push(`vector, helper ${helper.pid}: reads ${listed(issuesOf(shown))}, not asset_mismatch at items/v/params/src; its drawn outline is ${brief(outline?.d ?? outline, 200)}`);
  } finally {
    helper.close();
  }
  const changed = await shownAndFrameHash(store, 'ac3-changed-look');
  const absent = await shownAndFrameHash(store, 'ac3-absent-look');
  if (JSON.stringify(changed.issues) !== JSON.stringify(absent.issues)) failures.push(`look: the changed look's issues (helper ${changed.pid}) are ${changed.issues.join(', ') || 'none'}, an absent look's (helper ${absent.pid}) ${absent.issues.join(', ') || 'none'}`);
  if (absent.frame === null) failures.push(`look: a look the store does not hold draws no frame (helper ${absent.pid}): ${absent.said}`);
  else if (changed.frame !== absent.frame) failures.push(`look: the changed look draws frame ${changed.frame} (helper ${changed.pid}), an absent look frame ${absent.frame} (helper ${absent.pid})`);
  assert.deepEqual(failures, [], failures.join('\n'));
});
