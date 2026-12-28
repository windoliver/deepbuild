import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLICKS, FRAME, ID, animated, deepShow, oneShown, show } from './lib.mjs';

const ITEMS = 2_000;

const motionNodesRan = (reply) => {
  const tally = {};
  for (const n of reply.nodes ?? []) if (n.module === 'motion' && n.run === 'ran') tally[n.operator] = (tally[n.operator] ?? 0) + 1;
  return JSON.stringify(tally);
};

test(`${ID[3]} a frame of 2,000 animated items evaluates the motion program once`, { timeout: 4 * 3_600_000 }, () => {
  const doc = animated(ITEMS);
  const replies = show(deepShow(), oneShown(doc, [
    { call: 'eval', doc: doc.id, t: FLICKS },
    { call: 'eval', doc: doc.id, t: FLICKS + FRAME },
  ]));
  const frame = replies.at(-1);
  assert.equal(frame.outcome, 'evaluated', `BLOCKED: the second frame was not evaluated: ${JSON.stringify(frame).slice(0, 800)}`);
  assert.equal(frame.evaluations, 1, `the frame of ${ITEMS} animated items evaluated the program ${frame.evaluations ?? 'an uncounted number of'} times; the motion nodes that ran: ${motionNodesRan(frame)}`);
});
