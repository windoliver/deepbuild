import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLICKS, FRAME, ID, deepShow, film, itemId, oneShown, rect, show } from './lib.mjs';

const ITEMS = 200;
const MOVING = itemId(0);
const PLANTED = 'shared_evaluation_marks_every_item_changed';

function oneMovingOfMany() {
  const items = Array.from({ length: ITEMS }, (_, k) => rect(itemId(k), (k % 20) * 12, Math.floor(k / 20) * 12));
  const channels = {};
  for (let k = 0; k < ITEMS; k++) {
    const end = k === 0 ? '10s' : '1s';
    channels[`slide${k}`] = { target: `items/${itemId(k)}/at/pos/0`, type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: end, value: 200, interp: 'linear' } } };
  }
  return film('01JB2659000000000000000005', items, { channels });
}

function secondFrame(planted) {
  const doc = oneMovingOfMany();
  const replies = show(deepShow(), oneShown(doc, [
    { call: 'eval', doc: doc.id, t: 5 * FLICKS },
    { call: 'eval', doc: doc.id, t: 5 * FLICKS + FRAME },
  ], planted));
  const frame = replies.at(-1);
  assert.equal(frame.outcome, 'evaluated', `BLOCKED: the second frame was not evaluated: ${JSON.stringify(frame).slice(0, 800)}`);
  return frame.nodes ?? [];
}

const ranForOtherItems = (nodes) => nodes.filter((n) => n.run === 'ran' && n.item != null && n.item !== MOVING).map((n) => `${n.operator} on ${n.item}`);

test(`${ID[5]} with one item's channel moving between two frames, only that item's nodes and the document's run on the second`, { timeout: 4 * 3_600_000 }, () => {
  const nodes = secondFrame();
  const others = ranForOtherItems(nodes);
  assert.deepEqual(others.slice(0, 20), [], `${others.length} nodes of items whose values did not change ran on the second frame: ${others.slice(0, 20).join(', ')}`);
  assert.ok(nodes.some((n) => n.run === 'ran' && n.item === MOVING), `no node of the moving item ${MOVING} ran on the second frame`);
});

test(`${ID[5]} the planted module whose shared evaluation marks every item changed fails the dirty-class test, naming the nodes it ran`, { timeout: 4 * 3_600_000 }, () => {
  const others = ranForOtherItems(secondFrame(PLANTED));
  assert.ok(others.length > 0, `the planted ${PLANTED} ran no node of an item whose values did not change`);
});
