import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach } from 'vitest';
import { openRecord, ulid, type Connection } from '@deepbuild/record';
import { AskTasks } from '../src/ask-tasks.js';
import { renamedSince } from '@deepbuild/workspaces';

let dir = '';
afterEach(() => rmSync(dir, { recursive: true, force: true }));
export type AskTasksOptions = ConstructorParameters<typeof AskTasks>[0];
export const ASK = 'make the receipt show the rounded total';
export const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });

export async function askTasks(named: object, check: string | null, given: Partial<AskTasksOptions>) {
  dir = mkdtempSync(join(tmpdir(), 'ask-tasks-'));
  const repo = join(dir, 'repo');
  const file = join(repo, check ?? 'README.md');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, '#!/bin/sh\nexit 1\n');
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'base');
  const drafts = join(dir, 'drafts.json');
  writeFileSync(drafts, JSON.stringify({ drafts: [{ ...named, requirements: [{ id: 'R1', text: 'the receipt shows $18.01', source_line: 'ask', refuted_by: 'x', check: check, depth: 'unit', oracle: 'code' }], deliverables: [] }] }));
  let t = 1_760_000_000_000;
  const now = () => (t += 1000);
  const record = await openRecord({ path: join(dir, 'record.db'), now });
  const as = (writer: string, session: string): Connection => ({ writer, actor: 'you', scope: 'you', session, agent: 'claude-code' });
  const session = ulid(now());
  await record.append(as('hook', session), { v: 3, id: ulid(now()), kind: 'session.start', ts: now(), seq: `${now()}000000`, data: { agent: 'claude-code', worktree: repo, branch: null, thread: 'thread-1', billing: {}, loads: [] } });
  const tasks = new AskTasks({
    raw: (q, params) => record.raw(q, params), asks: () => { throw Error('no asks here'); }, issues: () => { throw Error('no issue source here'); }, now, plant: undefined, drafts, work: undefined, renamedSince,
    append: async (c, e) => { await record.append(c, e); }, connection: (s) => as('core', s), pin: async () => ({}),
    keep: async (bytes) => createHash('sha256').update(bytes).digest('hex'), run: async () => undefined, begins: () => true, snapshot: async () => undefined, invalid: async () => undefined, unresolved: () => undefined,
    spaces: { land: async () => undefined, fill: async () => undefined, pin: async () => undefined, keep: async () => false, claimState: async () => undefined, folderOf: () => undefined },
    ...given,
  });
  return { repo, record, tasks, session, now };
}
