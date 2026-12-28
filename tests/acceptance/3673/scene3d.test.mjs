import assert from 'node:assert/strict';
import test from 'node:test';
import { CAP, cargo, knownFailures, shown } from './helpers.mjs';

test('#3673.d9770d74 scripts/known-failures.json lists nothing for tests/acceptance/3016/ under lint, and cargo clippy -p deep-scene3d-render --all-targets --locked -- -D warnings exits 0', { timeout: CAP }, async () => {
  const known = knownFailures();
  const lint = [...Object.keys(known.lint ?? {}), ...Object.keys(known.lintIssues ?? {}), ...Object.values(known.lintIssues ?? {}).map((v) => JSON.stringify(v))];
  assert.deepEqual(lint.filter((entry) => entry.includes('tests/acceptance/3016/')), [], 'scripts/known-failures.json still lists lint under tests/acceptance/3016/');
  const ran = await cargo(['clippy', '-p', 'deep-scene3d-render', '--all-targets', '--locked', '--', '-D', 'warnings']);
  const findings = `${ran.stdout}\n${ran.stderr}`.split('\n').filter((line) => /^(?:error|warning)(?:\[[^\]]*\])?:/.test(line) && !/^warning: \d+ warnings? emitted/.test(line));
  assert.deepEqual(findings, [], `clippy printed findings on deep-scene3d-render\n${shown(ran)}`);
  assert.equal(ran.code, 0, `clippy on deep-scene3d-render did not exit 0\n${shown(ran)}`);
});
