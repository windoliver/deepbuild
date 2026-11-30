import assert from 'node:assert/strict';
import test from 'node:test';
import { CAP, cargo, shown } from './helpers.mjs';

test('#3673.4bd8c804 cargo test -p deep-canvas-physics --locked passes every test it runs, as on the merge base', { timeout: CAP }, async () => {
  const ran = await cargo(['test', '-p', 'deep-canvas-physics', '--locked']);
  const results = [...`${ran.stdout}\n${ran.stderr}`.matchAll(/^test result: (\w+)\. (\d+) passed; (\d+) failed/gm)].map((m) => ({ ok: m[1], passed: Number(m[2]), failed: Number(m[3]) }));
  const failing = `${ran.stdout}\n${ran.stderr}`.split('\n').filter((line) => /^test .* \.\.\. FAILED$/.test(line));
  assert.deepEqual(failing, [], `deep-canvas-physics tests failed\n${shown(ran)}`);
  assert.ok(results.length > 0, `cargo test -p deep-canvas-physics printed no test result\n${shown(ran)}`);
  assert.ok(results.some((r) => r.passed > 0), `cargo test -p deep-canvas-physics ran no test\n${shown(ran)}`);
  assert.deepEqual(results.filter((r) => r.ok !== 'ok' || r.failed !== 0), [], `a deep-canvas-physics test binary failed\n${shown(ran)}`);
  assert.equal(ran.code, 0, shown(ran));
});
