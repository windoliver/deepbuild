import { describe, expect, it } from 'vitest';
import { distinctStates, ID, INVARIANTS, invariantsOf, MIN, PLANTED_CONFIGS, runTlc, said, violatedIn } from './helpers.ts';

describe(`criterion 1 ${ID.model} UniversalRouting covers repo links and questions`, () => {
  it(`${ID.model}: the design config still checks all five invariants and TLC finds no violation`, async () => {
    const cfg = 'UniversalTypeBox.cfg';
    const { code, out } = await runTlc(cfg);
    const problems: string[] = [];
    const checked = invariantsOf(cfg);
    for (const name of INVARIANTS) if (!checked.includes(name)) problems.push(`${cfg} does not check ${name}: it lists ${said(checked)}`);
    if (code !== 0 || !/Model checking completed\. No error has been found\./.test(out)) problems.push(`TLC on ${cfg} exited ${code}: ${out.slice(-1500)}`);
    if (violatedIn(out).length) problems.push(`TLC reports ${said(violatedIn(out))} violated`);
    if (code === 0 && distinctStates(out) < 2) problems.push(`TLC explored ${distinctStates(out)} distinct states: the model checks nothing`);
    expect(problems).toEqual([]);
  }, 12 * MIN);

  it.each(Object.entries(PLANTED_CONFIGS))(`${ID.model} wrong program: UniversalTypeBox.%s.cfg makes TLC report %s violated`, async (plant, invariant) => {
    const cfg = `UniversalTypeBox.${plant}.cfg`;
    const { out } = await runTlc(cfg);
    const problems: string[] = [];
    const checked = invariantsOf(cfg);
    for (const name of INVARIANTS) if (!checked.includes(name)) problems.push(`${cfg} does not check ${name}: it lists ${said(checked)}`);
    if (!violatedIn(out).includes(invariant)) problems.push(`TLC on ${cfg} did not report ${invariant} violated: ${out.slice(-1500)}`);
    expect(problems).toEqual([]);
  }, 12 * MIN);
});
