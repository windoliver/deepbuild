import { describe, expect, it } from 'vitest';
import {
  AC, SPHERES, TIMEOUT, adapterFile, blocked, expectVerdict, num, obj, runOne, thisAdapter, truthOf, useWorld, type JsonObject,
} from './helpers.ts';

const world = useWorld();
const OTHER_GPU = 'Another GPU';

let here: JsonObject | undefined;
function lane(): JsonObject {
  here ??= runOne(world(), SPHERES, { keepTwins: true });
  return here;
}

describe('the reference has converged, and was traced on this machine', () => {
  it(`${AC[6]} two seeds at 4,096 samples differ by under the fixture's noise limit, and the same row at 64 samples is refused, naming render.noise`, () => {
    const answer = lane();
    expectVerdict(answer, 'PASS');
    const noise = obj(truthOf(answer)['noise'], 'truth.noise');
    const [variance, max] = [num(noise['variance'], 'truth.noise.variance'), num(noise['max'], 'truth.noise.max')];
    expect(variance, 'two seeds draw two frames').toBeGreaterThan(0);
    expect(variance, 'the variance of their difference').toBeLessThan(max);
    expectVerdict(runOne(world(), SPHERES, { change: (row) => ({ ...row, samples: 64 }) }), 'INVALID', [/render\.noise/]);
  }, TIMEOUT);

  it(`${AC[6]} on an adapter without ray queries the lane is BLOCKED, and on another GPU than the one that traced the kept reference it is INCONCLUSIVE, naming both`, () => {
    const adapter = thisAdapter(world());
    if (!adapter.features.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (${adapter.features.join(', ')})`);
    const without = adapterFile(world(), 'no-ray-queries', { ...adapter, features: adapter.features.filter((f) => f !== 'ray_query') });
    expectVerdict(runOne(world(), SPHERES, { lane: { adapters: without } }), 'BLOCKED', [/ray quer/i]);
    expectVerdict(lane(), 'PASS');
    const elsewhere = adapterFile(world(), 'another-gpu', { ...adapter, name: OTHER_GPU, driver: 'another driver' });
    expectVerdict(runOne(world(), SPHERES, { lane: { adapters: elsewhere } }), 'INCONCLUSIVE', [new RegExp(OTHER_GPU), new RegExp(adapter.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))]);
  }, TIMEOUT);
});
