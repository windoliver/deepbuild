import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { firstDifferingKey, grid443, nodesOf, removePanel, serveCheck, withoutBounds } from './harness.mjs';

const SIGNALS = 6;
const RUNS = 200;
const seed = process.env.DEEP_1491_SEED === undefined ? Math.floor(Math.random() * 2 ** 31) : Number(process.env.DEEP_1491_SEED);

const shortValue = fc.string({ unit: fc.constantFrom('a', 'b', 'c', '1', '2'), minLength: 1, maxLength: 2 });
const step = fc.oneof(
  { weight: 4, arbitrary: fc.record({ write: fc.integer({ min: 0, max: SIGNALS - 1 }), value: shortValue }) },
  { weight: 1, arbitrary: fc.constant({ rebuild: true }) },
);
const steps = fc.array(step, { minLength: 1, maxLength: 10 });

const boundTexts = (tree) => nodesOf(tree).filter((node) => node.kind === 'text').slice(0, SIGNALS).map((node) => node.text);
const bytesOf = (tree) => JSON.stringify(withoutBounds(tree));

async function shownTree(check, after) {
  const shown = await check.send({ cmd: 'shown' });
  assert.ok(shown?.tree, `seed ${seed}: shown after ${after} has no tree: ${JSON.stringify(shown).slice(0, 400)}`);
  const keys = nodesOf(shown.tree).map((node) => node.key);
  assert.ok(keys.every((key) => typeof key === 'string' && key !== ''), `seed ${seed}: a node shown after ${after} carries no key`);
  assert.equal(new Set(keys).size, keys.length, `seed ${seed}: two nodes shown after ${after} carry the same key`);
  return shown.tree;
}

async function rebuild(check) {
  const reply = await check.send({ cmd: 'invalidate' });
  assert.ok(reply?.tree && !reply.error, `seed ${seed}: a rebuild was not answered with a tree: ${JSON.stringify(reply).slice(0, 400)}`);
}

async function appliedOpsMatchAFullRender(planted) {
  const initial = fc.sample(fc.array(shortValue, { minLength: SIGNALS, maxLength: SIGNALS }), { seed, numRuns: 1 })[0];
  const panel = grid443(initial);
  const check = serveCheck(panel, { planted });
  const current = [...initial];
  try {
    await check.ready();
    await rebuild(check);
    await fc.assert(
      fc.asyncProperty(steps, async (sequence) => {
        for (const each of sequence) {
          if (each.rebuild) {
            await rebuild(check);
            continue;
          }
          const written = await check.send({ cmd: 'write', signal: each.write, value: each.value });
          assert.equal(written?.written, true, `seed ${seed}: the write of ${JSON.stringify(each.value)} to signal ${each.write} was not answered {written: true}: ${JSON.stringify(written).slice(0, 400)}`);
          current[each.write] = each.value;
        }
        const applied = await shownTree(check, 'the ops');
        await rebuild(check);
        const full = await shownTree(check, 'a full render');
        if (bytesOf(applied) !== bytesOf(full)) {
          const key = firstDifferingKey(withoutBounds(applied), withoutBounds(full)) ?? '(none: kinds, texts, keys and child counts agree)';
          assert.fail(`seed ${seed}: the tree after applied ops differs from a full render's at key ${key}`);
        }
        assert.deepEqual(boundTexts(full), current, `seed ${seed}: a full render does not show the values last written to the ${SIGNALS} bound texts`);
      }),
      { seed, numRuns: RUNS, includeErrorInReport: true },
    );
  } finally {
    await check.finish();
    removePanel(panel);
  }
}

test(`#1491.d18686e0 for random sequences of writes and rebuilds the tree after applied ops is byte-equal, bounds aside, to a full render's (seed ${seed})`, { timeout: 900_000 }, async (t) => {
  t.diagnostic(`DEEP_1491_SEED=${seed}`);
  await appliedOpsMatchAFullRender();
});

test(`#1491.d18686e0 a planted app that drops an op fails the property, naming the first differing node key (seed ${seed})`, { timeout: 900_000 }, async (t) => {
  t.diagnostic(`DEEP_1491_SEED=${seed}`);
  await assert.rejects(appliedOpsMatchAFullRender('drops_op'), (error) => {
    assert.match(error.message, /Property failed after \d+ tests/);
    assert.match(error.message, /the tree after applied ops differs from a full render's at key (?!\(unkeyed root\)|\(none)\S+/);
    return true;
  });
});
