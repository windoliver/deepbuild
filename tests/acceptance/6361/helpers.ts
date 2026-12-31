import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, relative } from 'node:path';
import { afterAll } from 'vitest';
import { load, MIN, must, SHOP, waitUntil, withinBudget, type AgentPlan, type Ev, type World } from '../1332/helpers.ts';
import { attemptStarted, SECOND, SteppedRun, timesIn } from '../6357/helpers.ts';

export { attemptStarted, load, MIN, must, SECOND, timesIn, waitUntil, withinBudget };
export type { Ev };

export const CRITERION = {
  1: "#6361.dea818fb On a fixture forge whose main is one commit ahead of the checkout's `origin/main`, a run starts #7, and its `start.started` names the forge's commit as the base. A planted run that doesn't fetch fails, naming both commits",
  2: "#6361.78baf751 The checkout's HEAD, index, files, local branches and stash read the same before and after, by digest. A planted run that pulls fails, naming what moved",
  3: "#6361.7eb170ff Three issues that start in one pass cost one fetch, and a pass that starts nothing fetches nothing, by the forge's own log",
  4: "#6361.741578e5 The forge refuses the fetch: no worktree is made, no attempt is counted, and #7's row names the reason and the next try. Once the forge answers, #7 starts as attempt 1 on the new head",
  5: '#6361.9a97e00d Budgets, on the reference Mac in the local preflight, compared with the merge base: with nothing new to fetch, a start on the fixture repo takes under 2 s longer',
} as const;

export const ISSUE = 100;
export const ONE = 'work through #100 with Claude Code, one at a time';
export const gated = (...issues: number[]): Record<number, AgentPlan> => Object.fromEntries(issues.map((n) => [n, { launches: ['gated' as const] }]));

export interface GitCall { method: string; path: string; at: number; ended: number; status: number }

const doors: Door[] = [];
afterAll(async () => { for (const door of doors.splice(0)) await door.close(); }, 60_000);

export class Door {
  readonly calls: GitCall[] = [];
  refuse = false;
  private constructor(private readonly server: http.Server, readonly url: string, private readonly target: string) {}

  static async open(target: string): Promise<Door> {
    let door: Door | undefined;
    const server = http.createServer((req, res) => void door!.handle(req, res).catch((error: unknown) => {
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' });
      res.end(`${String(error)}\n`);
    }));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    door = new Door(server, `http://127.0.0.1:${(server.address() as AddressInfo).port}`, target);
    doors.push(door);
    return door;
  }
  async close(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const call: GitCall = { method: req.method ?? 'GET', path: req.url ?? '/', at: Date.now(), ended: 0, status: 0 };
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks);
    this.calls.push(call);
    if (this.refuse && call.path.includes('git-upload-pack')) {
      res.writeHead(503, { 'content-type': 'text/plain' });
      res.end('Service Unavailable\n');
      Object.assign(call, { status: 503, ended: Date.now() });
      return;
    }
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string' && !['host', 'connection', 'content-length', 'expect', 'transfer-encoding', 'keep-alive'].includes(k)) headers[k] = v;
    const r = await fetch(`${this.target}${call.path}`, { method: call.method, headers, ...(body.length ? { body: new Uint8Array(body) } : {}) });
    const out: Record<string, string> = {};
    r.headers.forEach((v, k) => { if (!['content-length', 'transfer-encoding', 'connection', 'content-encoding', 'keep-alive'].includes(k)) out[k] = v; });
    const bytes = Buffer.from(await r.arrayBuffer());
    res.writeHead(r.status, out);
    res.end(bytes);
    Object.assign(call, { status: r.status, ended: Date.now() });
  }

  uploadPack(): GitCall[] { return this.calls.filter((c) => c.path.includes('git-upload-pack')); }
  fetches(): GitCall[] { return this.uploadPack().filter((c) => c.method === 'GET' && c.path.includes('/info/refs') && c.status === 200); }
  refusals(): GitCall[] { return this.uploadPack().filter((c) => c.status === 503); }
  shown(calls: GitCall[] = this.uploadPack()): string { return calls.map((c) => `${new Date(c.at).toISOString()} ${c.method} ${c.path.replace(/^\/github\.com\//, '')} ${c.status}`).join('; ') || 'none'; }
}

export interface FetchRun { run: SteppedRun; w: World; door: Door; stale: string }

export async function openRun(o: { issues: number; scope: string; plan: Record<number, AgentPlan> }): Promise<FetchRun> {
  const run = await SteppedRun.open({ issues: o.issues, scope: o.scope, plan: o.plan });
  const w = run.w;
  const door = await Door.open(w.forge.gate.url);
  await w.git(w.checkout, 'remote', 'set-url', 'origin', `${door.url}/github.com/${SHOP}.git`);
  const stale = (await w.git(w.checkout, 'rev-parse', 'refs/remotes/origin/main')).trim();
  const forgeMain = (await w.git(w.work, 'rev-parse', 'HEAD')).trim();
  if (forgeMain !== stale) throw Error(`BLOCKED: the checkout's origin/main ${stale} is not the forge's main ${forgeMain} before main moves on`);
  return { run, w, door, stale };
}

export async function pushAhead(w: World, name: string): Promise<string> {
  w.write(w.work, { [`src/${name}.txt`]: `${name}\n` });
  await w.git(w.work, 'add', '-A');
  await w.git(w.work, 'commit', '-q', '-m', `Main moves on: ${name}`);
  await w.git(w.work, 'push', '-q', 'origin', 'HEAD:main');
  return (await w.git(w.work, 'rev-parse', 'HEAD')).trim();
}

export async function startOf(run: SteppedRun, issue: number, ms: number): Promise<Ev | undefined> {
  return waitUntil(() => run.startOf(issue), ms);
}

export async function busyCheckout(w: World): Promise<void> {
  const git = (...args: string[]) => w.git(w.checkout, ...args);
  await git('branch', 'mine');
  w.write(w.checkout, { 'README.md': '# shop, put aside\n' });
  await git('stash', 'push', '-q', '-m', 'put aside');
  w.write(w.checkout, { 'staged.txt': 'staged\n' });
  await git('add', 'staged.txt');
  w.write(w.checkout, { 'README.md': '# shop, being edited\n', 'scratch.txt': 'not added\n' });
}

export const PARTS = ['HEAD', 'index', 'files', 'local branches', 'stash'] as const;
export type Digests = Record<(typeof PARTS)[number], string>;

const sha = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 16);

function filesOf(top: string, dir = top): string[] {
  return readdirSync(dir).sort().flatMap((name) => {
    if (dir === top && name === '.git') return [];
    const path = join(dir, name);
    const stat = lstatSync(path);
    if (stat.isDirectory()) return filesOf(top, path);
    return [`${relative(top, path)} ${stat.isSymbolicLink() ? 'link' : createHash('sha256').update(readFileSync(path)).digest('hex')}`];
  });
}

export async function digests(w: World): Promise<Digests> {
  const git = (...args: string[]) => w.git(w.checkout, ...args).then((out) => out.trim());
  const branches = (await git('for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads')).split('\n').filter((line) => line && !line.startsWith('refs/heads/deep/'));
  return {
    HEAD: `${await git('symbolic-ref', '-q', 'HEAD').catch(() => 'detached')} ${await git('rev-parse', 'HEAD')}`,
    index: sha(await git('ls-files', '--stage')),
    files: sha(filesOf(w.checkout).join('\n')),
    'local branches': sha(branches.join('\n')),
    stash: sha(await git('log', '-g', '--format=%H %gs', 'refs/stash').catch(() => 'none')),
  };
}
