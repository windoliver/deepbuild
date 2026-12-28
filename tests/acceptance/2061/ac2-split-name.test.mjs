import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brief, buildBinaries, evidenceStore, FILE_MS, fixtureDoc, issueAt, issuesOf, listed, startHelper, tempDir, world } from './helper.mjs';

test('#2061 AC2 a vector src and a look sha256 of 64 bytes with a two-byte character across byte 2 are each answered, the vector with asset_missing, by one helper whose process ID is the same before and after both', { timeout: FILE_MS }, async (t) => {
  buildBinaries(['deep-show']);
  const store = evidenceStore(tempDir('ac2'));
  const shape = world(store.evidence);
  const helpers = [await startHelper(shape)];
  t.after(() => { for (const h of helpers) h.close(); });
  const before = helpers[0].pid;
  const answers = [];
  const exits = [];
  for (const name of ['ac2-split-vector', 'ac2-split-look']) {
    if (!helpers.at(-1).alive()) helpers.push(await startHelper(shape));
    const helper = helpers.at(-1);
    const answer = await helper.show(fixtureDoc(name));
    answers.push(answer);
    if (answer.code === 'canvas_core_exited') exits.push(`${name}: helper ${helper.pid} exited and the hub reads canvas_core_exited, saying: ${String(answer.said).split('\n').slice(0, 2).join(' ')}`);
  }
  const after = helpers.at(-1).pid;
  assert.deepEqual(exits, [], `the helper's process ID was ${before} before both and is ${after} after them (${helpers.at(-1).alive() ? 'running' : 'exited'}):\n  ${exits.join('\n  ')}`);
  assert.ok(before === after && helpers.at(-1).alive(), `the helper's process ID was ${before} before both and is ${after} after them`);
  assert.ok(answers.every((a) => a.ok === true), `each document is answered: ${answers.map((a) => brief(a, 300)).join(' | ')}`);
  assert.ok(issueAt(answers[0], 'asset_missing', 'items/v/params/src'), `the vector reads ${listed(issuesOf(answers[0]))}, not asset_missing at items/v/params/src`);
});
