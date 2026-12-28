import assert from 'node:assert/strict';
import test from 'node:test';
import { binaries, hostPlanting, nodesOf, removePanel, serveCheck, tag, textNode, valueReadSource, writePanel } from './harness.mjs';

async function aValueReadIsToldAndStillShows({ app, host }) {
  const prefix = `count-${tag()}:`;
  const panel = writePanel('reads', valueReadSource(prefix, 'v0'));
  const check = serveCheck({ app, host }, panel);
  try {
    await check.ready();
    const first = await check.send({ cmd: 'shown' });
    const node = textNode(first?.tree, (text) => text === `${prefix}v0`);
    assert.ok(node?.key, `the shown tree has no keyed text ${prefix}v0: ${JSON.stringify(first).slice(0, 400)}`);
    for (const value of ['v1', 'v2', 'v3']) {
      const written = await check.send({ cmd: 'write', signal: 0, value });
      assert.equal(written?.written, true, `the write of ${value} was not answered {written: true}: ${JSON.stringify(written).slice(0, 400)}`);
      const shown = await check.send({ cmd: 'shown' });
      const now = nodesOf(shown?.tree).find((each) => each.key === node.key)?.text ?? textNode(shown?.tree, (text) => text.startsWith(prefix))?.text;
      assert.equal(now, `${prefix}${value}`, `node ${node.key} shows ${JSON.stringify(now)} after the write of ${value}, not ${JSON.stringify(`${prefix}${value}`)}`);
    }
    const told = check.pageLines();
    assert.equal(told.length, 1, `a signal read by value inside render reached the author ${told.length} times`);
    assert.equal(told[0].panel, panel.id);
    assert.equal(told[0].node, node.key, `the author's line names node ${JSON.stringify(told[0].node)}, not ${node.key}`);
  } finally {
    await check.finish();
    removePanel(panel);
  }
}

test('#1491.882a513b a signal read by value inside render reaches the author once, naming the node, and a write to it still shows the new value', { timeout: 300_000 }, async () => {
  await aValueReadIsToldAndStillShows(binaries());
});

test('#1491.882a513b a planted module that sends nothing and keeps the old text fails, naming the node', { timeout: 300_000 }, async () => {
  const { app, host } = binaries();
  await assert.rejects(aValueReadIsToldAndStillShows({ app, host: hostPlanting(host, 'unbound_read_silent') }), /node \S+ shows "count-[0-9a-f]+:v0" after the write of v1/);
});
