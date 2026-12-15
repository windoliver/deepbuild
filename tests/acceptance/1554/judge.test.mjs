import assert from 'node:assert/strict';
import { test } from 'node:test';
import { benchmark, seeded, shown } from './helpers.mjs';

const CASES = 400;
const SEED = 1554;

function rounds(random, rises, moved = null) {
  return rises.map((rise, round) => {
    const base = 10_000_000 + Math.floor(random() * 200_000);
    const current = Math.round(base * (1 + rise));
    const rest = 250_000_000 + Math.floor(random() * 5_000_000) + round;
    const process = moved ? { current: rest + base + moved(), base: rest + base } : { current: rest + current, base: rest + base };
    return { pair: { current, base }, process };
  });
}
const between = (random, low, high) => low + random() * (high - low);
function shuffled(random, values) {
  const out = [...values];
  for (let index = out.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [out[index], out[other]] = [out[other], out[index]];
  }
  return out;
}
async function judged(made) {
  const { judgeRegion } = await benchmark('judgeRegion');
  const pairs = made.map(({ pair }) => pair);
  const process = made.map(({ process: whole }) => whole);
  return { result: judgeRegion(structuredClone(pairs), structuredClone(process)), pairs, process };
}

test('#1554.4fdf7c73 a region whose paired median rose 1% to 1.25% reads FAIL, wherever the other pairs fall within 20% (property, 400 seeded cases)', async () => {
  const random = seeded(SEED);
  for (let index = 0; index < CASES; index++) {
    const risen = 11 + Math.floor(random() * 10);
    const rises = shuffled(random, Array.from({ length: 20 }, (_, round) => (round < risen ? between(random, 0.01, 0.0125) : between(random, -0.2, 0.2))));
    const { result, pairs } = await judged(rounds(random, rises));
    assert.equal(result?.status, 'FAIL', `case ${index}: ${risen} of 20 pairs rose 1% to 1.25%: ${shown({ ...result, pairs })}`);
  }
});

test('#1554.4fdf7c73 a region whose paired median sits within 0.1% reads PASS, with up to 4 outlier pairs anywhere within 20% (property, 400 seeded cases)', async () => {
  const random = seeded(SEED + 1);
  for (let index = 0; index < CASES; index++) {
    const outliers = Math.floor(random() * 5);
    const rises = shuffled(random, Array.from({ length: 20 }, (_, round) => (round < outliers ? between(random, -0.2, 0.2) : between(random, -0.001, 0.001))));
    const { result, pairs } = await judged(rounds(random, rises));
    assert.equal(result?.status, 'PASS', `case ${index}: ${20 - outliers} pairs within 0.1%, ${outliers} outliers: ${shown({ ...result, pairs })}`);
  }
});

test('#1554.4afd93db a region whose work left the thread while the process\'s count did not fall never reads PASS, and the result gives thread and process counts side by side (property, 400 seeded cases)', async () => {
  const random = seeded(SEED + 2);
  for (let index = 0; index < CASES; index++) {
    const fall = between(random, 0.3, 0.999);
    const rises = Array.from({ length: 20 }, () => -fall * between(random, 0.98, 1));
    const { result, pairs, process } = await judged(rounds(random, rises, () => Math.floor(random() * 60_000_000)));
    assert.ok(['FAIL', 'INCONCLUSIVE'].includes(result?.status), `case ${index}: the thread's count fell ${(fall * 100).toFixed(1)}% and the process's didn't: ${shown(result)}`);
    assert.deepEqual(result.pairs, pairs, `case ${index}: the thread's counts, round by round`);
    assert.deepEqual(result.process, process, `case ${index}: the process's counts of the same rounds, beside them`);
  }
});

const MISSING = [null, undefined, 0, -1, Number.NaN, 1.5, '10000000'];

test('#1554.a7178304 with the reader missing the region reads INCONCLUSIVE, a reader that returns 0 never reads PASS, and one missing count among PASS pairs never reads PASS (property, 400 seeded cases)', async () => {
  const { judgeRegion } = await benchmark('judgeRegion');
  const random = seeded(SEED + 3);
  for (let index = 0; index < CASES; index++) {
    const made = rounds(random, Array.from({ length: 20 }, () => between(random, -0.001, 0.001)));
    const process = made.map(({ process: whole }) => whole);
    const none = made.map(() => ({ current: null, base: null }));
    const absent = judgeRegion(none, structuredClone(process));
    assert.equal(absent?.status, 'INCONCLUSIVE', `case ${index}: no reader: ${shown(absent)}`);
    const zero = judgeRegion(made.map(() => ({ current: 0, base: 0 })), structuredClone(process));
    assert.ok(['INCONCLUSIVE', 'FAIL'].includes(zero?.status), `case ${index}: a reader that returns 0: ${shown(zero)}`);
    const pairs = made.map(({ pair }) => ({ ...pair }));
    const holes = 1 + Math.floor(random() * 5);
    for (let hole = 0; hole < holes; hole++) {
      const round = Math.floor(random() * 20);
      pairs[round][random() < 0.5 ? 'current' : 'base'] = MISSING[Math.floor(random() * MISSING.length)];
    }
    const holed = judgeRegion(pairs, structuredClone(process));
    assert.ok(['INCONCLUSIVE', 'FAIL'].includes(holed?.status), `case ${index}: ${holes} counts missing: ${shown({ ...holed, pairs })}`);
  }
});
