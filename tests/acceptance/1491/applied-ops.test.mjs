import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { binaries, firstDifferingKey, grid443, nodesOf, removePanel, serveCheck, withoutBounds } from './harness.mjs';

const BOUND = 6;

async function appliedMatchesFullRender(bins, { planted, seed, numRuns }) {
  const panel = grid443(Array.from({ length: BOUND }, (_, index) => `s${index}`));
  const check = serveCheck(bins, panel, { planted });
  try {
    await check.ready();
    const step = fc.oneof(
      { weight: 5, arbitrary: fc.record({ signal: fc.nat(BOUND - 1), value: fc.stringMatching(/^[a-c0-2]{0,3}$/) }) },
      { weight: 1, arbitrary: fc.constant('rebuild') },
    );
    await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 10 }), async (steps) => {
      for (const each of steps) {
        if (each === 'rebuild') {
          const rebuilt = await check.send({ cmd: 'invalidate' });
          assert.ok(rebuilt?.tree, `a rebuild drew no tree: ${JSON.stringify(rebuilt).slice(0, 400)}`);
        } else {
          const written = await check.send({ cmd: 'write', ...each });
          assert.equal(written?.written, true, `write ${JSON.stringify(each)} was not answered {written: true}: ${JSON.stringify(written).slice(0, 400)}`);
        }
      }
      const applied = await check.send({ cmd: 'shown' });
      assert.ok(applied?.tree, `shown answered no tree: ${JSON.stringify(applied).slice(0, 400)}`);
      const keys = nodesOf(applied.tree).map((node) => node.key);
      assert.ok(keys.every((key) => typeof key === 'string' && key !== ''), 'a node in the shown tree carries no key');
      assert.equal(new Set(keys).size, keys.length, 'two nodes in the shown tree carry the same key');
      await check.send({ cmd: 'invalidate' });
      const full = await check.send({ cmd: 'shown' });
      const ours = JSON.stringify(withoutBounds(applied.tree));
      const theirs = JSON.stringify(withoutBounds(full.tree));
      if (ours !== theirs) assert.fail(`after ${JSON.stringify(steps)} the tree after applied ops differs from a full render's at key ${firstDifferingKey(withoutBounds(applied.tree), withoutBounds(full.tree))}`);
    }), { seed, numRuns, endOnFailure: true });
  } finally {
    await check.finish();
    removePanel(panel);
  }
}

const seed = Number(process.env.DEEP_1491_SEED ?? Date.now() % 2 ** 31);

test(`#1491.d18686e0 for random sequences of writes and rebuilds the tree after applied ops is byte-equal to a full render's (seed ${seed})`, { timeout: 900_000 }, async (t) => {
  t.diagnostic(`fast-check seed ${seed}; replay with DEEP_1491_SEED=${seed}`);
  await appliedMatchesFullRender(binaries(), { seed, numRuns: 200 });
});

test(`#1491.d18686e0 a planted app that drops an op fails, naming the key (seed ${seed})`, { timeout: 900_000 }, async () => {
  await assert.rejects(appliedMatchesFullRender(binaries(), { planted: 'drops_op', seed, numRuns: 200 }), (error) => {
    assert.match(error.message, /differs from a full render's at key (?!\(unkeyed root\))\S+/);
    return true;
  });
});
