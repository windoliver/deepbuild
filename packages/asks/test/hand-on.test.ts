import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openRecord, type Connection, type RecordStore } from '@deepbuild/record';
import { openAsks } from '../src/index.js';

const T0 = Date.UTC(2026, 9, 20, 12, 0, 0);
const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
const PEOPLE = ['you', 'maya', 'bob'];

let dir: string;
let record: RecordStore;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-asks-hand-'));
  record = await openRecord({ path: join(dir, 'record.db'), now: () => T0 });
});
afterEach(async () => {
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});

function shopWithApiOwnedByMaya(): string {
  const path = join(dir, 'shop');
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: path });
  mkdirSync(join(path, '.deepbuild'), { recursive: true });
  git('init', '-q', '-b', 'main');
  writeFileSync(join(path, '.deepbuild/owners.json'), JSON.stringify({ v: 1, rules: [{ paths: ['api/'], people: ['maya'] }] }));
  git('add', '-A');
  git('commit', '-q', '-m', 'owners');
  mkdirSync(dirname(join(path, 'api/orders.ts')), { recursive: true });
  writeFileSync(join(path, 'api/orders.ts'), 'export const orders = [];\n');
  return path;
}

it('an ask raised in bob\'s session that reached maya can be handed on to bob, whose session raised it', async () => {
  const shop = shopWithApiOwnedByMaya();
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ asks: { deadline: { choice: '3d' }, default: { choice: 'recommended' }, fallback: ['change-owner'], fold: 5 } }));
  const asks = await openAsks({ record, now: () => T0, deliver: () => undefined, home: dir });
  const where = { scope: 'repo:shop', project: 'repo:shop' };
  await record.append({ writer: 'hook', actor: 'bob', ...where, session: 'S1' }, { v: 1, id: '01K74G4B6D8F0H2K4M6P8R0T2A', kind: 'session.start', ts: T0, data: { agent: 'claude-code', worktree: shop, branch: 'main', thread: 'S1' } });
  const question = 'Should an order keep a draft state?';
  const handle = await asks.raise({ writer: 'mcp:S1', actor: 'bob', ...where, session: 'S1' } as Connection, 'deep_ask.choice', {
    kind: 'choice', may_answer: 'verified_channel', question,
    options: [{ id: 'keep', label: 'Keep it', decision: 'none' }, { id: 'drop', label: 'Drop it', decision: 'none' }],
    recommended: 'keep', deadline: T0 + 72 * 3_600_000, fallback: 'you', default: 'keep', provisional: false, owner: 'you',
    key: sha(question), pinned_to: { kind: 'evidence', ref: sha(question) },
  });
  expect((await asks.inbox()).find((r) => r.ask === handle)?.routes).toEqual(['maya']);
  expect((await asks.handTo(handle, 'maya', PEOPLE)).to).toContain('bob');
  await asks.handOn({ writer: 'cli', actor: 'maya', ...where }, handle, 'bob', 'Bob wrote the orders page', PEOPLE);
  expect((await asks.inbox()).find((r) => r.ask === handle)?.handed.map((h) => [h.by, h.to])).toEqual([['maya', 'bob']]);
});

it('a signed approval is offered only to approvers who are people of its project, never to a name on the list alone', async () => {
  const path = join(dir, 'shop');
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: path, encoding: 'utf8' }).trim();
  mkdirSync(join(path, '.deepbuild'), { recursive: true });
  git('init', '-q', '-b', 'main');
  const key = 'namespaces="git" sk-ssh-ed25519@openssh.com AAAAGnNrLXNzaC1lZDI1NTE5QG9wZW5zc2guY29t';
  writeFileSync(join(path, '.deepbuild/approvers'), ['bob', 'maya', 'dave'].map((name) => `${name} ${key}`).join('\n'));
  git('add', '-A');
  git('commit', '-q', '-m', 'approvers');
  git('branch', 'base');
  git('branch', '--set-upstream-to=base');
  writeFileSync(join(path, 'note.txt'), 'work\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'work');
  const commit = git('rev-parse', 'HEAD');
  const asks = await openAsks({ record, now: () => T0, deliver: () => undefined, home: dir });
  const where = { scope: 'repo:shop', project: 'repo:shop' };
  await record.append({ writer: 'hook', actor: 'carol', ...where, session: 'S1' }, { v: 1, id: '01K74G4B6D8F0H2K4M6P8R0T2B', kind: 'session.start', ts: T0, data: { agent: 'claude-code', worktree: path, branch: 'main', thread: 'S1' } });
  const handle = await asks.raise({ writer: 'core', actor: 'carol', ...where, session: 'S1' }, 'approval.needed', {
    kind: 'exception', may_answer: 'trusted_path', question: `Approve commit ${commit.slice(0, 12)}'s change to note.txt?`,
    options: [{ id: 'signed', label: 'I signed and pushed the approval', decision: 'none' }, { id: 'later', label: 'Not now', decision: 'none' }],
    recommended: 'signed', deadline: T0 + 48 * 3_600_000, fallback: 'you', default: 'later', provisional: false, owner: 'you',
    key: sha(commit), pinned_to: { kind: 'commit', ref: commit },
  });
  expect((await asks.inbox()).find((r) => r.ask === handle)?.routes).toEqual(['bob']);
  expect((await asks.handTo(handle, 'bob', ['you', 'bob', 'maya', 'carol'])).to).toEqual(['maya']);
  await expect(asks.handOn({ writer: 'cli', actor: 'bob', ...where }, handle, 'dave', 'Dave signs these', ['you', 'bob', 'maya', 'carol'])).rejects.toThrow(/approvers list/);
});
