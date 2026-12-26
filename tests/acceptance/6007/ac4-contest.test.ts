import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { AC, runScripts, type Use } from './helpers.ts';
import { HEAD } from './programs.ts';
import { rulesOf } from './rules.ts';
import { CONTESTS, RIVALS, contestFrames } from './scripts.ts';

prebuild(() => { logicBin(); });

function winners(use: Use): [number[], number[]] {
  const scripts = [contestFrames(0), contestFrames(1)];
  const [onTime, late] = runScripts(scripts.map(({ frames }) => ({ rules: rulesOf(), frames, use })), `${CONTESTS} contests on ${use}`, ['head'])
    .map(({ head }, i) => {
      expect(head.at(-1)![HEAD.contests], 'each time two units reach the ball at one step is a contest').toBe(CONTESTS);
      return scripts[i]!.at.map((k) => head[k]![HEAD.holder]!);
    });
  return [onTime!, late!];
}
const changed = ([onTime, late]: [number[], number[]]): string[] => onTime.flatMap((unit, i) => (unit === late[i] ? [] : [`contest ${i}: unit ${unit} wins it, and unit ${late[i]} when it comes one step later`]));

describe(`${AC[4]} a contest's winner doesn't depend on the step it comes at`, () => {
  it(`${AC[4]} two units that reach a loose ball at one step and one arrival time get the same winner when the contest comes one step later, in each of ${CONTESTS} contests that both units win some of`, () => {
    const both = winners('reference');
    expect([...new Set(both[0])].sort((a, b) => a - b), 'the draw gives the ball to either unit').toEqual([...RIVALS]);
    expect(changed(both), 'no winner changes').toEqual([]);
  }, TIMEOUT);

  it(`${AC[4]} a planted library that draws from the step's seed changes a winner and fails, naming the contest`, () => {
    expect(changed(winners('drawsByStep'))[0], 'the first winner changed').toMatch(/^contest \d+: unit (3|14) wins it, and unit (3|14) when it comes one step later$/);
  }, TIMEOUT);
});
