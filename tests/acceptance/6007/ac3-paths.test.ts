import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, none, prebuild } from '../190/helpers.ts';
import { AC, runScript, type Use } from './helpers.ts';
import { passLayouts, type PassLayout } from './layouts.ts';
import { ASK, type Frame } from './programs.ts';
import { rulesOf } from './rules.ts';

prebuild(() => { logicBin(); });

const RULES = rulesOf();
let layouts: PassLayout[] | undefined;
const thousand = (): PassLayout[] => (layouts ??= passLayouts(RULES, 1000));
interface Wrong { said: 'open' | 'closed'; clearance: number; line: string }
function wrongPaths(use: Use): Wrong[] {
  const frames = thousand().map(({ units, passer }): Frame => ({ ask: ASK.choose, units, chooser: passer }));
  const { open } = runScript({ rules: RULES, frames, use }, `1,000 layouts on ${use}`, ['open']);
  return thousand().flatMap(({ paths, clearances, passer }, layout) => paths.flatMap((path, receiver): Wrong[] => {
    if (path === null || open[layout]![receiver] === Number(path === 'open')) return [];
    const said = path === 'open' ? 'closed' : 'open';
    return [{ said, clearance: clearances[receiver]!, line: `layout ${layout}, receiver ${receiver}: the pass from unit ${passer} is called ${said} (${open[layout]![receiver]}), and sampled every 1 cm it is ${path}` }];
  }));
}

describe(`${AC[3]} team.choose's open and closed paths are the ones a 1 cm sampling finds`, () => {
  it(`${AC[3]} on 1,000 seeded layouts, every pass's path is called open or closed as a reference that samples it every 1 cm finds it`, () => {
    const paths = thousand().flatMap((l) => l.paths);
    expect(Math.min(paths.filter((p) => p === 'open').length, paths.filter((p) => p === 'closed').length), 'the layouts hold open and closed paths').toBeGreaterThan(1000);
    none(wrongPaths('reference').map((w) => w.line), 'a path called wrong');
  }, TIMEOUT);

  it(`${AC[3]} a planted library that tests only an opponent's distance to the path calls a closed path open and fails, naming the layout and the receiver`, () => {
    const [first] = wrongPaths('testsDistance').filter((w) => w.said === 'open');
    expect(first?.line, 'the first closed path called open').toMatch(/^layout \d+, receiver \d+: the pass from unit \d+ is called open/);
    expect(first!.clearance, 'no opponent stands within a control radius of it').toBeGreaterThan(RULES.speeds.control.radius);
  }, TIMEOUT);
});
