import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { TEST_LIMIT, bounded, faultOf, isExitedAsRetryable, isOwnReply, openWorld } from './helpers.mjs';

let scene;
const atFileEnd = [];
after(async () => { for (const stop of atFileEnd) await stop(); });
async function oneReplySwallowed() {
  const world = await openWorld({ after: (stop) => atFileEnd.push(stop) }, [{ fault: 'swallow', at: 2 }]);
  await world.ownReplies(['one']);
  const swallowed = world.ask('two');
  await bounded(world.cores.seen((seen) => seen.event === 'swallowed'));
  const later = ['three', 'four', 'five'].map((doc) => [doc, world.ask(doc)]);
  const [two, ...pending] = await Promise.all([['two', swallowed], ...later].map(([doc, answer]) => world.answerTo(doc, answer)));
  return { world, fault: faultOf(world, 'swallowed', 'swallowed a reply'), two, pending };
}

test('#3824.1eb29bfc #3824.068bf5e8 with a test core that swallows one reply, the swallowed call answers canvas_core_exited as retryable', TEST_LIMIT, async () => {
  const { fault, two } = await (scene ??= oneReplySwallowed());
  assert.ok(isExitedAsRetryable(two), `call ${fault.doc}, whose reply core ${fault.core} swallowed while it answered the calls after it, must answer canvas_core_exited as retryable; it received ${two.received}`);
});

test('#3824.1eb29bfc #3824.068bf5e8 with a test core that swallows one reply, no later call receives a reply made for an earlier one: each gets its own reply or canvas_core_exited', TEST_LIMIT, async () => {
  const { world, fault, pending } = await (scene ??= oneReplySwallowed());
  for (const answer of pending) {
    assert.ok(isOwnReply(answer) || isExitedAsRetryable(answer), `call ${answer.doc}, made after core ${fault.core} swallowed its reply to call ${fault.doc}, must get its own reply or answer canvas_core_exited as retryable; it received ${answer.received}`);
  }
  for (const doc of ['six', 'seven']) {
    const answer = await world.answerTo(doc);
    assert.ok(isOwnReply(answer) || isExitedAsRetryable(answer), `call ${doc}, made after the calls pending with the swallowed call ${fault.doc} were answered, must get its own reply or answer canvas_core_exited as retryable; it received ${answer.received}`);
  }
});
