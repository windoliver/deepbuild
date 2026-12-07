import assert from 'node:assert/strict';
import test from 'node:test';
import { CRITERIA, emptyGitFolder, HOME_PATH, SEVEN, SIX, STACK_LINE, saysBlockedOnce, start, withHome } from './helpers.mjs';

for (const { script, label, first } of SIX) {
  test(`${CRITERIA.six} scripts/${script}.mjs at an empty git folder prints one BLOCKED line naming ${first} and exits 2`, () => {
    withHome((home) => {
      const run = start(`${script}.mjs`, ['--root', emptyGitFolder(home)], home);
      assert.notEqual(run.status, 0, `scripts/${script}.mjs passes at an empty git folder\n${run.shown}`);
      const line = saysBlockedOnce(run, label, home);
      assert.equal(line, `BLOCKED ${label}: ~/empty holds no ${first}`, run.shown);
    });
  });
}

for (const { script, label } of SEVEN) {
  test(`${CRITERIA.seven} scripts/${script}.mjs at an empty git folder prints one BLOCKED line, exits 2, with no stack trace and no home folder`, () => {
    withHome((home) => {
      const run = start(`${script}.mjs`, ['--root', emptyGitFolder(home)], home);
      assert.ok(!STACK_LINE.test(run.shown), `scripts/${script}.mjs ends in a stack trace at an empty git folder\n${run.shown}`);
      assert.ok(!HOME_PATH.test(run.shown), `scripts/${script}.mjs names a path under a home folder\n${run.shown}`);
      saysBlockedOnce(run, label, home);
    });
  });
}
