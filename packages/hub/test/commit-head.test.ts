import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, expect, it } from 'vitest';
import { COMMITS } from '../src/hub-shared.js';
import { ulid } from '../src/wire.js';
import { hookLine, recorded, send, session, withHub } from './hub.js';

const SESSION = '7d2e4c1a-1726-4b2f-9c3d-5e6f7a8b9c0d';
const GIT = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
const SHIM = mkdtempSync('/tmp/hub-1726-git-');
writeFileSync(join(SHIM, 'git'), `#!/bin/sh\ncase " $* " in *" rev-list "*) sleep 1;; esac\nexec '${GIT}' "$@"\n`);
chmodSync(join(SHIM, 'git'), 0o755);
afterAll(() => rmSync(SHIM, { recursive: true, force: true }));

it('records the commit the session\'s hook saw, not yours made after it, and before the session\'s stop', async () => {
  await withHub(async (root, home) => {
    const s = session(home, SESSION);
    const git = (...args: string[]) => execFileSync(GIT, ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], {
      cwd: s.work, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    }).trim();
    const commit = (text: string, message: string) => { writeFileSync(join(s.work, 'cart.js'), text); git('add', '-A'); git('commit', '-q', '-m', message); return git('rev-parse', 'HEAD'); };
    git('init', '-q', '-b', 'main');
    const base = commit('total\n', 'Base');
    const sock = join(root, 'hub.sock');
    const head = (sha: string) => ({ head: { sha, branch: 'main' } });
    expect(await send(sock, hookLine(ulid(Date.now()), 'SessionStart', s.payload('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' }), head(base)))).toContain('"ack"');
    const fix = commit('total * quantity\n', 'Fix the cart total');
    const yours = commit('total * quantity\n// pay button only\n', 'Note the pay button');
    const input = { command: 'git commit -am "Fix the cart total"', description: 'Commit the fix' };
    const after = s.payload('PostToolUse', { tool_name: 'Bash', tool_input: input, tool_response: { stdout: '', stderr: '', interrupted: false }, tool_use_id: 'toolu_1726commit' });
    expect(await send(sock, hookLine(ulid(Date.now()), 'PostToolUse', after, head(fix)))).toContain('"ack"');
    expect(await send(sock, hookLine(ulid(Date.now()), 'Stop', s.payload('Stop', { stop_hook_active: false, last_assistant_message: 'Fixed and committed.' }), head(fix)))).toContain('"ack"');
    const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
    const rows = () => (db.prepare("SELECT kind, json_extract(data, '$.sha') AS sha FROM events WHERE session_id = ? AND kind IN ('commit.made', 'agent.stop') ORDER BY log_pos").all(SESSION) as { kind: string; sha: string | null }[])
      .map((r) => (r.kind === 'commit.made' ? `commit ${r.sha === fix ? 'fix' : r.sha === yours ? 'yours' : r.sha}` : 'stop'));
    try {
      // deadline: the hub's slowed git takes a second per read; the commit and the stop are in the record well within 15 s
      for (const until = Date.now() + 15_000; Date.now() < until && !(rows().includes('stop') && rows().some((r) => r.startsWith('commit'))); await new Promise((r) => setTimeout(r, 50)));
      // deadline: a second more, for a commit of yours a wrong program would record after the session's
      await new Promise((r) => setTimeout(r, 1500));
      expect(rows(), 'the session\'s commit, recorded by the head its hook saw, before its stop; yours never').toEqual(['commit fix', 'stop']);
    } finally {
      db.close();
    }
  }, { PATH: `${SHIM}:${process.env.PATH}` });
}, 60_000);

it("a stranger's commits the session only looked at, asking where they left main, are not its own", async () => {
  await withHub(async (root, home) => {
    const s = session(home, SESSION);
    const git = (...args: string[]) => execFileSync(GIT, ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: s.work, encoding: 'utf8' }).trim();
    const at = (branch: string) => ({ head: { sha: git('rev-parse', branch), branch } });
    git('init', '-q', '-b', 'main');
    git('commit', '-q', '--allow-empty', '-m', 'Base');
    git('checkout', '-q', '-b', 'theirs');
    git('commit', '-q', '--allow-empty', '-m', 'Theirs');
    const hook = (event: string, more: Record<string, unknown>, branch: string) => send(join(root, 'hub.sock'), hookLine(ulid(Date.now()), event, s.payload(event, more), at(branch)));
    await hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' }, 'main');
    await hook('PostToolUse', { tool_name: 'Bash', tool_input: { command: 'gh pr checkout 7 && git diff $(git merge-base HEAD main)' }, tool_response: { stdout: '', stderr: '', interrupted: false }, tool_use_id: 'toolu_looked' }, 'theirs');
    await hook('Stop', { stop_hook_active: false, last_assistant_message: 'I looked at the pull request.' }, 'theirs');
    expect(await recorded(root, SESSION, 'agent.stop', 1)).toBe(1);
    expect(await recorded(root, SESSION, 'commit.made', 0)).toBe(0);
  });
}, 60_000);

it('a call that makes commits is known however its command names git, and one that only reads them is not', () => {
  const makes = ['git commit -m x', 'cd shop && git pull --rebase', 'git -c user.name="Deep Agent" -C \'my shop\' commit -m x', '/usr/bin/git merge main', 'x=`git commit -m x`', 'bash -lc "git revert HEAD"', 'git --git-dir="my shop/.git" cherry-pick x'];
  const reads = ['git merge-base main HEAD', 'git log --grep commit', 'git show', 'git fetch', 'digit commit', `git${' -c'.repeat(60)}`];
  expect([...makes, ...reads].filter((command) => COMMITS.test(command))).toEqual(makes);
});

it('of all it brings into its folder, a session made only the commits git made there', async () => {
  await withHub(async (root, home) => {
    const s = session(home, SESSION);
    const gitIn = (cwd: string) => (...args: string[]) => execFileSync(GIT, ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.editor=true', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const git = gitIn(s.work);
    git('init', '-q', '-b', 'main');
    git('commit', '-q', '--allow-empty', '-m', 'Base');
    const theirs = join(home, 'theirs');
    git('clone', '-q', '.', theirs);
    const stranger = gitIn(theirs);
    for (const branch of ['fast', 'topic', 'fix', '(pick)']) {
      stranger('checkout', '-q', '-b', branch, 'origin/main');
      writeFileSync(join(theirs, `${branch}.txt`), branch);
      stranger('add', '-A');
      stranger('commit', '-q', '-m', branch);
    }
    git('fetch', '-q', theirs, '+refs/heads/*:refs/remotes/theirs/*');
    const hook = (event: string, more: Record<string, unknown>) => send(join(root, 'hub.sock'), hookLine(ulid(Date.now()), event, s.payload(event, more), { head: { sha: git('rev-parse', 'HEAD'), branch: null } }));
    const own: Record<string, string> = {};
    const call = async (name: string, ...steps: string[][]) => {
      for (const step of steps) git(...step);
      own[name] = git('rev-parse', 'HEAD');
      await hook('PostToolUse', { tool_name: 'Bash', tool_input: { command: steps.map((step) => `git ${step.join(' ')}`).join(' && ') }, tool_response: { stdout: '', stderr: '', interrupted: false }, tool_use_id: `toolu_${name}` });
    };
    await hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    await call('pulled', ['checkout', '-q', '-b', 'taken'], ['pull', '-q', theirs, '(pick)']);
    await call('forwarded', ['checkout', '-q', 'main'], ['merge', '-q', 'theirs/fast']);
    await call('merged', ['checkout', '-q', '--detach', 'theirs/topic'], ['merge', '-q', '-m', 'Merge main', 'main']);
    await call('picked', ['cherry-pick', 'theirs/fix']);
    await call('committed', ['checkout', '-q', '-b', 'work'], ['commit', '-q', '--allow-empty', '-m', 'Mine'], ['checkout', '-q', 'main'], ['merge', '-q', '--ff-only', 'work']);
    await call('moved', ['checkout', '-q', '-b', 'behind', 'theirs/topic~1'], ['commit', '-q', '--allow-empty', '-m', 'To move']);
    await call('rebased', ['pull', '-q', '--rebase', theirs, 'topic']);
    const beside = { tool_name: 'Bash', tool_input: { command: 'git -c user.name="Deep Agent" commit -q --allow-empty -m Beside' }, tool_use_id: 'toolu_beside' };
    const tool_response = { stdout: '', stderr: '', interrupted: false };
    await hook('PreToolUse', beside);
    git('commit', '-q', '--allow-empty', '-m', 'Beside');
    own.beside = git('rev-parse', 'HEAD');
    await hook('PostToolUse', { tool_name: 'Bash', tool_input: { command: 'npm test' }, tool_response, tool_use_id: 'toolu_other' });
    await hook('PostToolUse', { ...beside, tool_response });
    await recorded(root, SESSION, 'commit.made', 6);
    const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
    try {
      const made = db.prepare("SELECT json_extract(data, '$.sha') AS sha FROM events WHERE session_id = ? AND kind = 'commit.made' ORDER BY log_pos").all(SESSION) as { sha: string }[];
      expect(made.map(({ sha }) => Object.keys(own).find((name) => own[name] === sha) ?? git('log', '-1', '--format=%s', sha))).toEqual(['merged', 'picked', 'committed', 'moved', 'rebased', 'beside']);
    } finally {
      db.close();
    }
  });
}, 60_000);
