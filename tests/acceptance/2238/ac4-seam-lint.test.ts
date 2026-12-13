import { describe, expect, test } from 'vitest';
import {
  AC, LEFT, RIGHT, SEAM, SEAM_EDGE, TIMEOUT, ask, check, oneBody, prebuild, quietFailures, seamFailures, show, steppedTops, twoBodies,
  type Planted,
} from './helpers.ts';

prebuild(['release']);

const PLANTED: Planted = 'seam_lint_one_body';
const CALLS = [check(twoBodies()), check(oneBody()), check(steppedTops())];

describe(`${AC[4]} ${SEAM}, a lint run at check, names two static shape uses the backend can't join`, () => {
  test(`${AC[4]} two static bodies of one box each, edge to edge along x = 1, raise ${SEAM} naming both shape uses and the edge from (1, 0, −0.5) to (1, 0, 0.5); the same boxes on one body and two whose tops differ by 5 cm raise none`, () => {
    const run = ask(CALLS);
    expect(run.problem, `${run.what} answers`).toBe('');
    console.log(`two bodies: ${show(run.replies[0]!['issues'])}`);
    const failures = [
      ...seamFailures(run.replies[0]!, [[LEFT, 0], [RIGHT, 0]], SEAM_EDGE, 'two static bodies edge to edge'),
      ...quietFailures(run.replies[1]!, 'the same two boxes as shape uses of one body'),
      ...quietFailures(run.replies[2]!, 'two boxes whose tops differ by 5 cm'),
    ];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[4]} a planted lint that compares only the shape uses of one body raises nothing for two bodies edge to edge and fails`, () => {
    const run = ask(CALLS, PLANTED);
    expect(run.problem, `${run.what} answers`).toBe('');
    const failures = seamFailures(run.replies[0]!, [[LEFT, 0], [RIGHT, 0]], SEAM_EDGE, `two static bodies edge to edge under ${PLANTED}`);
    console.log(failures.join('\n'));
    expect(failures.some((f) => f.includes(`raises 0 ${SEAM} issues`)), `the judge that passes the right lint finds none raised:\n  ${failures.join('\n  ')}`).toBe(true);
  }, TIMEOUT);
});
