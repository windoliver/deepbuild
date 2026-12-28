// Test-side world for #29's head-trust criteria: real git repositories in temp folders, a stand-in for GitHub's REST
// API on 127.0.0.1 (a boundary DeepBuild doesn't own), and the hub's own readers built over it: the github extension's
// `openGitHub(...).trusted`, as the hub's core opens it, and the hub's `LandingJudge`, which refuses a run outside the
// sandbox on an untrusted head. Nothing here decides trust: every answer comes from product code.
//
// Safety: folders under the OS temp folder, removed after each test; the stand-in server listens on 127.0.0.1 only and
// is closed by the test that opened it; no network, no credentials, no model.

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach } from 'vitest';
import { openGitHub, type GitHub } from '../../../packages/github/src/index.ts';
import { LandingJudge } from '../../../packages/hub/src/landing-judge.ts';
import type { LandsOn } from '../../../packages/hub/src/session-types.ts';

export const OWN = 'owner/shop';
export const FORK = 'stranger/shop';
const ZERO = '0'.repeat(40);
const T0 = Date.UTC(2026, 9, 1, 12, 0, 0);

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c();
});

export function tempDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh29h-')));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// ---- Real git.
function git(cwd: string, args: string[], env: Record<string, string> = {}): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: cwd, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test', ...env },
  }).trim();
}
export interface Repo { dir: string; base: string; commit(file: string, who?: { author?: string; committer?: string }): string }
/** A repository on `main` with one base commit; `commit` adds one commit, its author and committer fields as given. */
export function makeRepo(): Repo {
  const dir = join(tempDir(), 'shop');
  mkdirSync(dir, { recursive: true });
  git(dir, ['init', '-q', '-b', 'main']);
  writeFileSync(join(dir, 'README.md'), 'shop\n');
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'base']);
  let n = 0;
  return {
    dir, base: git(dir, ['rev-parse', 'HEAD']),
    commit(file, who = {}) {
      const path = join(dir, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, `change ${++n}\n`);
      git(dir, ['add', '-A']);
      const a = who.author ?? 'T';
      const c = who.committer ?? a;
      git(dir, ['commit', '-q', '-m', `change ${n}`], { GIT_AUTHOR_NAME: a, GIT_AUTHOR_EMAIL: `${a}@example.test`, GIT_COMMITTER_NAME: c, GIT_COMMITTER_EMAIL: `${c}@example.test` });
      return git(dir, ['rev-parse', 'HEAD']);
    },
  };
}

// ---- GitHub's record, as its REST API serves it.
export interface Pushed { repo: string; ref: string; actor: string | null; before?: string; after: string; commits: { sha: string; author: string; committer?: string }[] }
export interface Pull { number: number; from: string; branch: string; head: string }
export interface Forge { pushes: Pushed[]; pulls: Pull[]; login: string }

async function serve(forge: Forge): Promise<string> {
  const json = (body: unknown) => JSON.stringify(body);
  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const p = url.pathname;
    const send = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(json(body)); };
    if (p === '/user') return send(200, { login: forge.login });
    let m = /^\/repos\/([^/]+\/[^/]+)$/.exec(p);
    if (m) return send(200, { full_name: m[1], default_branch: 'main' });
    m = /^\/repos\/([^/]+\/[^/]+)\/activity$/.exec(p);
    if (m) {
      const ref = url.searchParams.get('ref');
      const items = forge.pushes.map((push, i) => ({ push, id: i + 1 })).filter(({ push }) => push.repo === m![1] && (!ref || push.ref === ref)).reverse();
      return send(200, items.map(({ push, id }) => ({ id, ref: push.ref, before: push.before ?? ZERO, after: push.after, timestamp: new Date(T0 + id * 1000).toISOString(), activity_type: 'push', actor: push.actor === null ? null : { login: push.actor } })));
    }
    m = /^\/repos\/([^/]+\/[^/]+)\/compare\/(.+)\.\.\.([0-9a-f]{40})$/.exec(p);
    if (m) {
      const push = forge.pushes.find((x) => x.after === m![3]);
      if (!push) return send(404, { message: 'Not Found' });
      return send(200, {
        total_commits: push.commits.length,
        commits: push.commits.map((c) => ({ sha: c.sha, author: { login: c.author }, committer: { login: c.committer ?? c.author }, commit: { author: { name: c.author }, committer: { name: c.committer ?? c.author }, tree: { sha: null } } })),
      });
    }
    m = /^\/repos\/([^/]+\/[^/]+)\/pulls$/.exec(p);
    if (m) {
      return send(200, forge.pulls.map((pull) => ({
        number: pull.number, created_at: new Date(T0).toISOString(), updated_at: new Date(T0).toISOString(),
        head: { ref: pull.branch, sha: pull.head, repo: { full_name: pull.from } }, base: { ref: 'main', repo: { full_name: OWN } },
      })));
    }
    return send(404, { message: 'Not Found' });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  cleanups.push(() => new Promise<void>((done) => server.close(() => done())));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** What the hub's record answers: the commits DeepBuild sessions recorded, and nothing else. */
function recordOf(recorded: string[]) {
  return async (query: string, params: (string | number | null)[] = []): Promise<unknown[]> => {
    if (/FROM commits WHERE worktree IS NOT NULL/.test(query)) return params.filter((s) => recorded.includes(String(s))).map((sha) => ({ sha }));
    if (/MAX\(log_pos\)/.test(query)) return [{ at: 0 }];
    return [];
  };
}

export interface World { github: GitHub; judge: LandingJudge; landsOn(head: string, o?: { from?: { repo: string; branch: string } }): LandsOn & { repo: string } ; repo: Repo }
/**
 * The github extension the hub's core opens (core.ts `openGitHub`), reading `forge`, with `yours` as `github.yours`
 * in your settings; and the hub's LandingJudge over it, as StopJudging builds it, with the project trusted.
 */
export async function world(repo: Repo, forge: Partial<Forge> & { recorded?: string[]; yours?: string[] } = {}): Promise<World> {
  const dir = tempDir();
  const f: Forge = { pushes: forge.pushes ?? [], pulls: forge.pulls ?? [], login: forge.login ?? 'you' };
  const api = await serve(f);
  const raw = recordOf(forge.recorded ?? []);
  const github = openGitHub({
    api, reads: async () => 'read-token', posts: async () => undefined,
    settings: () => ({ delivery: {}, yours: forge.yours ?? [] }),
    raw, sessions: () => [], unguarded: async () => {}, pushed: async () => {}, hear: () => {},
    state: join(dir, 'github.json'), snapshots: join(dir, 'objects'),
  });
  const services = { github, record: { raw }, now: () => Date.now() };
  const judge = new LandingJudge({ options: () => ({ services }) as never, lane: () => undefined, written: () => undefined, forget: () => {}, projectTrusted: async () => true });
  return { github, judge, repo, landsOn: (head, o = {}) => ({ checkout: repo.dir, main: repo.base, head, repo: OWN, ...(o.from ? { from: o.from } : {}) }) };
}

/** Whether the hub would run checks on `l` outside the sandbox: LandingJudge.refuseUntrusted, which StopJudging calls first. */
export async function refusal(w: World, l: LandsOn): Promise<string | null> {
  try { await w.judge.refuseUntrusted(l); return null; } catch (error) { return error instanceof Error ? error.message : String(error); }
}
