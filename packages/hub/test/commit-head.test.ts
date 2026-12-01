// #1726: a session's commits are read by the head its hook saw, not by the folder when the hook reaches the hub, and a
// call's commits are in the record before the session's next hook. The hub's git is slowed (rev-list sleeps), so the
// order can't come out right by luck, and your own commit is in the folder before the session's hooks reach the hub.
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { hookLine, send, session, withHub } from './hub.js';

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
