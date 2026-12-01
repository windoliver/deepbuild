import assert from 'node:assert/strict';
import test from 'node:test';
import { TEST_LIMIT, bounded, came, isExitedAsRetryable, isOwnReply, openWorld } from './helpers.mjs';

test('#3824.1fb133b0 #3824.068bf5e8 with a test core that prints one extra line after its third reply, calls four and five each get their own reply or canvas_core_exited, never the other\'s', TEST_LIMIT, async (t) => {
  const world = await openWorld(t, [{ fault: 'extra', at: 3 }]);
  await world.ownReplies(['one', 'two', 'three']);
  const four = world.ask('four');
  const extra = await bounded(world.cores.seen((seen) => seen.event === 'extra'));
  const five = world.ask('five');
  const answers = await Promise.all([world.answerTo('four', four), world.answerTo('five', five)]);

  assert.ok(came(extra), `no test core printed its extra line: none read a fourth call after its third reply, so this test proves nothing: the test cores reported ${JSON.stringify(world.cores.events.map((seen) => `${seen.core} ${seen.event}${seen.doc ? ` ${seen.doc}` : ''}`))}`);
  for (const answer of answers) {
    const received = answer.reply?.made_for === extra.repeats ? `the extra line as its reply: the reply made for call ${extra.repeats}, which core ${extra.core} printed a second time when it read call ${extra.doc}` : answer.received;
    assert.ok(isOwnReply(answer) || isExitedAsRetryable(answer), `call ${answer.doc} must get its own reply or answer canvas_core_exited as retryable; it received ${received}`);
  }
});
