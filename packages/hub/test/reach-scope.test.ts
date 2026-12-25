import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAsks } from '@deepbuild/asks';
import { openRecord, type RecordStore } from '@deepbuild/record';
import { askForApproval, signingHeld } from '../src/approval-asks.js';
import { Channels, type ChannelAsk } from '../src/channels.js';
import { Devices } from '../src/trusted.js';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-hub-reach-')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

const ask = (handle: string, routes: string[]): ChannelAsk => ({
  handle, kind: 'choice', may_answer: null, question: `Question ${handle}?`, options: [{ id: 'keep', label: 'Keep it' }], status: 'shown', outcome: 'unanswered', answer: null, plan: null, revision: 1, routes,
});

describe('a person\'s own channels', () => {
  it('carry only the asks routed to that person, and the owner\'s channel keeps every ask', async () => {
    writeFileSync(join(dir, 'channels.json'), JSON.stringify({
      channels: { phone: { api: 'http://127.0.0.1:9' }, 'bob-chat': { api: 'http://127.0.0.1:9', person: 'bob' } },
      routes: [{ kinds: ['choice'], to: ['phone'] }, { kinds: ['choice'], to: ['bob-chat'] }],
    }));
    const sent = new Map<string, string[]>();
    const passes = new Map<string, number>();
    let look = (): void => undefined;
    const until = (met: () => boolean): Promise<void> => new Promise((resolve) => {
      // deadline: a send or a pass that never comes fails at the expects below, naming what was sent, not as the test's timeout
      const bound = setTimeout(resolve, 10_000);
      look = () => { if (met()) { clearTimeout(bound); resolve(); } };
      look();
    });
    const nothing = async (): Promise<void> => undefined;
    const channels = new Channels({
      root: dir, hub: 'test-hub', now: Date.now, devices: new Devices(join(dir, 'devices.json')),
      loaded: () => [{ name: 'phone', kind: 'device', steps: true }, { name: 'bob-chat', kind: 'chat', steps: false }],
      call: async (name, op, item) => {
        if (op === 'receive') {
          passes.set(name, (passes.get(name) ?? 0) + 1);
          look();
          return { answers: [], seen: [], conflict: null };
        }
        sent.set(name, [...(sent.get(name) ?? []), item!.thread_key]);
        look();
        return { outcome: 'delivered', ack: `${name}:${item!.thread_key}` };
      },
      asks: async () => [ask('ask:MAYA', ['maya']), ask('ask:BOB', ['bob']), ask('ask:BOTH', ['maya', 'bob']), ask('ask:OWNER', [])],
      append: nothing, answer: nothing, cancel: nothing,
    });
    channels.start();
    try {
      await until(() => (sent.get('phone')?.length ?? 0) >= 4 && (sent.get('bob-chat')?.length ?? 0) >= 2);
      const sentAt = new Map(passes);
      await until(() => ['phone', 'bob-chat'].every((name) => (passes.get(name) ?? 0) >= (sentAt.get(name) ?? 0) + 2));
    } finally {
      channels.stop();
    }
    expect(new Set(sent.get('bob-chat'))).toEqual(new Set(['ask:BOB', 'ask:BOTH']));
    expect(new Set(sent.get('phone'))).toEqual(new Set(['ask:MAYA', 'ask:BOB', 'ask:BOTH', 'ask:OWNER']));
  });
});

describe('a signed approval a run needs', () => {
  let record: RecordStore;
  afterEach(async () => { await record.close(); });

  it('reaches a person on the approvers list at the merge base as an ask that shows the change', async () => {
    const shop = join(dir, 'shop');
    mkdirSync(join(shop, '.deepbuild'), { recursive: true });
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: shop, encoding: 'utf8' }).trim();
    git('init', '-q', '-b', 'main');
    writeFileSync(join(shop, '.deepbuild', 'approvers'), 'maya namespaces="git" sk-ssh-ed25519@openssh.com AAAAGnNrLXNzaC1lZDI1NTE5QG9wZW5zc2guY29t\n');
    mkdirSync(join(shop, 'tests', 'acceptance', '7'), { recursive: true });
    writeFileSync(join(shop, 'tests', 'acceptance', '7', 'lane.json'), '{"alone":false}\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'base');
    git('branch', 'base');
    git('branch', '--set-upstream-to=base');
    writeFileSync(join(shop, 'tests', 'acceptance', '7', 'lane.json'), '{"alone":true,"why":"timing: one port"}\n');
    git('commit', '-q', '-am', 'run alone');
    const commit = git('rev-parse', 'HEAD');
    const now = Date.UTC(2026, 10, 28, 12, 0, 0);
    record = await openRecord({ path: join(dir, 'record.db'), now: () => now });
    const asks = await openAsks({ record, now: () => now, deliver: () => undefined });
    const connection = { writer: 'core', actor: 'bob', scope: 'repo:shop', project: 'repo:shop', session: 'S1' };
    await record.append({ ...connection, writer: 'hook' }, { v: 1, id: '01KB5Z0000AAAAAAAAAAAAAAAA', kind: 'session.start', ts: now, data: { agent: 'claude-code', worktree: shop, branch: 'main', thread: 'S1' } });
    expect(signingHeld(['no-approval-tag-push'])).toBe(true);
    expect(signingHeld(['no-force-push'])).toBe(false);
    const handle = await askForApproval({ worktree: shop, asks, connection, now });
    const events = await record.read({ after: 0, limit: 1000 });
    const created = events.find((e) => e.kind === 'ask.created' && `ask:${e.id}` === handle);
    const question = String((created?.data as { question?: string } | undefined)?.question);
    expect(question).toContain(`Approve commit ${commit.slice(0, 12)}'s change to tests/acceptance/7/lane.json?`);
    expect(question).toContain('-{"alone":false}');
    expect(question).toContain('+{"alone":true,"why":"timing: one port"}');
    expect(question).toContain(`Approves: tests/acceptance/7/lane.json' ${commit}`);
    expect(events.filter((e) => e.kind === 'ask.routed' && e.subject === handle).map((e) => e.data)).toEqual([{ to: 'maya', first: null, next: 'bob', because: 'approvers' }]);
    expect(await askForApproval({ worktree: shop, asks, connection, now })).toBe(handle);
  });

  it('is asked of nobody where a merge is the approval', async () => {
    const shop = join(dir, 'shop');
    mkdirSync(join(shop, '.deepbuild'), { recursive: true });
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: shop, encoding: 'utf8' }).trim();
    git('init', '-q', '-b', 'main');
    writeFileSync(join(shop, '.deepbuild', 'approvers'), 'merge\n');
    writeFileSync(join(shop, 'cart.ts'), 'one\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'base');
    git('branch', 'base');
    git('branch', '--set-upstream-to=base');
    writeFileSync(join(shop, 'cart.ts'), 'two\n');
    git('commit', '-q', '-am', 'change');
    const now = Date.UTC(2026, 10, 28, 12, 0, 0);
    record = await openRecord({ path: join(dir, 'record.db'), now: () => now });
    const asks = await openAsks({ record, now: () => now, deliver: () => undefined });
    await askForApproval({ worktree: shop, asks, connection: { writer: 'core', actor: 'you', scope: 'you' }, now });
    expect(await record.read({ after: 0, kinds: ['ask.created'] })).toEqual([]);
  });

  it('gives a command that signs when pasted as it stands, with a line for each file it approves', async () => {
    const shop = join(dir, 'shop');
    const files = ['tests/acceptance/7/lane.json', "tests/acceptance/7/it's.test.ts"];
    mkdirSync(join(shop, 'tests', 'acceptance', '7'), { recursive: true });
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: shop, encoding: 'utf8' }).trim();
    git('init', '-q', '-b', 'main');
    git('commit', '-q', '--allow-empty', '-m', 'base');
    git('branch', 'base');
    git('branch', '--set-upstream-to=base');
    for (const file of files) writeFileSync(join(shop, file), 'changed\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'two files');
    const now = Date.UTC(2026, 10, 28, 12, 0, 0);
    record = await openRecord({ path: join(dir, 'record.db'), now: () => now });
    const asks = await openAsks({ record, now: () => now, deliver: () => undefined });
    await askForApproval({ worktree: shop, asks, connection: { writer: 'core', actor: 'you', scope: 'you' }, now });
    const raised = (await record.read({ after: 0, limit: 100 })).find((e) => e.kind === 'ask.created');
    const question = String((raised?.data as { question?: string } | undefined)?.question);
    const [, pasted, pushed] = /(git -c gpg\.format=ssh .*) && git push origin refs\/tags\/(\S+)$/s.exec(question) ?? [];
    mkdirSync(join(dir, '.ssh'));
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', join(dir, '.ssh', 'deepbuild_approver')]);
    execFileSync('/bin/sh', ['-c', String(pasted)], { cwd: shop, env: { PATH: process.env.PATH, HOME: dir, GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' }, stdio: 'pipe' });
    const tag = git('cat-file', 'tag', String(pushed));
    expect([...tag.matchAll(/^Approves: (.+)$/gm)].map(([, file]) => file).sort()).toEqual([...files].sort());
    expect(tag).toContain('-----BEGIN SSH SIGNATURE-----');
  }, 60_000);
});
