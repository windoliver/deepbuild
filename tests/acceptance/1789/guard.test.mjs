import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { APPROVERS, people, tag } from '../../fixtures/approver.mjs';
import { REPO, ids, naming, record, run, scratch, show, sums, world } from './helpers.mjs';

const LIST = 'parity/lanes/quick.cases.json';
const fixture = (id) => `parity/fixtures/${id}/case.json`;
const GIT = ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
const git = (cwd, ...args) => execFileSync('git', [...GIT, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const list = (cases) => `${JSON.stringify({ schema: 'lane.cases@1', lane: 'quick', cases: cases.map((id) => ({ id, fixture: `parity/fixtures/${id}`, needs: [] })) }, null, 2)}\n`;

function write(cwd, files) {
  for (const [path, content] of Object.entries(files)) {
    if (content === null) rmSync(join(cwd, path), { recursive: true, force: true });
    else {
      mkdirSync(dirname(join(cwd, path)), { recursive: true });
      writeFileSync(join(cwd, path), content);
    }
  }
}

function scene(t, change, items) {
  const cwd = scratch(t, 'deep-1789-guard-');
  const keys = people();
  git(cwd, 'init', '-q', '-b', 'main');
  write(cwd, { [APPROVERS]: keys.list, [LIST]: list(ids(1, 12)), ...Object.fromEntries(ids(1, 12).map((id) => [fixture(id), `${JSON.stringify({ id })}\n`])) });
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-q', '-m', 'base');
  git(cwd, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(cwd, 'checkout', '-q', '-b', 'change');
  write(cwd, change);
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-q', '-m', 'Change the quick lane case list');
  if (items) tag(cwd, 'deep/approved/1', git(cwd, 'rev-parse', 'HEAD'), items, keys.maintainer);
  const issues = scratch(t, 'deep-1789-issues-');
  const env = { ...process.env, DEEP_PROOF_ISSUES: issues, DEEP_GATES: join(issues, 'no-gates') };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, [join(REPO, 'scripts', 'proof.mjs'), 'guard'], { cwd, env, encoding: 'utf8', timeout: 300_000, maxBuffer: 64 * 1024 * 1024 }); // deadline: a hung guard fails its test instead of the whole suite
  const stdout = result.stdout ?? '';
  return { status: result.status, stdout, stderr: result.stderr ?? '', lines: stdout.split('\n').filter(Boolean) };
}

const failsNaming = (result, ...parts) => result.lines.filter((line) => line.startsWith('FAIL guard:') && parts.every((part) => naming(line, part)));

test('#1789.3b1a40f7 a change that deletes c07 fixture folder and its row together fails the preflight naming the case, and passes as its own approved proposal; a reconcile with no guard on the list passes that change', (t) => {
  const removal = { [LIST]: list(ids(1, 12).filter((id) => id !== 'c07')), 'parity/fixtures/c07': null };

  const refused = scene(t, removal);
  assert.ok(failsNaming(refused, 'c07').length > 0, `the guard fails the unapproved removal with a line naming c07\n${show(refused)}`);
  assert.notEqual(refused.status, 0, 'the preflight fails');

  const approved = scene(t, removal, [`${LIST} › c07`, fixture('c07')]);
  assert.deepEqual(failsNaming(approved, 'c07'), [], `the removal as its own approved proposal draws no FAIL naming c07\n${show(approved)}`);
  assert.equal(approved.status, 0, `the approved proposal passes the guard\n${show(approved)}`);

  const added = scene(t, { [LIST]: list(ids(1, 13)), [fixture('c13')]: '{"id":"c13"}\n' });
  assert.equal(added.status, 0, `adding a row needs no approval\n${show(added)}`);

  const unguarded = world(t, { cases: ids(1, 12).filter((id) => id !== 'c07') });
  const reconciled = run(unguarded);
  sums(record(reconciled));
  assert.equal(record(reconciled).verdict, 'PASS', `the reconcile alone, on the list and folders the change leaves, passes it: only the guard can catch the removal\n${show(reconciled)}`);
});
