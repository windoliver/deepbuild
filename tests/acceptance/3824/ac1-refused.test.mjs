import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { TEST_LIMIT, bounded, boundText, came, faultOf, inProcessTable, isExitedAsRetryable, isOwnReply, openWorld } from './helpers.mjs';

let scene;
const atFileEnd = [];
after(async () => { for (const stop of atFileEnd) await stop(); });
async function oneReplyUnderAnotherId() {
  const world = await openWorld({ after: (stop) => atFileEnd.push(stop) }, [{ fault: 'another', at: 3 }]);
  await world.ownReplies(['one', 'two']);
  const asked = ['three', 'four', 'five'].map((doc) => [doc, world.ask(doc)]);
  const pending = await Promise.all(asked.map(([doc, answer]) => world.answerTo(doc, answer)));
  const fault = faultOf(world, 'another', 'reached its third call');
  const because = `core ${fault.core} answered call ${fault.doc} under the top-level members of the call line before it, ${JSON.stringify(fault.carried)}, where that call's own line held ${JSON.stringify(fault.due)}`;
  return { world, pending, fault, because };
}
const NO_ID = 'the hub\'s call lines carry no ID a reply could repeat: the line of call two and the line of call three hold the same top-level members beside `call`';

test('#3824.72cbdd8d a reply that repeats the ID of an earlier line is refused: every call pending on that canvas core answers canvas_core_exited as retryable', TEST_LIMIT, async () => {
  const { world, pending, fault, because } = await (scene ??= oneReplyUnderAnotherId());
  const readByThatCore = new Set(world.cores.core(fault.core).events.filter((seen) => seen.event === 'read').map((seen) => seen.doc));

  for (const answer of pending.filter((each) => readByThatCore.has(each.doc))) {
    assert.ok(isExitedAsRetryable(answer), `call ${answer.doc} was pending on that core and must answer canvas_core_exited as retryable; it received ${answer.received} (${because})`);
  }
  for (const answer of pending.filter((each) => !readByThatCore.has(each.doc))) {
    assert.ok(isExitedAsRetryable(answer) || isOwnReply(answer), `call ${answer.doc}, made while call ${fault.doc} was pending, must answer canvas_core_exited as retryable or get its own reply from a fresh core; it received ${answer.received} (${because})`);
  }
  assert.notDeepEqual(fault.carried, fault.due, NO_ID);
});

test('#3824.72cbdd8d the hub ends the canvas core whose reply repeated the ID of an earlier line, and starts a fresh core on the next call', TEST_LIMIT, async () => {
  const { world, fault, because } = await (scene ??= oneReplyUnderAnotherId());
  const next = await world.answerTo('six');

  assert.ok(isOwnReply(next), `the next call must get its own reply from a fresh core; it received ${next.received} (${because})`);
  assert.notEqual(next.reply.core, fault.core, `the next call was answered by core ${fault.core} itself: the hub did not end that core and started no fresh one (${because})`);
  const ended = await bounded(world.cores.core(fault.core).ended);
  assert.ok(came(ended), `core ${fault.core} still ran ${boundText} after core ${next.reply.core} answered the next call: the hub did not end it (${because})`);
  assert.ok(!inProcessTable(fault.core), `core ${fault.core} is still in the process table after core ${next.reply.core} answered the next call (${because})`);
  assert.notDeepEqual(fault.carried, fault.due, NO_ID);
});
