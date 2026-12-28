import { describe, it } from 'vitest';
import { AC, TIMEOUT, none, proof } from './helpers.ts';
import { judgeAnimate } from './judges.ts';

describe(`${AC[8]} a recorded animate run for "walks four steps and waves" returns one clip by hash on the humanoid profile with made_by naming the model and the action`, () => {
  it(`${AC[8]} animate on the generated character is done with one clip and its record, made_by naming the model, the action and the input`, async () => {
    const failures = await judgeAnimate();
    proof('ac8-right.json', failures);
    none(failures, 'the animate run');
  }, TIMEOUT);
});
