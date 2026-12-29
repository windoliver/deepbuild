import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { coverage } from '../src/adapter-facts.js';
import { Starts } from '../src/starts.js';

const ASK = 'ask:01';
let dir: string;
let shop: string;
let base: string;
let starts: Starts;
let recorded: string[];
let refusals: string[];

const git = (cwd: string, ...args: string[]): string => execFileSync('git', ['-C', cwd, '-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const branches = (): string[] => git(shop, 'branch', '--list', 'deep/*', '--format=%(refname:short)').split('\n').filter(Boolean);
const made = (): string[] => { const root = join(dir, 'root', 'worktrees', 'shop'); return existsSync(root) ? readdirSync(root) : []; };
const run = (worktree?: { path: string; branch: string; base: string }, told: string[] = []) =>
  starts.runStart({ ask: ASK, repo: shop, issue: 7, agent: 'claude-code', prompt: 'Work #7', told, ...(worktree ? { worktree } : {}) }).then((r) => r.status, (error: Error) => error.message);

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-starts-failed-')));
  [shop, recorded, refusals] = [join(dir, 'shop'), [], []];
  git(dir, 'init', '-q', '-b', 'main', 'shop');
  git(shop, 'commit', '-q', '--allow-empty', '-m', 'Start the shop');
  base = git(shop, 'rev-parse', 'main');
  for (const folder of ['bin', 'home', 'root']) mkdirSync(join(dir, folder));
  writeFileSync(join(dir, 'bin', 'claude'), `#!/bin/sh\necho "${coverage('claude-code').at(-1)} (Claude Code)"\n`, { mode: 0o755 });
  const approval = { repo: shop, issues: [7], agents: ['claude-code'], homes: { 'claude-code': join(dir, 'home') }, modes: {}, at_once: 1, plan_share: 100, until: null, hosts: [] };
  starts = new Starts({
    root: join(dir, 'root'), forge: 'http://forge.invalid', now: () => Date.now(), loginPath: () => `${join(dir, 'bin')}:/usr/bin:/bin`, agentsApp: () => undefined, windowUsed: () => undefined, credentials: { repoOf: () => undefined },
    supervisor: () => ({ start: async () => { throw Error('no terminal is free'); } }),
    raw: async (query: string) => (query.includes("'start.approval'") ? [{ ts: 1, data: JSON.stringify({ ...approval, ask: ASK }), answer: JSON.stringify({ decision: 'allow', token: 'click' }) }] : []),
    appendCore: async (kind: string, data: { reason?: string }) => { recorded.push(kind); if (kind === 'start.refused') refusals.push(data.reason!); },
  } as never);
});
afterEach(() => {
  chmodSync(join(dir, 'home'), 0o700);
  rmSync(dir, { recursive: true, force: true });
});

it.each([
  ['its agent has no terminal', () => undefined],
  ["its agent's settings can't be written", () => chmodSync(join(dir, 'home'), 0o500)],
  ['a hook of the repo fails once the worktree is made', () => writeFileSync(join(shop, '.git/hooks/post-checkout'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })],
])('a first start that fails because %s leaves no worktree and no branch, however often it is tried', async (_, breaks) => {
  breaks();
  const reasons = [await run(), await run(), await run()];
  expect(new Set(reasons).size).toBe(1);
  expect(reasons[0]).toMatch(/^claude-code didn't start: /);
  expect({ made: made(), branches: branches(), recorded: recorded.filter((kind) => kind === 'worktree.created') }).toEqual({ made: [], branches: [], recorded: [] });
});

it.each([['with what it had not committed', ['totals.txt']], ['though nothing in it changed', []]])("a next start that fails keeps the earlier attempt's worktree, %s", async (_, files) => {
  const path = join(dir, 'earlier');
  git(shop, 'worktree', 'add', '-q', '-b', 'deep/issue-7-abc123', path, base);
  for (const file of files) writeFileSync(join(path, file), 'half done\n');
  expect(await run({ path, branch: 'deep/issue-7-abc123', base })).not.toBe('started');
  expect({ kept: existsSync(path) && readdirSync(path).filter((name) => name !== '.git'), branches: branches() }, "the earlier attempt's worktree").toEqual({ kept: files, branches: ['deep/issue-7-abc123'] });
});

it.each([
  ['writes a file in it', 'echo mine > notes.txt'],
  ['commits in it', 'git -c user.name=T -c user.email=t@example.invalid commit -q --allow-empty -m Mine'],
])('a first start that fails keeps its worktree and branch once something %s, and records them', async (_, changes) => {
  writeFileSync(join(shop, '.git/hooks/post-checkout'), `#!/bin/sh\n${changes}\n`, { mode: 0o755 });
  expect(await run()).toMatch(/^claude-code didn't start: /);
  expect({ made: made().length, branches: branches().length, recorded: recorded.filter((kind) => kind === 'worktree.created') }, 'a worktree somebody changed').toEqual({ made: 1, branches: 1, recorded: ['worktree.created'] });
});

it('a version check that fails with a very long error refuses in the words the record keeps, short enough for a row', async () => {
  writeFileSync(join(dir, 'bin', 'claude'), '#!/bin/sh\nhead -c 20000 /dev/zero | tr "\\0" x >&2\nexit 1\n', { mode: 0o755 });
  const r = await starts.runStart({ ask: ASK, repo: shop, issue: 7, agent: 'claude-code', prompt: 'Work #7' });
  expect(refusals).toHaveLength(1);
  expect(r).toMatchObject({ status: 'refused', bound: 'version', reason: expect.stringMatching(/^claude-code can't start: .*x$/s) });
  expect((r as { reason: string }).reason === refusals[0], "the run is given the record's own words").toBe(true);
  expect(refusals[0]!.length).toBeLessThan(8100);
});

it('a refusal is on the record once while its reason stays the same, and again when it changes', async () => {
  writeFileSync(join(dir, 'bin', 'claude'), '#!/bin/sh\necho "9.9.9 (Claude Code)"\n', { mode: 0o755 });
  expect(await run()).toBe('refused');
  const reason = refusals.at(-1)!;
  expect(await run(undefined, [reason])).toBe('refused');
  expect(refusals).toEqual([reason]);
  writeFileSync(join(dir, 'bin', 'claude'), '#!/bin/sh\necho "9.9.8 (Claude Code)"\n', { mode: 0o755 });
  expect(await run(undefined, [reason])).toBe('refused');
  expect(refusals).toEqual([expect.stringContaining('9.9.9'), expect.stringContaining('9.9.8')]);
});
