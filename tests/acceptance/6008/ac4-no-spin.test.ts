import { describe, expect, test } from 'vitest';
import { AC, ALONG_V, CURL_STEPS, TIMEOUT, ask, bake, draggedWorld, hashesOf, prebuild, sameFailures, type Runner } from './helpers.ts';

prebuild(['release']);

function differingSteps(r: Runner): string[] {
  const run = ask([bake(draggedWorld(true), CURL_STEPS), bake(draggedWorld(false), CURL_STEPS)], r);
  expect(run.problem, `${run.what} answers`).toBe('');
  const [lifted, alone] = [hashesOf(run.replies[0]!, 'the ball under spin_lift and drag'), hashesOf(run.replies[1]!, 'the ball under drag alone')];
  if (typeof lifted === 'string' || typeof alone === 'string') return [lifted, alone].filter((x): x is string => typeof x === 'string');
  return sameFailures(lifted, alone, CURL_STEPS, 'a ball with no spin under spin_lift and drag', 'under drag alone');
}

describe(`${AC[4]} spin_lift does nothing to a ball with no spin`, () => {
  test(`${AC[4]} a ball with no spin under spin_lift and drag {quadratic: 0.0015} gives the same state bytes at every step as under drag alone`, () => {
    const failures = differingSteps({});
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[4]} a planted law that also pushes along v (${ALONG_V}) changes them and fails, naming the first step`, () => {
    const failures = differingSteps({ planted: ALONG_V });
    console.log(`${ALONG_V}: ${failures.join('; ')}`);
    expect(failures.some((f) => /at step \d+ /.test(f)), `the comparison fails naming the first step that differs; failures:\n  ${failures.join('\n  ')}`).toBe(true);
  }, TIMEOUT);
});
