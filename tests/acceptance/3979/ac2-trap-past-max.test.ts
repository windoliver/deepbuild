import { describe, expect, it } from 'vitest';
import { DOC, TIMEOUT, arr, binOf, isObject, none, one, rayBytes, show, useBuilds, useTemp } from '../213/helpers.ts';
import { CRITERIA, FLOODER_WRITES, MAX_PER_STEP, SERVICE, flooder, galleryScene, probeGalleryHandle, runLogic, syncParams } from './helpers.ts';

const ID = CRITERIA[2];
useBuilds(['show']);
const temp = useTemp();

const TRAP_STEP = 20;
const STEPS = 30;

describe(`${ID} a call past max_per_step traps services naming ${SERVICE} and the count, keeping the last good step`, () => {
  it(`${ID} items calling ${SERVICE} max_per_step times a step, 3 and ${MAX_PER_STEP}, trap at step 20's (max_per_step + 1)-th call with service ${SERVICE} and counts 4 and ${MAX_PER_STEP + 1}, their arrays holding step 19's from step 20 on`, () => {
    const bin = binOf('show');
    const evidence = temp();
    const w = probeGalleryHandle(bin, evidence, 'the flooders').world;
    const ray = rayBytes(w, -1, 100, [0, 0, 0], [1, 0, 0]);
    const items = { small: 3, large: MAX_PER_STEP } as const;
    const scene = galleryScene(evidence, Object.fromEntries(Object.entries(items).map(([id, m]) => [id, { program: flooder(ray, m, TRAP_STEP), params: syncParams(m, { writes: FLOODER_WRITES, budget: { fuel: 4_000_000 } }) }])));
    const { reply, steps } = runLogic(bin, evidence, DOC(21), scene, STEPS, 'the flooders');
    const traps = arr(reply['traps'] ?? [], 'the flooders: traps').filter(isObject);
    const fails: string[] = [];
    for (const [id, m] of Object.entries(items)) {
      const mine = traps.filter((t) => t['item'] === id);
      expect(mine.map((t) => ({ step: t['step'], kind: t['kind'], service: t['service'], count: t['count'] })), `${id}'s traps: ${show(reply['traps'])}`)
        .toEqual([{ step: TRAP_STEP, kind: 'services', service: SERVICE, count: m + 1 }]);
      steps.forEach((s, k) => {
        const n = one(s, `${id}.n`, id);
        const calls = one(s, `${id}.calls`, id);
        const want = k < TRAP_STEP ? k : TRAP_STEP - 1;
        if (n !== want) fails.push(`${id} step ${k}: n is ${n}, not ${want}${k >= TRAP_STEP ? ' (the last good step\'s)' : ''}`);
        if (calls !== m) fails.push(`${id} step ${k}: calls is ${calls}, not the ${m} the last good steps made`);
      });
    }
    none(fails, 'the flooders\' arrays');
  }, TIMEOUT);
});
