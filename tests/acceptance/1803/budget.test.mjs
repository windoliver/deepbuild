import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { blocked, inconclusive, onlyCrash, openWorld } from './helpers.mjs';

const ADDED_LIMIT_MS = 0.05;
const ROUNDS = 9;
const CALLS = 1000;
const at = (values, share) => values.toSorted((a, b) => a - b)[Math.ceil(values.length * share) - 1];

async function p95Of(world) {
  const took = [];
  for (let i = 0; i < CALLS; i++) {
    const from = performance.now();
    const answer = await world.call('canvas.revisions', { doc: '01JB1803P00000000000000001' });
    took.push(performance.now() - from);
    assert.equal(answer.error, undefined, `a timed call was refused: ${world.say(JSON.stringify(answer.error))}`);
  }
  return at(took, 0.95);
}

test('#1803.6e9c3050 on the reference Mac keeping the call in flight adds under 50 µs to a call at p95 over the merge base', { timeout: 30 * 60_000 }, async (t) => {
  if (process.platform !== 'darwin') throw blocked('this budget is read on the reference Mac');
  const base = process.env.DEEP_BASE_CHECKOUT;
  if (!base || !existsSync(join(base, 'packages/cli/dist/main.js'))) throw blocked('DEEP_BASE_CHECKOUT must name a built checkout of the merge base (README: How to run)');
  const changed = await openWorld(t);
  await changed.show('boom');
  await onlyCrash(changed, 'the show of boom, so the timed hub keeps its calls in flight');
  const before = await openWorld(t, { checkout: base });
  const loads = [loadavg()[0]];
  await p95Of(changed);
  await p95Of(before);
  const added = [];
  for (let round = 0; round < ROUNDS; round++) {
    const pair = round % 2 ? [changed, before] : [before, changed];
    const read = new Map();
    for (const world of pair) read.set(world, await p95Of(world));
    added.push(read.get(changed) - read.get(before));
  }
  loads.push(loadavg()[0]);

  const cores = availableParallelism();
  const text = `keeping the call in flight added ${(at(added, 0.5) * 1000).toFixed(0)} µs at p95, the median of ${ROUNDS} rounds of ${CALLS} calls (${added.map((ms) => (ms * 1000).toFixed(0)).join(', ')}), against 50 µs, at a one-minute load of ${loads.map((load) => load.toFixed(1)).join(' to ')} on ${cores} cores`;
  t.diagnostic(text);
  if (at(added, 0.5) >= ADDED_LIMIT_MS && loads.some((load) => load > cores)) throw inconclusive(text);
  assert.ok(at(added, 0.5) < ADDED_LIMIT_MS, text);
});
