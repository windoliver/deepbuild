import { describe, expect, it } from 'vitest';
import { TIMEOUT } from '../169/helpers.ts';
import { useShow } from '../5327/helpers.ts';
import { AC, PLANT, ballShown, chairsShown, differences, pictures, plateShown, waterShown } from './helpers.ts';

const bin = useShow();

describe(`${AC} a panel's view draws what eval with pixels draws`, () => {
  it(`${AC} for the ball, the #5327 plate, the imported water molecule and the imported chairs, view of the panel at t 0 is the same picture as eval with pixels at t 0, and eval draws each document's subject`, () => {
    const problems = [ballShown(), plateShown(), waterShown(), chairsShown()].flatMap((s) => differences(s, pictures(bin(), s)));
    expect(problems, `the view and eval's picture disagree:\n  ${problems.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC} the planted ${PLANT} leaves the water molecule's instance@1 elements out of the view and fails, naming atoms`, () => {
    const water = waterShown();
    const problems = differences(water, pictures(bin(), water, PLANT));
    expect(problems.some((p) => p.includes('the view differs') && p.includes('atoms')), `a failure says the view differs where eval draws atoms; the failures: ${problems.join(' | ') || 'none'}`).toBe(true);
  }, TIMEOUT);
});
