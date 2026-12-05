import { describe, expect, it } from 'vitest';
import { AC, BODY, TENSOR, TIMEOUT, body, checkIssues, errorsOf, prebuild, world } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[3];
const PATH = `bodies/${BODY}/inertia`;
const NOT_POSITIVE_DEFINITE = [0.05, 0.05, 0.1, 0.06, 0, 0];
const PAST_TRIANGLE = [0.06, 0.06, 0.03, 0.04, 0, 0];

describe(`${ID} a tensor that is not positive definite, or whose principal moments break the triangle inequality, is refused at check`, () => {
  it(`${ID} ${JSON.stringify(NOT_POSITIVE_DEFINITE)} (determinant < 0) and ${JSON.stringify(PAST_TRIANGLE)} (principal moments 0.1, 0.03, 0.02) are refused with out_of_range at ${PATH}, while ${JSON.stringify(TENSOR)} passes the same check`, () => {
    const admitted = checkIssues(world(body(TENSOR)));
    expect(admitted.problem).toBe('');
    expect(errorsOf(admitted.issues), JSON.stringify(admitted.issues)).toEqual([]);
    const failures = [NOT_POSITIVE_DEFINITE, PAST_TRIANGLE].flatMap((inertia) => {
      const { problem, issues } = checkIssues(world(body(inertia)));
      if (problem) return [`${JSON.stringify(inertia)}: ${problem}`];
      const named = errorsOf(issues).some((i) => i['code'] === 'out_of_range' && i['path'] === PATH);
      return named ? [] : [`${JSON.stringify(inertia)}: the check raises no out_of_range error at ${PATH}; its issues are ${JSON.stringify(issues).slice(0, 600)}`];
    });
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
