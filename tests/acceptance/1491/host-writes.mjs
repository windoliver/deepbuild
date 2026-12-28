import assert from 'node:assert/strict';
import { binaries, grid443, removePanel, startHost, tag } from './harness.mjs';

export async function write(session, signal, value) {
  const { reply, between } = await session.send({ cmd: 'write', signal, value });
  const ops = between.filter((entry) => 'op' in entry.line);
  return { reply, ops, lines: between };
}

export async function renderCountOverWrites(host, planted) {
  const panel = grid443();
  const session = await startHost(host, panel, planted);
  try {
    const first = await session.send({ cmd: 'invalidate' });
    assert.ok(typeof first.reply.tree === 'string', `the first invalidate drew no tree: ${JSON.stringify(first.reply).slice(0, 400)}`);
    const before = (await session.send({ cmd: 'stats' })).reply;
    const keys = new Set();
    for (let index = 0; index < 1000; index += 1) {
      const value = `w${index}-${tag()}`;
      const { reply, ops } = await write(session, 0, value);
      assert.equal(reply.written, true, `write ${index} was not answered {written: true}: ${JSON.stringify(reply).slice(0, 400)}`);
      assert.equal(ops.length, 1, `write ${index} sent ${ops.length} op lines, not 1: ${JSON.stringify(ops.map((entry) => entry.line)).slice(0, 400)}`);
      const { op } = ops[0].line;
      assert.deepEqual(Object.keys(op).sort(), ['key', 'prop', 'value'], `write ${index}'s op line is not {key, prop, value}: ${ops[0].text.slice(0, 400)}`);
      assert.equal(op.prop, 'text');
      assert.equal(op.value, value);
      keys.add(op.key);
    }
    assert.equal(keys.size, 1, `1,000 writes to one text named ${keys.size} keys`);
    const after = (await session.send({ cmd: 'stats' })).reply;
    const entered = after.renders - before.renders;
    assert.equal(entered, 0, `1,000 writes to one bound text in a ${panel.nodes}-node panel entered the script's render ${entered} times`);
  } finally {
    session.stop();
    removePanel(panel);
  }
}

export async function sameValueWrite(host, planted) {
  const initial = `same-${tag()}`;
  const panel = grid443([initial]);
  const session = await startHost(host, panel, planted);
  try {
    await session.send({ cmd: 'invalidate' });
    const before = (await session.send({ cmd: 'stats' })).reply;
    const shown = await write(session, 0, initial);
    const key = shown.ops[0]?.line.op.key;
    assert.equal(shown.lines.length, 0, `a write of the value text ${key ?? '(no key)'} already shows sent ${shown.lines.length} lines: ${shown.lines.map((entry) => entry.text).join(' ').slice(0, 400)}`);
    const fresh = `new-${tag()}`;
    const changed = await write(session, 0, fresh);
    assert.equal(changed.ops.length, 1, `a write of a new value sent ${changed.ops.length} op lines, not 1`);
    const again = await write(session, 0, fresh);
    const repeatedKey = again.ops[0]?.line.op.key ?? changed.ops[0].line.op.key;
    assert.equal(again.lines.length, 0, `a second write of ${JSON.stringify(fresh)} to key ${repeatedKey} sent ${again.lines.length} lines: ${again.lines.map((entry) => entry.text).join(' ').slice(0, 400)}`);
    const after = (await session.send({ cmd: 'stats' })).reply;
    assert.equal(after.frames - before.frames, 0, `the writes drew ${after.frames - before.frames} frames`);
    assert.equal(after.renders - before.renders, 0, `the writes entered the script's render ${after.renders - before.renders} times`);
  } finally {
    session.stop();
    removePanel(panel);
  }
}

export const hostBinary = () => binaries().host;
