import assert from 'node:assert/strict';
import test from 'node:test';
import { TEST_LIMIT, bounded, faultOf, idsThatDiffer, isExitedAsRetryable, names, openWorld } from './helpers.mjs';

test('#3824.7c0e3198 the record holds one reading for each canvas core ended for a reply that repeated the ID of an earlier line, naming that ID, and none for a core that left by itself or still runs', TEST_LIMIT, async (t) => {
  const world = await openWorld(t, [{ fault: 'leaves', at: 2 }, { fault: 'another', at: 3 }, { fault: 'another', at: 5 }, { fault: 'none' }]);
  const data = (readings) => world.say(JSON.stringify(readings.map((reading) => ({ subject: reading.subject, data: reading.data }))));
  await world.ownReplies(['a1']);
  const atStart = await world.readingsInRecord();
  const left = await world.answerTo('a2');
  faultOf(world, 'leaving', 'left by itself');
  assert.ok(isExitedAsRetryable(left), `call a2, on which the first core left by itself, must answer canvas_core_exited as retryable, as the base answers a call whose core exits; it received ${left.received}`);

  const named = [];
  for (const [alone, mismatched] of [[['b1', 'b2'], 'b3'], [['c1', 'c2', 'c3', 'c4'], 'c5']]) {
    await world.ownReplies(alone);
    const before = await world.readingsInRecord();
    if (!named.length) assert.equal(before.length, atStart.length, `the record gained ${before.length - atStart.length} reading(s) when a canvas core left by itself: ${data(before.slice(atStart.length))}`);
    await world.answerTo(mismatched);
    const fault = world.cores.events.findLast((seen) => seen.event === 'another' && seen.doc === mismatched);
    assert.ok(fault, `no test core answered call ${mismatched} under the ID of the call before it, so its fault never ran and this test proves nothing: the test cores reported ${JSON.stringify(world.cores.events.map((seen) => `${seen.core} ${seen.event}${seen.doc ? ` ${seen.doc}` : ''}`))}`);
    const because = `core ${fault.core} answered call ${fault.doc} under the top-level members of the call line before it, ${JSON.stringify(fault.carried)}, where that call's own line held ${JSON.stringify(fault.due)}`;
    await bounded(world.readingsReach(before.length + 1));
    const gained = (await world.readingsInRecord()).slice(before.length);
    assert.equal(gained.length, 1, `the record must hold one reading for that core; it gained ${gained.length}: ${data(gained)} (${because})`);
    const ids = idsThatDiffer(fault.carried, fault.due);
    assert.ok(ids.length > 0, `the hub's call lines carry no ID a reading could name (${because})`);
    assert.ok(names(gained[0], ids), `the reading must name the first ID that didn't match, ${JSON.stringify(ids)}; it holds ${data(gained)} (${because})`);
    named.push(ids);
  }
  assert.notDeepEqual(named[0], named[1], `the two ended cores repeated the same ID, ${JSON.stringify(named[0])}, so one reading's words could name both and this test proves nothing of the second`);

  await world.ownReplies(['d1']);
  const atEnd = await world.readingsInRecord();
  assert.equal(atEnd.length - atStart.length, 2, `two canvas cores were ended for a reply that repeated the ID of an earlier line, one left by itself and one still runs: the record must hold two readings since the first call and holds ${atEnd.length - atStart.length}: ${data(atEnd.slice(atStart.length))}`);
});
