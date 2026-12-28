import assert from 'node:assert/strict';
import test from 'node:test';
import { TEST_LIMIT, bounded, faultOf, inconclusive, isExitedAsRetryable, judgePresentationLimit, openWorld } from './helpers.mjs';

test('#3824.1eb29bfc with a test core that swallows one reply, the swallowed call answers canvas_core_exited within the 2 s presentation limit', TEST_LIMIT, async (t) => {
  const world = await openWorld(t, [{ fault: 'swallow', at: 2 }]);
  await world.ownReplies(['one']);
  const swallowed = world.ask('two');
  await bounded(world.cores.seen((seen) => seen.event === 'swallowed'));
  const later = world.ask('three');
  const [two] = await Promise.all([world.answerTo('two', swallowed), world.answerTo('three', later)]);
  const fault = faultOf(world, 'swallowed', 'swallowed a reply');

  assert.ok(isExitedAsRetryable(two), `call ${fault.doc}, whose reply core ${fault.core} swallowed while it answered the call after it, must answer canvas_core_exited as retryable; it received ${two.received}`);
  const verdict = judgePresentationLimit(two);
  t.diagnostic(`${verdict.state}: ${verdict.text}`);
  if (verdict.state === 'INCONCLUSIVE') throw inconclusive(verdict.text);
  assert.equal(verdict.state, 'PASS', verdict.text);
});
