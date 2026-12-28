import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { CRITERION, DOCS, HOUR, SETS, WORK, buildShow, webExport } from './helpers.mjs';

const PLAYER_HASH_EXPORTED_AT_THE_BASE = {
  figure: '3b75d5d5809a7e2211c4710898b73a12a91400b2bddf223a602ec696bce426f1',
  game2d: '9bec6cc80945177027f842501815479230604ddf657d81a6ef85dcbeefcca25b',
  full: 'f7607324007ff046e903480087416532e9a105682de223be9d68b61dcc284805',
};

test(`${CRITERION} the web export of one document per set, from a deep-show built from this checkout, writes the player.hash the base's export wrote: figure, game2d and full`, { timeout: 4 * HOUR }, (t) => {
  const build = buildShow();
  assert.equal(build.status, 0, `deep-show builds from this checkout\n${build.shown}`);
  mkdirSync(WORK, { recursive: true });
  const scratch = mkdtempSync(join(WORK, 'exports-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const got = {};
  for (const set of SETS) {
    const run = webExport(DOCS[set], scratch);
    assert.equal(run.reply?.outcome, 'exported', `the ${set} document is exported\n${run.shown}`);
    assert.equal(run.reply.receipt?.player?.module_set, set, `the ${set} document's receipt names the module set ${set}\n${run.shown}`);
    got[set] = run.reply.receipt.player.hash;
  }
  assert.deepEqual(got, PLAYER_HASH_EXPORTED_AT_THE_BASE, "each set's player.hash is the one the base's export wrote");
});
