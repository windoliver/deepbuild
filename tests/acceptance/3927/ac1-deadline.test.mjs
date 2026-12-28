import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { DEADLINE_ENV, TEST_LIMIT, bounded, boundText, came, faultOf, inProcessTable, isOwnReply, namesHelperTimeout, openWorld } from './helpers.mjs';

const DEADLINE_MS = 2000;
const EARLIEST_MS = DEADLINE_MS - 50;

let scene;
const atFileEnd = [];
after(async () => { for (const stop of atFileEnd) await stop(); });
async function hungCore() {
  const world = await openWorld({ after: (stop) => atFileEnd.push(stop) }, { plans: [{ fault: 'silent', at: 2 }], env: { [DEADLINE_ENV]: String(DEADLINE_MS) } });
  await world.ownReplies(['one']);
  const asked = ['two', 'three', 'four'].map((doc) => [doc, world.ask(doc)]);
  const hung = await bounded(world.cores.seen((seen) => seen.event === 'silent'));
  assert.ok(came(hung), `the canvas core never read call two, so it never went silent and this test proves nothing: the test cores reported ${JSON.stringify(world.cores.events.map((seen) => `${seen.core} ${seen.event}`))}`);
  const [two, ...waiting] = await Promise.all(asked.map(([doc, answer]) => world.answerTo(doc, answer)));
  const silent = faultOf(world, 'silent', 'went silent at its second call');
  return { world, two, waiting, silent, because: `core ${silent.core} read call two's line and printed nothing more, with ${DEADLINE_ENV}=${DEADLINE_MS}` };
}

test('#3927.259bd1eb a call to a hung canvas core reads helper_timeout once its configured deadline passes, and every call waiting behind it is rejected', TEST_LIMIT, async () => {
  const { two, waiting, because } = await (scene ??= hungCore());

  assert.ok(two.refusal !== undefined && namesHelperTimeout(two), `call two must be refused with helper_timeout once its ${DEADLINE_MS} ms deadline passes; it received ${two.received} (${because})`);
  assert.ok(two.ms >= EARLIEST_MS, `call two was refused ${Math.round(two.ms)} ms after it was made, before its ${DEADLINE_MS} ms deadline: the hub did not wait for the configured deadline (${because})`);
  for (const answer of waiting) {
    assert.ok(answer.refusal !== undefined, `call ${answer.doc}, made with call two and waiting behind it on the hung core, must be rejected; it received ${answer.received} (${because})`);
  }
});

test('#3927.259bd1eb the hub stops the hung canvas core by its process ID, and the next call goes to a fresh core', TEST_LIMIT, async () => {
  const { world, silent, because } = await (scene ??= hungCore());

  const ended = await bounded(world.cores.core(silent.core).ended);
  assert.ok(came(ended), `core ${silent.core} still ran ${boundText} after call two was made: the hub did not stop the hung core (${because})`);
  assert.ok(!inProcessTable(silent.core), `core ${silent.core} is still in the process table after its report line closed (${because})`);
  const next = await world.answerTo('five');
  assert.ok(isOwnReply(next), `the next call must get its own reply from a fresh core; it received ${next.received} (${because})`);
  assert.notEqual(next.reply.core, silent.core, `the next call was answered by the hung core ${silent.core} itself (${because})`);
});
