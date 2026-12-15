import { describe, expect, it } from 'vitest';
import { DOC, SESSION, TIMEOUT, arr, binOf, int, isObject, obj, presented, rayBytes, runShow, scenario, show, showCall, useBuilds, useTemp, type JsonObject } from '../213/helpers.ts';
import { CRITERIA, FLOODER_WRITES, MAX_PER_STEP, SERVICE, flooder, galleryScene, probeGalleryHandle, syncParams } from '../3979/helpers.ts';

const ID = CRITERIA[2];
const TRAP_STEP = 20;
const ITEMS = { small: 3, large: MAX_PER_STEP } as const;
const READ_STEPS = [...Array.from({ length: TRAP_STEP + 5 }, (_, k) => k), 60, 119];

useBuilds(['show']);
const temp = useTemp();

const logicRead = (doc: string, items: string[], steps: number[]): JsonObject => ({ call: 'deep_query', session: SESSION, doc, what: 'logic', items, steps });

function bakedFlooders(): Record<string, { trap: JsonObject | null; steps: { step: number; n: unknown; calls: unknown }[] }> {
  const bin = binOf('show');
  const evidence = temp();
  const ray = rayBytes(probeGalleryHandle(bin, evidence, 'the flooders').world, -1, 100, [0, 0, 0], [1, 0, 0]);
  const scene = galleryScene(evidence, Object.fromEntries(Object.entries(ITEMS).map(([id, m]) =>
    [id, { program: flooder(ray, m, TRAP_STEP), params: syncParams(m, { writes: FLOODER_WRITES, budget: { fuel: 4_000_000 } }) }])));
  const doc = DOC(32);
  const [shown, read] = runShow(bin, scenario(evidence, [doc], [showCall(doc, scene), logicRead(doc, Object.keys(ITEMS), READ_STEPS)]), 'the flooders');
  presented(shown, 'the gallery with the flooders');
  expect(read?.['code'], `deep_query reads the flooders' bake: ${show(read)}`).toBeUndefined();
  const logic = obj(read!['logic'], 'logic');
  return Object.fromEntries(Object.keys(ITEMS).map((id) => {
    const one = obj(logic[id], `logic.${id}`);
    const steps = arr(one['steps'], `logic.${id}.steps`).map((s, i) => {
      const o = obj(s, `logic.${id}.steps[${i}]`);
      const arrays = obj(o['arrays'], `logic.${id}.steps[${i}].arrays`);
      return { step: int(o['step'], `logic.${id}.steps[${i}].step`), n: arrays[`${id}.n`], calls: arrays[`${id}.calls`] };
    });
    return [id, { trap: isObject(one['trap']) ? one['trap'] : null, steps }];
  }));
}

describe(`${ID} the (max_per_step + 1)-th ${SERVICE} call in a step traps services naming the service and the count, keeping the last good step`, () => {
  it(`${ID} items at max_per_step 3 and ${MAX_PER_STEP} calling ${SERVICE} max_per_step times a step trap at step ${TRAP_STEP}'s (max_per_step + 1)-th call, naming ${SERVICE} and counts 4 and ${MAX_PER_STEP + 1}, and the bake keeps step ${TRAP_STEP - 1}'s arrays from step ${TRAP_STEP} on`, () => {
    const baked = bakedFlooders();
    for (const [id, m] of Object.entries(ITEMS)) {
      const { trap, steps } = baked[id]!;
      expect(trap && { item: trap['item'], step: trap['step'], kind: trap['kind'], service: trap['service'], count: trap['count'] }, `${id}'s trap: ${show(trap)}`)
        .toEqual({ item: id, step: TRAP_STEP, kind: 'services', service: SERVICE, count: m + 1 });
      expect(steps, `${id}'s bake: n is k and calls ${m} to step ${TRAP_STEP - 1}, then step ${TRAP_STEP - 1}'s at step ${TRAP_STEP} and after`)
        .toEqual(READ_STEPS.map((k) => ({ step: k, n: [Math.min(k, TRAP_STEP - 1)], calls: [m] })));
    }
  }, TIMEOUT);
});
