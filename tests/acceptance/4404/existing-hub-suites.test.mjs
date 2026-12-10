import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const AC = '#4404.3b191c86';
const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
const SUITES = [
  'tests/acceptance/16/socket.test.ts',
  'tests/acceptance/909/lock.test.ts',
];

function vitestRun(files, env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(CHECKOUT, 'node_modules/vitest/vitest.mjs'), 'run', '--no-file-parallelism', ...files], { cwd: CHECKOUT, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { out += chunk; });
    child.on('close', (status) => resolve({ status, lines: out.split('\n') }));
    child.on('error', (error) => resolve({ status: -1, lines: [String(error)] }));
  });
}

test(`${AC} the existing hub startup tests (#16's socket tests) and lock and lost-lock recovery tests (#909's lock tests) pass as the checkout has them`, { timeout: 1_800_000 }, async (t) => {
  const missing = SUITES.filter((suite) => !existsSync(join(CHECKOUT, suite)));
  assert.deepEqual(missing, [], 'an existing suite this criterion runs is gone from the checkout');
  const env = { ...process.env, NO_COLOR: '1' };
  for (const key of Object.keys(env)) if (key.startsWith('NODE_TEST')) delete env[key];
  const ran = await vitestRun(SUITES, env);
  const summary = ran.lines.filter((line) => /^\s*(Test Files|Tests)\s/.test(line) || /^\s*(FAIL|×)\s/.test(line)).join('\n');
  t.diagnostic(summary);
  assert.equal(ran.status, 0, `the existing hub suites fail:\n${summary}\n${ran.lines.slice(-60).join('\n')}`.replaceAll(CHECKOUT, '<checkout>/'));
  assert.doesNotMatch(summary, /\bfailed\b/, `vitest reports a failure:\n${summary}`);
});
