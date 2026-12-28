import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { checkout, checkoutEnvironment, declaredLanes, redacted, rulesCommand, run, sameCommand } from './helpers.mjs';
import { judgeMainReading } from './judges.mjs';

const read = (path) => readFileSync(join(checkout, ...path.split('/')), 'utf8');

test('#2298.84ee5732 AC1: on this checkout the repo rules, which the lint lane runs, read the licenses with the thirteen allowed, the two development-only ones and the exception rows, pass, and print the crates and npm packages the locks hold, the count of distinct expressions and each exception row used', () => {
  const lanes = declaredLanes();
  const lint = lanes.checks.find(({ name }) => name === 'lint');
  assert.ok(lint?.commands.some((command) => sameCommand(command, rulesCommand)), `the lint lane of scripts/lanes.mjs runs node scripts/repo-rules.mjs${lanes.unread ? ` (${lanes.unread})` : ''}`);
  const rules = run(rulesCommand, { cwd: checkout, env: checkoutEnvironment() });
  assert.equal(rules.couldNotStart, null, `BLOCKED: ${rules.couldNotStart}`);
  const problems = judgeMainReading({ rules: JSON.parse(read('scripts/repo-rules.json')), cargoLock: read('Cargo.lock'), packageLock: read('package-lock.json'), output: rules.output });
  assert.ok(problems.length === 0, redacted(problems.join('\n')));
});
