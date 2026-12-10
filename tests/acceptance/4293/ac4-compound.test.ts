import { describe, expect, test } from 'vitest';
import { AC, BODY, COMPOUND, OWN_CENTRE, TIMEOUT, ask, check, compoundMomentsAbout, compoundWorld, prebuild, quietFailures, refusalFailures } from './helpers.ts';

prebuild(['shipped']);

describe(`${AC[4]} a compound body with a written centre_of_mass is read about that point`, () => {
  test(`${AC[4]} a ball and a needle with centre_of_mass [0, 0.49, 0] written with its shapes' moments about that point raises nothing`, () => {
    const run = ask([check(compoundWorld())]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const reply = run.replies[0]!;
    const failures = [...refusalFailures(reply, 'the compound body'), ...quietFailures(reply, 'the compound body written with its moments about its written centre')];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[4]} a planted check that reads the shapes about their own centre raises the warning for the compound body and fails`, () => {
    const [about, own] = [compoundMomentsAbout(COMPOUND.centre), compoundMomentsAbout([0, 0, 0])];
    expect(about[0]! / own[0]!, 'about its own centre the shapes give over ten times less about x').toBeGreaterThan(10);
    const run = ask([check(compoundWorld())], OWN_CENTRE);
    expect(run.problem, `${run.what} answers`).toBe('');
    const failures = quietFailures(run.replies[0]!, `the compound body ${BODY} under ${OWN_CENTRE}`);
    expect(failures.length, `the judge that passes the real check finds nothing wrong with ${OWN_CENTRE}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
