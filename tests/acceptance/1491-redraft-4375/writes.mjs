import assert from 'node:assert/strict';
import { grid443, removePanel, serveCheck, tag } from './harness.mjs';

export async function renderCountOverWrites(planted) {
  const panel = grid443();
  const check = serveCheck(panel, { planted });
  try {
    await check.ready();
    const first = await check.send({ cmd: 'invalidate' });
    assert.ok(first?.tree, `the first invalidate drew no tree: ${JSON.stringify(first).slice(0, 400)}`);
    const before = await check.send({ cmd: 'stats' });
    const keys = new Set();
    for (let index = 0; index < 1000; index += 1) {
      const value = `w${index}-${tag()}`;
      const reply = await check.send({ cmd: 'write', signal: 0, value });
      assert.equal(reply?.written, true, `write ${index} was not answered {written: true}: ${JSON.stringify(reply).slice(0, 400)}`);
      const ops = reply.ops ?? [];
      assert.equal(ops.length, 1, `write ${index} made ${ops.length} ops, not 1: ${JSON.stringify(ops).slice(0, 400)}`);
      assert.deepEqual(Object.keys(ops[0]).sort(), ['key', 'prop', 'value'], `write ${index}'s op is not {key, prop, value}: ${JSON.stringify(ops[0]).slice(0, 400)}`);
      assert.equal(ops[0].prop, 'text');
      assert.equal(ops[0].value, value);
      keys.add(ops[0].key);
    }
    assert.equal(keys.size, 1, `1,000 writes to one text named ${keys.size} keys`);
    const after = await check.send({ cmd: 'stats' });
    const entered = after.renders - before.renders;
    assert.ok(Number.isInteger(entered), `stats carries no render count: ${JSON.stringify(after)}`);
    assert.equal(entered, 0, `1,000 writes to one bound text in a ${panel.nodes}-node panel entered the script's render ${entered} times`);
  } finally {
    await check.finish();
    removePanel(panel);
  }
}

export async function sameValueWrite(planted) {
  const initial = `same-${tag()}`;
  const panel = grid443([initial]);
  const check = serveCheck(panel, { planted });
  const unchanged = async (value) => {
    const before = await check.send({ cmd: 'stats' });
    const reply = await check.send({ cmd: 'write', signal: 0, value });
    assert.equal(reply?.written, true, `the write of ${JSON.stringify(value)} was not answered {written: true}: ${JSON.stringify(reply).slice(0, 400)}`);
    const after = await check.send({ cmd: 'stats' });
    return { ops: reply.ops ?? [], frames: after.frames - before.frames, renders: after.renders - before.renders };
  };
  try {
    await check.ready();
    await check.send({ cmd: 'invalidate' });
    const shown = await unchanged(initial);
    const key = shown.ops[0]?.key;
    assert.equal(shown.ops.length, 0, `a write of the value text ${key ?? '(no key)'} already shows sent ${shown.ops.length} lines: ${JSON.stringify(shown.ops).slice(0, 400)}`);
    assert.equal(shown.frames, 0, `a write of the value the text already shows drew ${shown.frames} frames`);
    const fresh = `new-${tag()}`;
    const changed = await check.send({ cmd: 'write', signal: 0, value: fresh });
    assert.equal(changed?.ops?.length, 1, `a write of a new value made ${changed?.ops?.length} ops, not 1`);
    const again = await unchanged(fresh);
    const repeatedKey = again.ops[0]?.key ?? changed.ops[0].key;
    assert.equal(again.ops.length, 0, `a write of the value text ${repeatedKey} already shows sent ${again.ops.length} lines: ${JSON.stringify(again.ops).slice(0, 400)}`);
    assert.equal(again.frames, 0, `a second write of ${JSON.stringify(fresh)} to key ${repeatedKey} drew ${again.frames} frames`);
    assert.ok(Number.isInteger(shown.renders) && Number.isInteger(again.renders), 'stats carries no render count');
    assert.equal(shown.renders + again.renders, 0, `the same-value writes entered the script's render ${shown.renders + again.renders} times`);
  } finally {
    await check.finish();
    removePanel(panel);
  }
}
