import assert from 'node:assert/strict';
import test from 'node:test';
import { checkout, checkoutEnvironment, linesOf, redacted, rulesCommand, run } from './helpers.mjs';
import { missingSurfaces, shippedStep } from './judges.mjs';
import { judgeBudget, madeReading, mergeBaseRules } from './timing.mjs';

const licenseReadingSeconds = 2;
const advisoriesStepSeconds = 30;

test("#2298.bab2e4ed AC6: on a reference Mac the license reading adds under 2 s to the repo rules the lint lane runs, read as their time on this checkout less the time of the merge base's repo rules over the same checkout", () => {
  const env = checkoutEnvironment();
  const warmUp = run(rulesCommand, { cwd: checkout, env });
  assert.ok(madeReading(linesOf(warmUp.output, 'licenses')), 'the repo rules make no license reading on this checkout (no PASS or FAIL licenses line, or an INVALID or BLOCKED one), so there is nothing to time');
  const before = mergeBaseRules();
  assert.equal(before.blocked, null, `BLOCKED: ${before.blocked}`);
  judgeBudget('the license reading adds', licenseReadingSeconds, () => {
    const without = run(before.command, { cwd: checkout, env });
    assert.ok(linesOf(without.output, 'deps').all.length > 0, `BLOCKED: the merge base's repo rules did not run over this checkout: ${redacted(without.output.trim().split('\n').at(-1))}`);
    const withReading = run(rulesCommand, { cwd: checkout, env });
    return Math.max(0, withReading.seconds - without.seconds);
  });
});

test("#2298.bab2e4ed AC6: on a reference Mac the advisories step takes under 30 s on this checkout, run as the release preflight runs it against the snapshots in this machine's cache", () => {
  const step = shippedStep();
  const missing = missingSurfaces(step);
  assert.ok(missing.length === 0, missing.join('\n'));
  const env = checkoutEnvironment({ DEEP_PREFLIGHT: 'release' });
  const oneRun = () => {
    const results = step.commands.map((command) => run(command, { cwd: checkout, env }));
    return { seconds: results.reduce((sum, { seconds }) => sum + seconds, 0), lines: linesOf(results.map(({ output }) => output).join('\n'), 'advisories') };
  };
  const warmUp = oneRun();
  assert.ok(madeReading(warmUp.lines), `BLOCKED: the advisories step made no reading on this machine, so its time can't be read: ${redacted(warmUp.lines.unread[0] ?? 'it printed no PASS or FAIL advisories line')}`);
  judgeBudget('the advisories step takes', advisoriesStepSeconds, () => oneRun().seconds);
});
