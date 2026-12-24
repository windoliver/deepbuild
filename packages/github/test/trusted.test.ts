import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openGitHub } from '../src/index.ts';

const NONE = '0'.repeat(40);
const NEWEST = '/repos/acme/shop/activity?per_page=100';
const OLD = '/repos/acme/shop/activity?ref=refs%2Fheads%2Fold&per_page=100';
const PULLS = '/repos/acme/shop/pulls?state=open&per_page=100';
const FORK = '/repos/sam/shop/activity?ref=refs%2Fheads%2Fchange&per_page=100';
const LIMITED = { message: 'You have exceeded a secondary rate limit.' };
let dir: string;
let main: string;
let answers: Record<string, unknown>;
let asked: string[];
let sessions: string[];
let token: string | undefined;
let server: Server;
let api: string;

const git = (...args: string[]): string =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const commit = (message: string): string => {
  git('commit', '-q', '--allow-empty', '-m', message);
  return git('rev-parse', 'HEAD');
};
const time = (minute: number): string => new Date(Date.UTC(2026, 11, 22, 0, minute)).toISOString();
const shown = (shas: string): object[] => shas.split('\n').filter(Boolean).map((sha) => ({ sha, commit: { tree: { sha: NONE } } }));
const compared = (after: string, before = 'main'): string => `/repos/acme/shop/compare/${before}...${after}`;
const newest = (tip: string): string => `/repos/acme/shop/commits?sha=${tip}&per_page=100`;
const pushed = (minute: number, ref: string, after: string, actor: string): object => {
  answers[compared(after)] = { commits: shown(git('rev-list', '--reverse', `${main}..${after}`)) };
  return { id: minute, ref: `refs/heads/${ref}`, before: NONE, after, timestamp: time(minute), actor: { login: actor } };
};
const inFork = (sha: string, opened: number, record: unknown, repo: object | null = { full_name: 'sam/shop' }): void => {
  answers[PULLS] = [{ number: 7, created_at: time(opened), head: { ref: 'change', sha, repo }, base: { ref: 'main', repo: { full_name: 'acme/shop' } } }];
  answers[FORK] = record;
};
const fresh = (): string => join(mkdtempSync(join(dir, 'hub-')), 'github.json');
const github = (yours: string[] = [], state = fresh()) => openGitHub({
  api, state, snapshots: join(dir, 'none'), raw: async (_sql, params = []) => params.filter((sha) => sessions.includes(String(sha))).map((sha) => ({ sha })), reads: async () => token, posts: async () => 'token',
  settings: () => ({ delivery: {}, yours }), sessions: () => [], unguarded: async () => undefined, pushed: async () => undefined, hear: () => undefined,
});
const compares = (): string[] => asked.filter((path) => path.includes('/compare/'));

beforeEach(async () => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-trusted-')));
  git('init', '-q', '-b', 'main');
  main = commit('main');
  git('update-ref', 'refs/remotes/origin/main', main);
  [asked, sessions, token] = [[], [], 'token'];
  answers = { '/repos/acme/shop': { default_branch: 'main' }, [PULLS]: [], '/user': { login: 'maya' } };
  server = createServer((req, res) => {
    asked.push(req.url!);
    const body = answers[req.url!] ?? 404;
    res.writeHead(body === LIMITED ? 403 : typeof body === 'number' ? body : 200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
  api = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise((done) => { server.close(done); });
  rmSync(dir, { recursive: true, force: true });
});

it('a commit the login you sign in with pushed is yours, and one another account pushed is not until you name that account', async () => {
  const mine = commit('mine');
  const sams = commit("sam's, on top of mine");
  answers[NEWEST] = [pushed(2, 'theirs', sams, 'sam'), pushed(1, 'mine', mine, 'maya')];
  expect(await github().trusted('acme/shop', dir, mine)).toBe(true);
  expect(await github().trusted('acme/shop', dir, sams)).toBe(false);
  expect(await github(['sam']).trusted('acme/shop', dir, sams)).toBe(true);
});

it('a sign-in that GitHub gives no login for makes nothing yours, and one that could not be read says so', async () => {
  const mine = commit('mine');
  answers[NEWEST] = [pushed(1, 'mine', mine, 'maya')];
  answers['/user'] = 403;
  expect(await github().trusted('acme/shop', dir, mine)).toBe(false);
  answers['/user'] = 502;
  await expect(github().trusted('acme/shop', dir, mine)).rejects.toThrow('502');
});

it("a branch you pushed before GitHub's newest changes is read from its own record, where a commit another account pushed first stays theirs", async () => {
  const sams = commit("sam's");
  const recent = pushed(9, 'theirs', sams, 'sam');
  const mine = commit("mine, on top of sam's");
  git('checkout', '-q', '--detach', main);
  const old = commit('mine alone');
  answers[NEWEST] = [recent];
  answers[OLD] = [pushed(2, 'old', old, 'maya')];
  const landing = { main, from: { repo: 'acme/shop', branch: 'old' } };
  expect(await github().trusted('acme/shop', dir, old)).toBe(false);
  expect(await github().trusted('acme/shop', dir, old, landing)).toBe(true);
  answers[OLD] = [pushed(12, 'old', mine, 'maya')];
  expect(await github().trusted('acme/shop', dir, mine, landing)).toBe(false);
});

it("a branch of yours that another account's pull request builds on is still yours, whichever of the two is asked about first", async () => {
  const old = commit('mine');
  const sams = commit("sam's, on top of mine");
  inFork(sams, 5, [pushed(5, 'change', sams, 'sam')]);
  answers[NEWEST] = [];
  answers[OLD] = [pushed(2, 'old', old, 'maya')];
  const theirs = [sams, { main, from: { repo: 'sam/shop', branch: 'change' } }, false] as const;
  const yours = [old, { main, from: { repo: 'acme/shop', branch: 'old' } }, true] as const;
  for (const order of [[theirs, yours], [yours, theirs]]) {
    const one = github();
    for (const [head, landing, trusted] of order) expect(await one.trusted('acme/shop', dir, head, landing)).toBe(trusted);
  }
});

it('what a push brought is asked for once, however often GitHub is asked who made it, and nothing about a commit it named', async () => {
  const mine = commit('mine');
  answers[NEWEST] = [pushed(1, 'mine', mine, 'maya')];
  const nobodys = commit('pushed by nobody GitHub names');
  const one = github();
  expect([await one.trusted('acme/shop', dir, nobodys), await one.trusted('acme/shop', dir, nobodys)]).toEqual([false, false]);
  expect(asked.filter((path) => path === NEWEST)).toHaveLength(2);
  expect(compares()).toHaveLength(1);
  asked = [];
  expect(await one.trusted('acme/shop', dir, mine)).toBe(true);
  expect(asked).toEqual([]);
});

it('a commit another account pushed to its fork before you pushed it to your repo stays theirs', async () => {
  const sams = commit("sam's");
  answers[NEWEST] = [pushed(5, 'change', sams, 'maya')];
  expect(await github().trusted('acme/shop', dir, sams)).toBe(true);
  inFork(sams, 9, [pushed(1, 'change', sams, 'sam')]);
  expect(await github().trusted('acme/shop', dir, sams)).toBe(false);
  inFork(sams, 9, [pushed(9, 'change', sams, 'sam')]);
  expect(await github().trusted('acme/shop', dir, sams)).toBe(true);
});

it("a pull request whose fork is gone, or that GitHub refuses to show, is nobody's from the day it was opened", async () => {
  const sams = commit("sam's");
  answers[NEWEST] = [pushed(5, 'change', sams, 'maya')];
  for (const gone of [() => inFork(sams, 3, 404, null), () => inFork(sams, 3, 403)]) {
    gone();
    expect(await github().trusted('acme/shop', dir, sams)).toBe(false);
    expect(await github(['sam']).trusted('acme/shop', dir, sams)).toBe(false);
  }
  inFork(sams, 9, 404, null);
  expect(await github().trusted('acme/shop', dir, sams)).toBe(true);
});

it("a bot you named is yours in your repo and nobody in a fork, where anyone's workflow pushes under that name", async () => {
  const bots = commit("a bot's");
  answers[NEWEST] = [pushed(1, 'change', bots, 'github-actions[bot]')];
  expect(await github(['github-actions[bot]']).trusted('acme/shop', dir, bots)).toBe(true);
  answers[NEWEST] = [];
  inFork(bots, 1, [pushed(1, 'change', bots, 'github-actions[bot]')]);
  expect(await github(['github-actions[bot]']).trusted('acme/shop', dir, bots)).toBe(false);
});

it('an account is the same however its name is cased', async () => {
  const mine = commit('mine');
  const sams = commit("sam's");
  answers[NEWEST] = [pushed(2, 'theirs', sams, 'sam'), pushed(1, 'mine', mine, 'Maya')];
  expect(await github(['Sam']).trusted('acme/shop', dir, sams)).toBe(true);
});

it("a push GitHub can't compare, or only in part, is read from the newest commits it left, without those that were there", async () => {
  const sams = commit("sam's, pushed before the record begins");
  const mine = commit('mine');
  const last = commit('mine too');
  answers[newest('main')] = shown(main);
  answers[newest(last)] = shown(git('rev-list', last));
  answers[NEWEST] = [pushed(1, 'mine', last, 'maya')];
  answers[compared(last)] = 502;
  expect(await github().trusted('acme/shop', dir, last)).toBe(true);
  answers[compared(last)] = { total_commits: 3, commits: shown(`${sams}\n${mine}`) };
  expect(await github().trusted('acme/shop', dir, last)).toBe(true);
  answers[NEWEST] = [{ ...pushed(1, 'mine', last, 'maya'), before: sams }];
  answers[compared(last, sams)] = 502;
  answers[newest(sams)] = shown(git('rev-list', sams));
  expect(await github().trusted('acme/shop', dir, last)).toBe(false);
  expect(await github().trusted('acme/shop', dir, last, { main: sams })).toBe(true);
});

it("a push GitHub can't read now leaves open only whose the commits pushed after it are, since it may have brought them", async () => {
  const first = commit('mine');
  const unread = commit("sam's");
  git('checkout', '-q', '--detach', main);
  const later = commit('mine too');
  answers[NEWEST] = [pushed(3, 'later', later, 'maya'), pushed(2, 'theirs', unread, 'sam'), pushed(1, 'mine', first, 'maya')];
  [answers[compared(unread)], answers[newest(unread)]] = [502, 502];
  expect(await github().trusted('acme/shop', dir, first)).toBe(true);
  await expect(github().trusted('acme/shop', dir, later)).rejects.toThrow('502');
  await expect(github().trusted('acme/shop', dir, unread)).rejects.toThrow('502');
});

it('a push whose commits GitHub has no more holds up nothing', async () => {
  const gone = commit("sam's");
  git('checkout', '-q', '--detach', main);
  const mine = commit('mine');
  answers[NEWEST] = [pushed(2, 'mine', mine, 'maya'), pushed(1, 'theirs', gone, 'sam')];
  [answers[compared(gone)], answers[newest(gone)]] = [404, 404];
  expect(await github().trusted('acme/shop', dir, mine)).toBe(true);
  expect(await github().trusted('acme/shop', dir, gone)).toBe(false);
});

it.each([['of a fork', { full_name: 'sam/shop' }], ['whose fork is gone', null]])("a pull request %s whose commits GitHub doesn't show holds up nothing, and what it held first counts once GitHub shows it", async (_whose, repo) => {
  const mine = commit('mine');
  const sams = commit("sam's, on top of mine");
  answers[NEWEST] = [pushed(5, 'mine', mine, 'maya')];
  const one = github();
  inFork(sams, 3, [], repo);
  [answers[compared(sams)], answers[newest(sams)]] = [404, 404];
  expect(await one.trusted('acme/shop', dir, mine)).toBe(true);
  expect(await one.trusted('acme/shop', dir, sams)).toBe(false);
  inFork(sams, 3, [pushed(1, 'change', sams, 'sam')], repo);
  expect(await one.trusted('acme/shop', dir, mine)).toBe(false);
});

it("a push whose old tip GitHub has no more is still the first of what its new one holds, and nobody's", async () => {
  const sams = commit("sam's");
  answers[NEWEST] = [pushed(5, 'mine', sams, 'maya'), { ...pushed(1, 'theirs', sams, 'sam'), before: '9'.repeat(40) }];
  answers[newest('main')] = shown(main);
  answers[newest(sams)] = shown(git('rev-list', sams));
  expect(await github().trusted('acme/shop', dir, sams)).toBe(false);
  expect(await github(['sam']).trusted('acme/shop', dir, sams)).toBe(false);
});

it.each([["your repo's pushes", NEWEST], ['its open pull requests', PULLS]])('while GitHub refuses to list %s no commit counts as yours, and once it lists them yours does', async (_what, list) => {
  const mine = commit('mine');
  const landing = { main, from: { repo: 'acme/shop', branch: 'old' } };
  answers[NEWEST] = [];
  answers[OLD] = [pushed(1, 'old', mine, 'maya')];
  for (const refusal of [403, 404]) {
    const one = github();
    answers[list] = refusal;
    expect(await one.trusted('acme/shop', dir, mine, landing)).toBe(false);
    answers[list] = [];
    expect(await one.trusted('acme/shop', dir, mine, landing)).toBe(true);
  }
});

it("a fork's newest push that GitHub doesn't show yet, or refuses to, counts as nobody's only until it does", async () => {
  const mine = commit('mine, from my other account');
  const push = pushed(7, 'change', mine, 'sam');
  answers[NEWEST] = [];
  const one = github(['sam']);
  for (const [record, trusted] of [[[], false], [403, false], [[push], true]] as const) {
    inFork(mine, 3, record);
    expect(await one.trusted('acme/shop', dir, mine)).toBe(trusted);
  }
});

it.each([['another account pushed', { full_name: 'sam/shop' }], ['a fork that is gone held', null]])("a commit %s stays theirs once GitHub shows that no more, also for a hub started since", async (_whose, repo) => {
  const sams = commit("sam's");
  answers[NEWEST] = [pushed(5, 'change', sams, 'maya')];
  inFork(sams, 3, [pushed(1, 'change', sams, 'sam')], repo);
  const state = fresh();
  expect(await github([], state).trusted('acme/shop', dir, sams)).toBe(false);
  answers[PULLS] = [];
  expect(await github([], state).trusted('acme/shop', dir, sams)).toBe(false);
  expect(await github().trusted('acme/shop', dir, sams)).toBe(true);
});

it("a fork GitHub can't read now holds up only what its own pull request holds", async () => {
  const sams = commit("sam's");
  git('checkout', '-q', '--detach', main);
  const mine = commit('mine');
  answers[NEWEST] = [pushed(5, 'mine', mine, 'maya'), pushed(4, 'change', sams, 'maya')];
  inFork(sams, 3, 502);
  const one = github();
  expect(await one.trusted('acme/shop', dir, mine)).toBe(true);
  await expect(one.trusted('acme/shop', dir, sams)).rejects.toThrow('502');
  asked = [];
  expect(await one.trusted('acme/shop', dir, mine)).toBe(true);
  expect(asked).toEqual([]);
});

it("a fork's branch is read again only once its pull request changed", async () => {
  const sams = commit("sam's");
  const next = commit("sam's next");
  const nobodys = commit('pushed by nobody GitHub names');
  const first = pushed(1, 'change', sams, 'sam');
  answers[NEWEST] = [];
  inFork(sams, 3, [first]);
  const one = github(['sam']);
  const reads = async (): Promise<number> => {
    await one.trusted('acme/shop', dir, nobodys);
    return asked.filter((path) => path === FORK).length;
  };
  expect([await reads(), await reads()]).toEqual([1, 1]);
  inFork(next, 3, [pushed(6, 'change', next, 'sam'), first]);
  expect([await reads(), await reads()]).toEqual([2, 2]);
  Object.assign((answers[PULLS] as object[])[0]!, { updated_at: time(8) });
  expect([await reads(), await reads()]).toEqual([3, 3]);
  expect(await one.trusted('acme/shop', dir, next)).toBe(true);
});

it("a fork's record GitHub can't read now is no answer, nor is a rate limit it only words", async () => {
  const mine = commit('mine');
  answers[NEWEST] = [pushed(1, 'mine', mine, 'maya')];
  inFork(mine, 9, 502);
  await expect(github().trusted('acme/shop', dir, mine)).rejects.toThrow('502');
  answers[FORK] = LIMITED;
  await expect(github().trusted('acme/shop', dir, mine)).rejects.toThrow('403');
  answers[FORK] = 403;
  expect(await github().trusted('acme/shop', dir, mine)).toBe(true);
});

it("a landing asks whose the commits are that aren't on the main it lands on, and your sessions' own need no sign-in", async () => {
  const landed = commit("sam's, landed since");
  const mine = commit('from a session');
  sessions = [mine];
  token = undefined;
  expect(await github().trusted('acme/shop', dir, mine, { main: landed })).toBe(true);
  await expect(github().trusted('acme/shop', dir, mine, { main })).rejects.toThrow('no GitHub sign-in');
  expect(await github().trusted('acme/shop', dir, mine)).toBe(false);
});
