import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { affected, CHECKOUT, CRITERION, dump, lastLine, mergeBase, nodeFail, nodePass, redact, sandbox, TEST, tree, vitestPass } from './helpers.mjs';

const FILES = { 'tests/fixture-4280-pass.test.mjs': nodePass, 'tests/fixture-4280-fail.test.mjs': nodeFail, 'tests/fixture-4280/pass.test.ts': vitestPass };
const SUITES_LIMIT_MS = 1_200_000;
const timeless = (line) => line.replace(/ in \d+ s at load \d+; logs in .*$/, ' in <n> s at load <n>; logs in <logs>');
const box = sandbox(after);
let now, then;

before(async () => {
  const paths = Object.keys(FILES);
  now = await affected(box, tree(box, FILES, { name: 'now' }), paths);
  then = await affected(box, tree(box, FILES, { name: 'base', scriptsAt: mergeBase() }), paths);
}, TEST);

test(`${CRITERION.clean} for a run whose every log is under the bound, --results and the run's last line read as on the merge base`, TEST, () => {
  const all = () => `this checkout:\n${dump(box, now)}\nthe merge base:\n${dump(box, then)}`;
  assert.ok(then.resultsFile, `the merge base wrote no --results\n${all()}`);
  assert.deepEqual(now.resultsFile, then.resultsFile, `--results differs from the merge base's\n${all()}`);
  assert.equal(timeless(lastLine(now.stdout)), timeless(lastLine(then.stdout)), `the last line differs from the merge base's\n${all()}`);
  assert.equal(now.status, then.status, `the exit differs from the merge base's\n${all()}`);
});

test(`${CRITERION.clean} #2627's and #3567's suites pass unchanged`, { timeout: SUITES_LIMIT_MS + 60_000 }, async () => {
  const env = { ...process.env };
  for (const name of ['NODE_TEST_CONTEXT', 'DEEP_JOB_LOG_MIB']) delete env[name];
  const child = spawn(process.execPath, ['--test', 'tests/acceptance/2627/*.test.mjs', 'tests/acceptance/3567/*.test.mjs'], { cwd: CHECKOUT, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  box.groups.push(child.pid);
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  // deadline: the two suites are stopped by their own process group at their limit, so a hang reads as a failure.
  const timer = setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch {} }, SUITES_LIMIT_MS);
  const status = await new Promise((done) => child.on('close', (code, signal) => done(code ?? signal)));
  clearTimeout(timer);
  assert.equal(status, 0, `#2627's and #3567's suites did not pass (${status})\n${redact(output.slice(-6_000))}`);
});
