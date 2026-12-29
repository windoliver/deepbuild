import assert from 'node:assert/strict';
import test from 'node:test';

test('the crash lane counts the synced write as storage, with the file system layer and the record', async () => {
  const { STORAGE } = await import('../scripts/proof-suites.mjs');
  for (const path of ['packages/hub/src/synced-write.ts', 'packages/hub/src/vfs.ts', 'packages/record/src/log.ts']) assert.equal(STORAGE(path), true, path);
  assert.equal(STORAGE('packages/hub/src/list.ts'), false);
});
