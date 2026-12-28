import { describe, expect, it } from 'vitest';
import { AC2, none, requireReference, runVitestFiles, unchangedFiles, verdictsOf } from './helpers.ts';

const SUITE_2033 = [
  'tests/acceptance/2033/ac1-sun-lit.test.ts',
  'tests/acceptance/2033/ac2-sun-wall.test.ts',
  'tests/acceptance/2033/ac3-local-lit.test.ts',
  'tests/acceptance/2033/ac4-local-wall.test.ts',
];
const PINS_2033: Record<string, string> = {
  'tests/acceptance/2033/ac1-sun-lit.test.ts': '7c8513a7f7f378d399b447196df733515cba538b62d4fe2a8dad0928c0d86dca',
  'tests/acceptance/2033/ac2-sun-wall.test.ts': 'de1b4717f735860271772bb89c5bab0a17902ff2d0564391075c3d8c2cf104c9',
  'tests/acceptance/2033/ac3-local-lit.test.ts': 'e5674d16075d7c598893ee2400707f49e0255e933cc716347c9bc9a6b6b6cb2d',
  'tests/acceptance/2033/ac4-local-wall.test.ts': 'c6ce497b94ad9d6c86c9424fc288f679b61bddbb4633c6913fe8c7a3a3c926ed',
  'tests/acceptance/2033/helpers.ts': 'e9e34e92a12a83afd29ff9cd7da5b0d3d6a715237dcc64827d0090c109b8122b',
};
const SUITE_1297 = [
  'tests/acceptance/1297/convex-sun.test.ts',
  'tests/acceptance/1297-redraft-2047/ac2-shadow-edge.test.ts',
];
const PINS_1297: Record<string, string> = {
  'tests/acceptance/1297/convex-sun.test.ts': '4e4969a1df4f8961dc4fdd380b41f637a42bf325a341381ba15de16b3ca73e66',
  'tests/acceptance/1297/helpers.ts': '55f9997b8adce4a04eda6de22a47ed91e8be81a9ae6346495ff2154826dce063',
  'tests/acceptance/1297-redraft-2047/ac2-shadow-edge.test.ts': '4dd0995ef4735231b7a3e80d190ef10487b6a27dcf9e70313c5586df8d6db5b9',
  'tests/acceptance/1297-redraft-2047/helpers.ts': 'ec61bf7aa2c2efba34e5954e8910d82e5bda1aa72e9c422d7629da70863e5498',
};

function judgeSuite(files: readonly string[], pins: Record<string, string>, owner: string, skip: (note?: string) => never): void {
  none(unchangedFiles(pins), `${owner}'s test files and the helpers they import keep the base's bytes`);
  const run = runVitestFiles(files, 6);
  const v = verdictsOf(run, files);
  console.log([`${AC2} ${owner}: ${v.passed.length} passed, ${v.failed.length} failed, ${v.inconclusive.length} not judged here, in ${run.seconds} s`, ...run.tests.map((t) => `  ${t.status}: ${t.file} › ${t.name.slice(0, 160)}${t.message ? ` (${t.message.slice(0, 300)})` : ''}`)].join('\n'));
  none(v.failed, `${owner}'s tests, run unchanged`);
  if (v.inconclusive.length) skip(`INCONCLUSIVE: ${owner}'s tests that this machine can't judge:\n  ${v.inconclusive.join('\n  ')}\nthis is not a pass`);
  expect(v.passed.length, `${owner}'s tests all ran and passed`).toBeGreaterThan(0);
}

describe(`${AC2} #2033's and #1297's tests still pass unchanged`, () => {
  it(`${AC2} #2033's four files (sun and local lights, lit pixels and the plane behind the wall) pass unchanged`, (ctx) => {
    requireReference(ctx.skip);
    judgeSuite(SUITE_2033, PINS_2033, '#2033', ctx.skip);
  }, 6 * 3_600_000 + 600_000);

  it(`${AC2} #1297's files (the convex sphere under a casting sun, and the flat face's shadow edge through #424's and #422's suites) pass unchanged`, (ctx) => {
    requireReference(ctx.skip);
    judgeSuite(SUITE_1297, PINS_1297, '#1297', ctx.skip);
  }, 6 * 3_600_000 + 600_000);
});
