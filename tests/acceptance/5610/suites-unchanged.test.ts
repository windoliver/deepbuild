import { describe, expect, it } from 'vitest';
import { inconclusive, none, requireMetal, runSuites, unchanged, type Ran } from './helpers.ts';

const ID = '#5610.b0595a31';

const SUITES = ['tests/acceptance/486/relief.test.ts', 'tests/acceptance/486-redraft-264a/relief-loop.test.ts'];
const PINS: Record<string, string> = {
  'tests/acceptance/486/relief.test.ts': 'b8ac7a8d9007bb0a7cc32abf6e4c43d767c9971fcf6698d14cc4e56d582f2d69',
  'tests/acceptance/486/helpers.ts': 'eae91bf86043630d3e9276fdb4c1818a1910a8491b81eba328672a273f0049cf',
  'tests/acceptance/486/reference.ts': 'f74e0485095b7a8fc6077ee4b8b5f4730869027c6e138036d524a7580efb4b4a',
  'tests/acceptance/486-redraft-264a/relief-loop.test.ts': 'b1178f2e650e82dde2a92567ad785500b978f3514f287ec1bc658efa97f7c9d0',
  'tests/acceptance/486-redraft-264a/helpers.ts': '89e69cc8b0ef1f7a2f3e0a819975b8c31a0a7ddff5eefad4163b253a8016ead8',
};

function judge(tests: Ran[]): { failed: string[]; unjudged: string[]; passed: number } {
  const failed: string[] = []; const unjudged: string[] = []; let passed = 0;
  for (const t of tests) {
    const at = `${t.file} › ${t.name.slice(0, 200)}`;
    if (t.status === 'passed') passed++;
    else if (t.status === 'failed' && /^\S*Error: INCONCLUSIVE:/.test(t.message)) unjudged.push(`${at}: ${t.message.slice(0, 400)}`);
    else if (t.status === 'failed') failed.push(`${at} fails: ${t.message.slice(0, 900)}`);
    else failed.push(`${at} did not run (${t.status})`);
  }
  return { failed, unjudged, passed };
}

describe(`${ID} #486's relief suites pass with the bounded core.bump@1`, () => {
  it(`${ID} tests/acceptance/486/relief.test.ts and tests/acceptance/486-redraft-264a/relief-loop.test.ts pass unchanged`, () => {
    requireMetal();
    none(unchanged(PINS), 'the two files and the helpers they import are the base\'s byte for byte');
    const run = runSuites(SUITES);
    const problems = [...run.missing.map((f) => `${f} did not run`), ...run.fileErrors];
    for (const f of SUITES) if (!run.tests.some((t) => t.file === f)) problems.push(`${f} reports no test`);
    const j = judge(run.tests);
    console.log(`${ID}: ${j.passed} of ${run.tests.length} tests passed in ${run.seconds} s; ${j.failed.length} failed, ${j.unjudged.length} INCONCLUSIVE`);
    none([...problems, ...j.failed], 'the two suites, run unchanged');
    if (j.unjudged.length) inconclusive(`these tests could not be judged here:\n  ${j.unjudged.join('\n  ')}`);
    expect(j.passed, 'every test in the two files passed').toBe(run.tests.length);
  }, 3 * 3_600_000 + 600_000);
});
