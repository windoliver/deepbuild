import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { CHECKOUT } from './helpers.mjs';

const SUITE = 'tests/acceptance/3927';

const git = (...args) => {
  const ran = spawnSync('git', args, { cwd: CHECKOUT, encoding: 'utf8' });
  return { ok: ran.status === 0, out: ran.stdout.trim(), err: ran.stderr.trim() };
};

function env() {
  const out = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(?:NODE_OPTIONS|NODE_TEST_CONTEXT)$/.test(key)) out[key] = value;
  return out;
}

const count = (tap, word) => Number(new RegExp(`^# ${word} (\\d+)$`, 'm').exec(tap)?.[1] ?? NaN);

test(`#4216.48304ada #3927's suite passes unchanged`, { timeout: 20 * 60_000 }, () => {
  const base = git('merge-base', 'HEAD', 'origin/main');
  assert.ok(base.ok && base.out, `BLOCKED: no merge base of HEAD and origin/main: ${base.err}`);
  const diff = git('diff', '--stat', base.out, '--', SUITE);
  const untracked = git('ls-files', '--others', '--exclude-standard', '--', SUITE);
  assert.deepEqual({ diff: diff.out, untracked: untracked.out }, { diff: '', untracked: '' }, `${SUITE} must be the merge base's (${base.out}), unchanged`);

  const files = readdirSync(join(CHECKOUT, SUITE)).filter((file) => /\.test\.m?js$/.test(file)).sort();
  assert.ok(files.length > 0, `BLOCKED: ${SUITE} holds no test file`);
  for (const file of files) {
    const ran = spawnSync(process.execPath, ['--test', '--test-reporter=tap', join(SUITE, file)], { cwd: CHECKOUT, env: env(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const tally = { pass: count(ran.stdout, 'pass'), fail: count(ran.stdout, 'fail'), cancelled: count(ran.stdout, 'cancelled'), skipped: count(ran.stdout, 'skipped'), todo: count(ran.stdout, 'todo') };
    const tail = `${ran.stdout}\n${ran.stderr}`.trim().split('\n').slice(-60).join('\n');
    assert.ok(ran.status === 0 && tally.pass > 0 && tally.fail === 0 && tally.cancelled === 0 && tally.skipped === 0 && tally.todo === 0, `#3927's ${file} must pass every test it holds, unchanged; it exited ${ran.status} with ${JSON.stringify(tally)}:\n${tail}`);
  }
});
