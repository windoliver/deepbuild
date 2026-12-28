import { describe, expect, test } from 'vitest';
import {
  AC, BALL, CART, COEFFICIENT, CRATE, PILL, TIMEOUT, WALKER, acceptedFailures, ask, bake, check, prebuild, refusalWorld,
  refusedNamingFailures, show, unsteppedFailures,
} from './helpers.ts';

prebuild(['release']);

function refusedBesideLegal(on: string, coefficient: number, naming: string, what: string): string[] {
  const wrong = refusalWorld(on, coefficient);
  const run = ask([check(wrong), check(refusalWorld(BALL)), bake(wrong, 1)]);
  expect(run.problem, `${run.what} answers`).toBe('');
  console.log(`${what}: ${show(run.replies[0]!['issues']).slice(0, 600)}`);
  return [
    ...refusedNamingFailures(run.replies[0]!, naming, what),
    ...acceptedFailures(run.replies[1]!, `the same world with spin_lift {coefficient: ${COEFFICIENT}} on the sphere ${BALL}`),
    ...refusedNamingFailures(run.replies[2]!, naming, `${what}, baked,`),
    ...unsteppedFailures(run.replies[2]!, what),
  ];
}

describe(`${AC[5]} spin_lift acts on a sphere with a coefficient of 0 or more only, refused at check before any step runs`, () => {
  test(`${AC[5]} spin_lift on a box body is refused naming the body ${CRATE}, and on the sphere it is taken`, () => {
    const failures = refusedBesideLegal(CRATE, COEFFICIENT, CRATE, 'spin_lift on a box');
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[5]} spin_lift on a capsule body is refused naming the body ${PILL}, and on the sphere it is taken`, () => {
    const failures = refusedBesideLegal(PILL, COEFFICIENT, PILL, 'spin_lift on a capsule');
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[5]} spin_lift on a vehicle body whose one shape is a sphere is refused naming the body ${CART}, and on the sphere it is taken`, () => {
    const failures = refusedBesideLegal(CART, COEFFICIENT, CART, 'spin_lift on a vehicle body');
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[5]} spin_lift on a character body is refused naming the body ${WALKER}, and on the sphere it is taken`, () => {
    const failures = refusedBesideLegal(WALKER, COEFFICIENT, WALKER, 'spin_lift on a character body');
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[5]} spin_lift with a coefficient of −0.003 is refused naming the field coefficient, and at 0.003 it is taken`, () => {
    const failures = refusedBesideLegal(BALL, -COEFFICIENT, 'coefficient', 'spin_lift with coefficient −0.003');
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
