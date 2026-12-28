import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { binaries, firstDifferingKey, grid443, nodesOf, removePanel, serveCheck, tag, withoutBounds } from '../1491/harness.mjs';

const SIGNALS = 6;
const RUNS = 200;
const VALUES = ['a', 'b', 'ab', 'a b', 'é', '"q"'];

const seed = process.env.DEEP_1491_SEED === undefined ? Math.floor(Math.random() * 2 ** 31) : Number(process.env.DEEP_1491_SEED);
assert.ok(Number.isSafeInteger(seed), `DEEP_1491_SEED=${process.env.DEEP_1491_SEED} is not an integer seed`);
console.log(`#1491.d18686e0 property seed ${seed}; replay with DEEP_1491_SEED=${seed}`);

const step = fc.oneof(
  { arbitrary: fc.record({ signal: fc.nat(SIGNALS - 1), value: fc.constantFrom(...VALUES) }), weight: 3 },
  { arbitrary: fc.constant({ rebuild: true }), weight: 1 },
);
const sequence = fc.array(step, { maxLength: 10 });

const bytesOf = (tree) => JSON.stringify(withoutBounds(tree));

async function shownTree(check, when) {
  const shown = await check.send({ cmd: 'shown' });
  assert.ok(shown?.tree, `the app showed no tree ${when}: ${JSON.stringify(shown).slice(0, 400)}`);
  return shown.tree;
}

async function rebuild(check, when) {
  const reply = await check.send({ cmd: 'invalidate' });
  assert.ok(reply?.tree, `the full render ${when} drew no tree: ${JSON.stringify(reply).slice(0, 400)}`);
}

async function appliedTreeEqualsAFullRender(check, steps, at) {
  const applied = await shownTree(check, `after the ops of ${at}`);
  await rebuild(check, `after ${at}`);
  const full = await shownTree(check, `after the full render of ${at}`);
  if (bytesOf(applied) === bytesOf(full)) return;
  const key = firstDifferingKey(withoutBounds(applied), withoutBounds(full));
  assert.fail(`after ${at} of ${JSON.stringify(steps)}, the tree after applied ops differs from a full render's at key ${JSON.stringify(key)}`);
}

async function appliedOpsMatchAFullRender(bins, { planted, seen = {} } = {}) {
  const bound = Array.from({ length: SIGNALS }, (_, index) => `s${index}-${tag()}`);
  const panel = grid443(bound);
  const check = serveCheck(bins, panel, { planted });
  try {
    await check.ready();
    const first = await shownTree(check, 'on its first draw');
    seen.boundKeys = bound.map((initial) => {
      const node = nodesOf(first).find((each) => each.kind === 'text' && each.text === initial);
      assert.ok(node?.key, `the first tree has no keyed text ${initial}: ${JSON.stringify(first).slice(0, 400)}`);
      return node.key;
    });
    assert.equal(new Set(seen.boundKeys).size, SIGNALS, `the ${SIGNALS} bound texts share keys: ${seen.boundKeys.join(', ')}`);
    await fc.assert(
      fc.asyncProperty(sequence, async (steps) => {
        await rebuild(check, 'that starts the case');
        for (const [index, each] of steps.entries()) {
          if (each.rebuild) {
            await appliedTreeEqualsAFullRender(check, steps, `step ${index}`);
            continue;
          }
          const written = await check.send({ cmd: 'write', signal: each.signal, value: each.value });
          assert.equal(written?.written, true, `step ${index}'s write of ${JSON.stringify(each.value)} to signal ${each.signal} was not answered {written: true}: ${JSON.stringify(written).slice(0, 400)}`);
        }
        await appliedTreeEqualsAFullRender(check, steps, 'the last step');
      }),
      { seed, numRuns: RUNS, includeErrorInReport: true },
    );
  } finally {
    await check.finish();
    removePanel(panel);
  }
}

test(`#1491.d18686e0 for random sequences of writes and rebuilds the tree after applied ops is byte-equal to a full render's, bounds aside (seed ${seed})`, { timeout: 1_200_000 }, async () => {
  await appliedOpsMatchAFullRender(binaries());
});

test(`#1491.d18686e0 a planted app that drops an op fails the property, naming the first differing node key (seed ${seed})`, { timeout: 1_200_000 }, async () => {
  const seen = {};
  await assert.rejects(appliedOpsMatchAFullRender(binaries(), { planted: 'drops_op', seen }), (error) => {
    const named = error.message.match(/the tree after applied ops differs from a full render's at key ("(?:[^"\\]|\\.)*")/);
    assert.ok(named, `the planted app did not fail naming a key: ${error.message.slice(0, 1500)}`);
    const key = JSON.parse(named[1]);
    assert.ok(seen.boundKeys?.includes(key), `the planted app failed naming key ${named[1]}, not one of the bound texts' keys ${seen.boundKeys?.join(', ')}`);
    return true;
  });
});
