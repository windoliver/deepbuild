import { describe, expect, it } from 'vitest';
import { RANGE, castParams, probeHandles, rangeScene } from '../213/fixtures.ts';
import {
  CRITERIA, DOC, SESSION, TIMEOUT, arr, binOf, handleOf, int, isObject, obj, presented, runShow, scenario, show, showCall, useBuilds, useTemp,
  type JsonObject, type JsonValue,
} from '../213/helpers.ts';
import { flood, meter } from '../213/programs.ts';

const ID = CRITERIA[3];
useBuilds(['show']);
const temp = useTemp();

const queryLogic = (doc: string, item: string, steps: number[]): JsonObject =>
  ({ call: 'deep_query', session: SESSION, doc, what: 'logic', items: [item], steps });

interface BakedStep { step: number; arrays: Record<string, JsonValue[]>; fuel: JsonValue }
function bakedRead(reply: JsonObject | undefined, item: string, what: string): { steps: BakedStep[]; trap: JsonObject | null } {
  expect(reply?.['code'], `${what}: deep_query's logic read answers, not refuses: ${show(reply)}`).toBeUndefined();
  const read = obj(obj(reply!['logic'], `${what}: logic`)[item], `${what}: logic.${item}`);
  const steps = arr(read['steps'], `${what}: logic.${item}.steps`).map((s, i) => {
    const o = obj(s, `${what}: steps[${i}]`);
    const arrays = obj(o['arrays'], `${what}: steps[${i}].arrays`);
    return {
      step: int(o['step'], `${what}: steps[${i}].step`),
      arrays: Object.fromEntries(Object.entries(arrays).map(([k, v]) => [k, arr(v, `${what}: steps[${i}].arrays.${k}`)])),
      fuel: o['fuel'] ?? null,
    };
  });
  return { steps, trap: isObject(read['trap']) ? read['trap'] : null };
}

const ONE_I32 = { writes: { n: { type: 'i32' } } };

describe(`${ID} physics.cast@1 traps past max_per_step and charges 4,000 fuel per answered request to the next step`, () => {
  it(`${ID} a step writing 257 ray requests with max_per_step 256 traps services naming physics.cast@1 and 257, and the bake holds the last good step's arrays at and after it`, () => {
    const ev = temp();
    const D = DOC(301);
    const doc = rangeScene(ev, { flood: { program: flood(), params: castParams(256, ONE_I32) } });
    const [shown, read] = runShow(binOf('show'), scenario(ev, [D], [showCall(D, doc), queryLogic(D, 'flood', [19, 20, 21, 60])]), 'the flood');
    presented(shown, 'the flood');
    const baked = bakedRead(read, 'flood', 'deep_query of the flood');
    const trap = baked.trap;
    expect(trap, `the flood's bake holds a trap: ${show(read)}`).not.toBeNull();
    expect({ item: trap!['item'], step: trap!['step'], kind: trap!['kind'], service: trap!['service'], count: trap!['count'] }, `the trap: ${show(trap!)}`)
      .toEqual({ item: 'flood', step: 20, kind: 'services', service: 'physics.cast@1', count: 257 });
    expect(baked.steps.map((s) => [s.step, s.arrays['flood.n'] ?? null]), 'flood.n in the bake: 19 at step 19, and held at 19 at the trapping step and after it')
      .toEqual([[19, [19]], [20, [19]], [21, [19]], [60, [19]]]);
  }, TIMEOUT);

  it(`${ID} each answered physics.cast@1 request adds 4,000 fuel to the next step in the bake`, () => {
    const bin = binOf('show');
    const ev = temp();
    const handles = probeHandles(bin, ev, (logic) => rangeScene(ev, logic), 'the meter');
    const world = handleOf(handles, RANGE, null, 'the meter');
    const D = DOC(302);
    const doc = rangeScene(ev, { meter: { program: meter(world), params: castParams(4, ONE_I32) } });
    const steps = Array.from({ length: 41 }, (_, k) => k);
    const [shown, read] = runShow(bin, scenario(ev, [D], [showCall(D, doc), queryLogic(D, 'meter', steps)]), 'the meter');
    presented(shown, 'the meter');
    const baked = bakedRead(read, 'meter', 'deep_query of the meter');
    expect(baked.steps.map((s) => s.step), 'one answer per step asked, in order').toEqual(steps);
    const fuel = baked.steps.map((s) => int(s.fuel, `the meter's fuel at step ${s.step}`));
    expect(fuel.slice(1).map((f) => f - fuel[0]!), 'step k pays step 0\'s fuel plus 4,000 for each of the (k − 1) mod 4 requests step k − 1 had answered')
      .toEqual(steps.slice(1).map((k) => 4000 * ((k - 1) % 4)));
  }, TIMEOUT);
});
