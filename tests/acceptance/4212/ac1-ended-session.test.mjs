import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { AC, Hub, SIX, board, docId, requireCore } from './hub.mjs';

const hub = new Hub();
after(() => hub.close());

test(`AC1 ${AC[1]} after the session that drew a document ends, revisions reads the same numbers, hashes and states, and a render-back of the current revision is presented`, async () => {
  requireCore();
  const drawer = hub.start('drawer');
  const reader = hub.start('reader');
  const doc = docId(1);
  const { reply } = await hub.show(drawer, doc, board(SIX));
  assert.equal(reply.outcome, 'presented', `the drawing is presented: ${JSON.stringify(reply).slice(0, 600)}`);
  assert.equal(reply.rev, 1, 'the drawing is revision 1');
  const numbersHashesStates = (r) => (r.revisions ?? []).map(({ rev, hash, state }) => ({ rev, hash, state }));
  const before = numbersHashesStates(await hub.revisions(doc));
  assert.equal(before.length, 1, `revisions holds the drawing while its session is live: ${JSON.stringify(before)}`);
  hub.end(drawer);
  const afterEnd = numbersHashesStates(await hub.revisions(doc));
  assert.deepEqual(afterEnd, before, `AC1 ${AC[1]}: revisions of ${doc} after the drawing session ended reads ${JSON.stringify(afterEnd)}, before it ${JSON.stringify(before)}`);
  const back = await hub.renderBack(reader, doc, before[0].rev);
  assert.equal(back.outcome, 'presented', `AC1 ${AC[1]}: the render-back of revision ${before[0].rev} after the drawing session ended is ${JSON.stringify(back).slice(0, 600)}`);
});
