import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { JsonValue } from '@deepbuild/contracts';
import { openRecord, type Connection, type RecordStore } from '@deepbuild/record';
import { openAsks, type Asks } from '../src/index.js';

type Obj = { [key: string]: JsonValue };
const T0 = Date.UTC(2026, 9, 20, 12, 0, 0);
const HOUR = 3_600_000;
const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
const ASKS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '3d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'], fold: 5,
};

let n = 0;
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const ulid = (ms: number): string => {
  let time = '';
  for (let t = ms, i = 0; i < 10; i++, t = Math.floor(t / 32)) time = CROCKFORD[t % 32] + time;
  let tail = '';
  for (let k = ++n, i = 0; i < 16; i++, k = Math.floor(k / 32)) tail = CROCKFORD[k % 32] + tail;
  return time + tail;
};

let dir: string;
let now: number;
let record: RecordStore;
let asks: Asks | undefined;
const labels = new Map<string, string[]>();
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-asks-reach-'));
  now = T0;
  labels.clear();
  record = await openRecord({ path: join(dir, 'record.db'), now: () => now });
});
afterEach(async () => {
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});

async function open(settings: Obj = {}): Promise<Asks> {
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ asks: { ...ASKS, ...settings } }));
  asks = await openAsks({ record, now: () => now, deliver: () => undefined, home: dir, labels: async (session) => labels.get(session) ?? [] });
  return asks;
}

function repo(name: string): { path: string; git: (...args: string[]) => string; commit: (file: string, text: string) => void } {
  const path = join(dir, name);
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: path, encoding: 'utf8' }).trim();
  mkdirSync(path, { recursive: true });
  git('init', '-q', '-b', 'main');
  return {
    path, git,
    commit(file, text) {
      mkdirSync(dirname(join(path, file)), { recursive: true });
      writeFileSync(join(path, file), `${text}\n`);
      git('add', '-A');
      git('commit', '-q', '-m', `change ${file}`);
    },
  };
}

const person = (actor: string, session: string): Connection => ({ writer: `mcp:${session}`, actor, scope: 'repo:shop', project: 'repo:shop', session });
const start = (actor: string, session: string, worktree: string) => record.append({ writer: 'hook', actor, scope: 'repo:shop', project: 'repo:shop', session }, {
  v: 1, id: ulid(now), kind: 'session.start', ts: now, data: { agent: 'claude-code', worktree, branch: 'main', thread: session },
});
const choice = (question: string): Obj => ({
  kind: 'choice', may_answer: 'verified_channel', question,
  options: [{ id: 'keep', label: 'Keep it', decision: 'none' }, { id: 'drop', label: 'Drop it', decision: 'none' }],
  recommended: 'keep', deadline: T0 + 72 * HOUR, fallback: 'you', default: 'keep', provisional: false, owner: 'you',
  key: sha(question), pinned_to: { kind: 'evidence', ref: sha(question) },
});
async function routed(handle: string): Promise<Obj[]> {
  return (await record.read({ after: 0, limit: 10_000 })).filter((e) => e.kind === 'ask.routed' && e.subject === handle).map((e) => e.data as Obj);
}

describe('an ask routed by the labels of the issue its session works on', () => {
  it('reaches the people a labels rule names, and the approver when the issue carries none of them, whatever the question says', async () => {
    const shop = repo('shop');
    shop.commit('.deepbuild/owners.json', JSON.stringify({ v: 1, rules: [{ labels: ['area:web'], people: ['bob', 'maya'] }, { paths: ['api/'], people: ['maya'] }] }));
    const a = await open();
    await start('carol', 'S1', shop.path);
    await start('carol', 'S2', shop.path);
    labels.set('S1', ['type:bug', 'area:web']);
    labels.set('S2', ['area:api']);
    const web = await a.raise(person('carol', 'S1'), 'deep_ask.choice', choice('Should maya keep the cart button?'));
    const other = await a.raise(person('carol', 'S2'), 'deep_ask.choice', choice('Should bob keep the orders page?'));
    expect(await routed(web)).toEqual([{ to: 'bob', first: null, next: 'maya', because: 'owners' }]);
    expect(await routed(other)).toEqual([{ to: 'carol', first: null, next: null, because: 'approver' }]);
  });
});

describe('an owners file git could not read once', () => {
  it('is read again for the next ask at that commit, not taken as a repo with no owners (#22)', async () => {
    const shop = repo('shop');
    shop.commit('.deepbuild/owners.json', JSON.stringify({ v: 1, rules: [{ labels: ['area:web'], people: ['bob', 'maya'] }] }));
    const a = await open();
    await start('carol', 'S1', shop.path);
    labels.set('S1', ['area:web']);
    const path = process.env.PATH;
    const noGit = join(dir, 'no-git-here');
    mkdirSync(noGit);
    process.env.PATH = noGit;
    let unread: string;
    try {
      unread = await a.raise(person('carol', 'S1'), 'deep_ask.choice', choice('Should the cart button stay while git is off the path?'));
    } finally {
      process.env.PATH = path;
    }
    expect(await routed(unread), 'with git unreachable the owners file is unread, so the ask goes to its approver').toEqual([{ to: 'carol', first: null, next: null, because: 'approver' }]);
    const read = await a.raise(person('carol', 'S1'), 'deep_ask.choice', choice('Should the orders page stay once git is back?'));
    expect(await routed(read), 'with git back, the same commit\'s owners file is read and its rule routes the ask').toEqual([{ to: 'bob', first: null, next: 'maya', because: 'owners' }]);
  });
});

describe('a signed approval its run needs', () => {
  it('reaches the people .deepbuild/approvers lists at the merge base, not as the change edits it', async () => {
    const shop = repo('shop');
    shop.commit('.deepbuild/approvers', 'bob namespaces="git" sk-ssh-ed25519@openssh.com AAAAGnNrLXNzaC1lZDI1NTE5QG9wZW5zc2guY29t\nmaya namespaces="git" sk-ssh-ed25519@openssh.com AAAAGnNrLXNzaC1lZDI1NTE5QG9wZW5zc2guY29t');
    shop.git('branch', 'base');
    shop.git('branch', '--set-upstream-to=base');
    shop.commit('.deepbuild/approvers', 'eve namespaces="git" sk-ssh-ed25519@openssh.com AAAAGnNrLXNzaC1lZDI1NTE5QG9wZW5zc2guY29t');
    const commit = shop.git('rev-parse', 'HEAD');
    const a = await open();
    await start('carol', 'S1', shop.path);
    const handle = await a.raise({ writer: 'core', actor: 'carol', scope: 'repo:shop', project: 'repo:shop', session: 'S1' }, 'approval.needed', {
      kind: 'exception', may_answer: 'trusted_path', question: `Approve commit ${commit.slice(0, 12)}'s change to .deepbuild/approvers?`,
      options: [{ id: 'signed', label: 'I signed and pushed the approval', decision: 'none' }, { id: 'later', label: 'Not now', decision: 'none' }],
      recommended: 'signed', deadline: T0 + 48 * HOUR, fallback: 'you', default: 'later', provisional: false, owner: 'you',
      key: sha(commit), pinned_to: { kind: 'commit', ref: commit },
    });
    expect(await routed(handle)).toEqual([{ to: 'bob', first: null, next: 'maya', because: 'approvers' }]);
  });

  it('reaches nobody by a list that says merge, which names no person (#3850)', async () => {
    const shop = repo('shop');
    shop.commit('.deepbuild/approvers', 'merge\n');
    shop.git('branch', 'base');
    shop.git('branch', '--set-upstream-to=base');
    shop.commit('note.txt', 'work');
    const commit = shop.git('rev-parse', 'HEAD');
    const a = await open();
    await start('carol', 'S1', shop.path);
    const handle = await a.raise({ writer: 'core', actor: 'carol', scope: 'repo:shop', project: 'repo:shop', session: 'S1' }, 'approval.needed', {
      kind: 'exception', may_answer: 'trusted_path', question: `Approve commit ${commit.slice(0, 12)}'s change to a tagged test?`,
      options: [{ id: 'signed', label: 'I signed and pushed the approval', decision: 'none' }, { id: 'later', label: 'Not now', decision: 'none' }],
      recommended: 'signed', deadline: T0 + 48 * HOUR, fallback: 'you', default: 'later', provisional: false, owner: 'you',
      key: sha(commit), pinned_to: { kind: 'commit', ref: commit },
    });
    expect((await routed(handle)).filter((route) => route.to === 'merge' || route.because === 'approvers')).toEqual([]);
  });
});

describe('each person\'s own rate on Needs you', () => {
  it('shows a person\'s asks at their own batch, up to their own cap, apart from the owner\'s', async () => {
    const shop = repo('shop');
    shop.commit('.deepbuild/owners.json', JSON.stringify({ v: 1, rules: [{ paths: ['web/'], people: ['bob'] }] }));
    shop.commit('web/cart.ts', 'export const cart = [];');
    shop.git('branch', 'base');
    shop.git('branch', '--set-upstream-to=base');
    writeFileSync(join(shop.path, 'web/cart.ts'), 'export const cart = [1];\n');
    const a = await open({ batch: { every: '8h', cap: 20 }, people: { bob: { batch: { every: '1d', cap: 1 } } } });
    await start('carol', 'S1', shop.path);
    await start('you', 'S2', join(dir, 'none'));
    const bob1 = await a.raise(person('carol', 'S1'), 'deep_ask.choice', choice('Keep the cart button?'));
    const bob2 = await a.raise(person('carol', 'S1'), 'deep_ask.choice', choice('Keep the cart badge?'));
    const mine = await a.raise({ writer: 'mcp:S2', actor: 'you', scope: 'you', session: 'S2' }, 'deep_ask.choice', choice('Keep the footer?'));
    expect((await routed(bob1))[0]?.to).toBe('bob');
    const shown = async () => new Set((await a.inbox()).filter((r) => r.status === 'shown').map((r) => r.ask));
    now = Date.UTC(2026, 9, 20, 16, 0, 1);
    await a.tick();
    expect(await shown(), 'the owner\'s 16:00 batch shows the owner\'s ask alone').toEqual(new Set([mine]));
    now = Date.UTC(2026, 9, 21, 0, 0, 1);
    await a.tick();
    const later = await shown();
    expect(later.has(mine)).toBe(true);
    expect([bob1, bob2].filter((h) => later.has(h)), 'bob\'s day batch shows one of his asks, his cap').toHaveLength(1);
  });
});
