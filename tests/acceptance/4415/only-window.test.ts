import { expect, it } from 'vitest';
import { onlyWindow } from '../../../packages/hub/src/landing.ts';
import { AC } from './helpers.ts';

const BUDGET = { req: 'R2', text: 'p95 of checkout under 5 ms on the reference Mac', settled_by: 'budget-window', outcome: 'pending' };
const PASSED = { req: 'R1', text: 'x1 works', settled_by: null, outcome: 'PASS' };

it(`${AC.window} a FAIL or INVALID claim whose one open requirement is a budget-window one is held, while a pending one with the same requirements still lands on the window`, () => {
  for (const outcome of ['FAIL', 'INVALID'] as const) {
    expect(onlyWindow({ outcome, requirements: [PASSED, BUDGET] }), `a ${outcome} claim with only R2 (budget-window) open must be held, not landed`).toBe(false);
  }
  expect(onlyWindow({ outcome: 'pending' as never, requirements: [PASSED, BUDGET] }), 'a pending claim with only R2 (budget-window) open lands, its issue left open').toBe(true);
});
