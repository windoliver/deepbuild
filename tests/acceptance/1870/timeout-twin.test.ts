import { describe, expect, it } from 'vitest';
import { BIG_BOX, codedRefusalProblem, ID, MIN, PLANT, present, renderBack, requireMac, runShow, scenario, useDir, useShow } from './helpers.ts';

const bin = useShow();
const dir = useDir();

describe(`AC6 ${ID.timeoutTwin} a planted draw3d that maps every error to timeout fails the first criterion, naming the code`, () => {
  it(`AC6 wrong program: under ${PLANT.draw3dTimeout} the first criterion's judge fails the big box's render_back, naming timeout`, () => {
    requireMac();
    const [, back] = runShow(bin(), scenario(dir(), [present(BIG_BOX), renderBack()], PLANT.draw3dTimeout), `big box, render_back, planted ${PLANT.draw3dTimeout}`);
    const problem = codedRefusalProblem(back!);
    expect(problem, 'the first criterion fails under the planted draw3d').not.toBeNull();
    expect(problem, 'the first criterion\'s failure names timeout').toContain('timeout');
  }, 30 * MIN);
});
