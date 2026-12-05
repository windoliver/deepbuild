import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { AC, Hub, SIX, board, docId, requireCore } from './hub.mjs';

const TWO = [['note-a', [20, 170, 60, 16]], ['note-b', [100, 170, 60, 16]]];
const hub = new Hub();
after(() => hub.close());

test(`AC2 ${AC[2]} a second writer's whole revision sent after the first writer's session ended takes the next revision number and presents both writer layers`, async () => {
  requireCore();
  const first = hub.start('first');
  const second = hub.start('second');
  const doc = docId(2);
  const drawn = await hub.show(first, doc, board(SIX));
  assert.equal(drawn.reply.rev, 1, `the first writer's drawing is revision 1: ${JSON.stringify(drawn.reply).slice(0, 600)}`);
  hub.end(first);
  const { reply, presented } = await hub.show(second, doc, board(TWO));
  const recorded = hub.patched(doc).map((e) => e.rev);
  assert.equal(reply.rev, 2, `AC2 ${AC[2]}: the second writer's revision after the first session ended is ${JSON.stringify(reply).slice(0, 600)}; doc.patched revisions recorded: ${JSON.stringify(recorded)}`);
  assert.deepEqual(recorded, [1, 2], `AC2 ${AC[2]}: doc.patched revisions recorded for ${doc}`);
  const layers = (presented?.layers ?? []).filter((l) => l.doc === doc).map((l) => ({ owner: l.owner, items: [...l.items].sort() }));
  const expected = [SIX, TWO].map((items) => items.map(([id]) => id).sort());
  assert.deepEqual(layers.map((l) => l.items).sort((a, b) => b.length - a.length), expected, `AC2 ${AC[2]}: the writer layers presented with revision ${presented?.rev}: ${JSON.stringify(layers)}`);
  assert.notDeepEqual(layers[0].owner, layers[1].owner, 'the two layers are two writers\'');
});
