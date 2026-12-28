import assert from 'node:assert/strict';
import test from 'node:test';
import { CAP, cargo, shown } from './helpers.mjs';

test('#3673.9b0071d5 cargo clippy --workspace --all-targets --locked -- -D warnings exits 0 with no finding', { timeout: CAP }, async () => {
  const ran = await cargo(['clippy', '--workspace', '--all-targets', '--locked', '--', '-D', 'warnings']);
  const findings = `${ran.stdout}\n${ran.stderr}`.split('\n').filter((line) => /^(?:error|warning)(?:\[[^\]]*\])?:/.test(line) && !/^warning: \d+ warnings? emitted/.test(line));
  assert.deepEqual(findings, [], `clippy printed findings on the workspace\n${shown(ran)}`);
  assert.equal(ran.code, 0, `clippy on the workspace did not exit 0\n${shown(ran)}`);
});
