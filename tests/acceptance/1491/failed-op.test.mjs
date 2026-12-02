import assert from 'node:assert/strict';
import test from 'node:test';
import { binaries, grid443, removePanel, serveCheck, tag, textNode, withoutBounds } from './harness.mjs';

async function badOpsLeaveTheLastGoodTreeStale(bins, planted) {
  const shownText = `good-${tag()}`;
  const panel = grid443([`first-${tag()}`]);
  const check = serveCheck(bins, panel, { planted });
  try {
    await check.ready();
    const written = await check.send({ cmd: 'write', signal: 0, value: shownText });
    assert.equal(written?.written, true, `the good write was not answered {written: true}: ${JSON.stringify(written).slice(0, 400)}`);
    const good = await check.send({ cmd: 'shown' });
    const bound = textNode(good?.tree, (text) => text === shownText);
    assert.ok(bound?.key, `the shown tree has no keyed text ${shownText}: ${JSON.stringify(good).slice(0, 400)}`);
    const bad = [
      { why: 'fails its node\'s check', op: { key: bound.key, prop: 'text', value: { not: 'a string' } } },
      { why: 'names a missing key', op: { key: `missing-${tag()}`, prop: 'text', value: `never-${tag()}` } },
    ];
    for (const [index, { why, op }] of bad.entries()) {
      const before = check.pageLines().length;
      const reply = await check.send({ cmd: 'op', op });
      assert.equal(reply?.applied, false, `an op that ${why} was applied: ${JSON.stringify(reply).slice(0, 400)}`);
      const shown = await check.send({ cmd: 'shown' });
      const again = await check.send({ cmd: 'shown' });
      assert.equal(JSON.stringify(withoutBounds(shown?.tree)), JSON.stringify(withoutBounds(good.tree)), `an op that ${why} changed the shown tree`);
      assert.equal(shown?.stale, true, `an op that ${why} left the last good tree with stale ${shown?.stale}`);
      assert.equal(again?.stale, true, `an op that ${why} was marked stale only until the next draw`);
      const told = check.pageLines().slice(before);
      assert.equal(told.length, 1, `an op that ${why} reached the author ${told.length} times`);
      assert.equal(told[0].panel, panel.id, `the author's line for an op that ${why} names ${told[0].panel}, not ${panel.id}`);
      assert.equal(check.pageLines().length, index + 1, `the author's page holds ${check.pageLines().length} lines after ${index + 1} failed ops`);
    }
  } finally {
    await check.finish();
    removePanel(panel);
  }
}

test('#1491.f0a8be1b an op that fails its node\'s check or names a missing key leaves the last good tree marked stale and reaches the author once', { timeout: 300_000 }, async () => {
  await badOpsLeaveTheLastGoodTreeStale(binaries());
});

test('#1491.f0a8be1b a planted app that drops the stale mark on a failed op fails', { timeout: 300_000 }, async () => {
  await assert.rejects(badOpsLeaveTheLastGoodTreeStale(binaries(), 'drops_stale_mark'), /left the last good tree with stale false/);
});
