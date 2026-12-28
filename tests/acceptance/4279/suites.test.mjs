import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { CHECKOUT } from './helpers.mjs';

const SUITES = ['2627', '3567'];
const LIMIT_MS = 1_500_000;

const files = (suite) => readdirSync(join(CHECKOUT, 'tests/acceptance', suite)).filter((name) => name.endsWith('.test.mjs')).map((name) => `tests/acceptance/${suite}/${name}`);

test("#4279.caf2a27b #2627's and #3567's suites pass unchanged", { timeout: LIMIT_MS + 60_000 }, async () => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_OPTIONS;
  const child = spawn(process.execPath, ['--test', ...SUITES.flatMap(files)], { cwd: CHECKOUT, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  let limited = false;
  // deadline: the two suites still running at their limit are stopped by their own process group, so a hang reads as a failure.
  const timer = setTimeout(() => { limited = true; try { process.kill(-child.pid, 'SIGKILL'); } catch {} }, LIMIT_MS);
  const status = await new Promise((done) => child.on('close', (code) => done(code)));
  clearTimeout(timer);
  const tail = output.length > 6_000 ? `…${output.slice(-6_000)}` : output;
  assert.ok(!limited, `#2627's and #3567's suites were still running ${LIMIT_MS / 60_000} min after their start\n${tail}`);
  assert.equal(status, 0, `#2627's and #3567's suites don't pass\n${tail}`);
  assert.match(output, /ℹ fail 0\b/, `#2627's and #3567's suites report failures\n${tail}`);
});
