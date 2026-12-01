import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openGitHub } from '../../../packages/github/src/index.ts';
import { FixtureForge } from '../46/forge.ts';

const REPO = 'acme/shop';
const FORK = 'stranger/shop';
const WAIT = { timeout: 15_000, interval: 100 };

type Rule = (method: string, path: string) => 'hang' | number | undefined;
interface Front { url: string; close(): Promise<void> }

async function front(to: string, rule: Rule): Promise<Front> {
  const server = http.createServer((req, res) => {
    const target = new URL(req.url ?? '/', to);
    const said = rule(req.method ?? 'GET', target.pathname);
    if (said === 'hang') return;
    if (said !== undefined) {
      res.writeHead(said, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ message: 'Not Found' }));
      return;
    }
    const out = http.request(target, { method: req.method, headers: { ...req.headers, host: target.host } }, (back) => {
      res.writeHead(back.statusCode ?? 502, back.headers);
      back.pipe(res);
    });
    req.pipe(out);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => { server.closeAllConnections(); return new Promise((done) => server.close(() => done())); },
  };
}

const git = (cwd: string, ...args: string[]): string => execFileSync('git', ['-c', 'user.name=you', '-c', 'user.email=you@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args], {
  cwd, encoding: 'utf8', env: { ...process.env, FORGE_ACTOR: 'you' },
}).trim();

interface Raw { verdict?: { commit: string } }
const rawOf = (work: string, o: Raw) => async (query: string, params: (string | number | null)[] = []): Promise<unknown[]> => {
  if (query.includes('MAX(log_pos)')) return [{ at: 0 }];
  if (query.includes(`kind = 'verdict.made'`)) return o.verdict && params[0] === 0 ? [{ log_pos: 1, data: JSON.stringify({ commit: o.verdict.commit, outcome: 'PASS', claim: 'claim:c1' }) }] : [];
  if (query.includes('FROM claims')) return [{ cwd: work }];
  return [];
};

describe('github delivery (#2128)', () => {
  let dir = '';
  let forge: FixtureForge | undefined;
  let proxy: Front | undefined;
  const pushes: { ref: string; commit: string }[] = [];

  afterEach(async () => {
    await proxy?.close();
    await forge?.close();
    proxy = undefined;
    forge = undefined;
    pushes.length = 0;
    rmSync(dir, { recursive: true, force: true });
  });

  const world = async (rule: Rule): Promise<{ api: string; work: string; state: string }> => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh2128-')));
    forge = await FixtureForge.start(dir);
    proxy = await front(forge.url, rule);
    const bare = forge.repo(REPO);
    const work = join(dir, 'work');
    git(dir, 'clone', '-q', bare, work);
    git(work, 'checkout', '-q', '-B', 'main');
    writeFileSync(join(work, 'a.md'), 'a\n');
    git(work, 'add', '-A');
    git(work, 'commit', '-q', '-m', 'first');
    git(work, 'push', '-q', 'origin', 'main');
    const state = join(dir, 'github.json');
    writeFileSync(state, JSON.stringify({ after: 0, held: {}, seen: {} }));
    return { api: proxy.url, work, state };
  };
  const open = (api: string, work: string, state: string, raw: Raw) => openGitHub({
    api, state, snapshots: join(dir, 'none'), raw: rawOf(work, raw), reads: async () => 'fixture', posts: async () => 'fixture',
    settings: () => ({ delivery: { [REPO]: 'on' }, yours: [] }), sessions: () => [{ id: 's1', agent: 'claude-code', cwd: work }],
    unguarded: async () => undefined, pushed: async (_repo, change) => { pushes.push({ ref: change.ref, commit: change.commit }); }, hear: () => undefined,
  });
  const statuses = () => (forge?.statuses ?? []).map((s) => ({ sha: s.sha, state: s.state, untrusted: s.description.includes('untrusted head') }));

  it('#2128.8da67280 a read that fails while checking head trust never drops the verdict\'s status as refused', async () => {
    const { api, work, state } = await world((method, path) => (method === 'GET' && path === `/repos/${FORK}/activity` ? 404 : undefined));
    forge!.repo(FORK, { parent: REPO });
    git(work, 'push', '-q', join(dir, 'github.com', `${FORK}.git`), 'main:refs/heads/feature');
    forge!.pull({ repo: REPO, head: 'feature', head_repo: FORK });
    git(work, 'checkout', '-q', '-b', 'topic');
    writeFileSync(join(work, 'a.md'), 'b\n');
    git(work, 'add', '-A');
    git(work, 'commit', '-q', '-m', 'second');
    git(work, 'push', '-q', 'origin', 'topic');
    const head = git(work, 'rev-parse', 'HEAD');

    open(api, work, state, { verdict: { commit: head } });

    await expect.poll(statuses, WAIT).toEqual([{ sha: head, state: 'pending', untrusted: true }]);
  }, 60_000);

  it('#2128.998d7f69 one compare call that keeps failing does not stop a repo\'s later ref changes from being read', async () => {
    let stuck = '';
    const { api, work, state } = await world((method, path) => (method === 'GET' && stuck !== '' && path.startsWith(`/repos/${REPO}/compare/`) && path.endsWith(`...${stuck}`) ? 'hang' : undefined));
    stuck = git(work, 'rev-parse', 'HEAD');
    git(work, 'checkout', '-q', '-b', 'topic');
    writeFileSync(join(work, 'b.md'), 'b\n');
    git(work, 'add', '-A');
    git(work, 'commit', '-q', '-m', 'second');
    git(work, 'push', '-q', 'origin', 'topic');
    const second = git(work, 'rev-parse', 'HEAD');

    await open(api, work, state, {}).pass();

    const seen = (JSON.parse(readFileSync(state, 'utf8')) as { seen: Record<string, number> }).seen[REPO];
    expect({ pushed: pushes.some((p) => p.ref === 'refs/heads/topic' && p.commit === second), seenPastBoth: (seen ?? 0) >= 2 }).toEqual({ pushed: true, seenPastBoth: true });
  }, 60_000);

  it('#2128.f5acd02f a verdict made after a hub restart finds the commit pushed before it', async () => {
    const { api, work, state } = await world(() => undefined);
    git(work, 'checkout', '-q', '-b', 'topic');
    writeFileSync(join(work, 'a.md'), 'c\n');
    git(work, 'add', '-A');
    git(work, 'commit', '-q', '-m', 'pushed');
    git(work, 'push', '-q', 'origin', 'topic');
    const pushed = git(work, 'rev-parse', 'HEAD');

    await open(api, work, state, {}).pass();
    expect((JSON.parse(readFileSync(state, 'utf8')) as { seen: Record<string, number> }).seen[REPO], 'the hub read the ref change before its restart').toBeGreaterThanOrEqual(2);

    git(work, 'commit', '-q', '--amend', '-m', 'same files, new message');
    const unpushed = git(work, 'rev-parse', 'HEAD');
    expect(git(work, 'rev-parse', `${unpushed}^{tree}`)).toBe(git(work, 'rev-parse', `${pushed}^{tree}`));

    const after = open(api, work, state, { verdict: { commit: unpushed } });
    await expect.poll(() => (JSON.parse(readFileSync(state, 'utf8')) as { after: number }).after, WAIT).toBe(1);
    await after.pass();

    await expect.poll(() => statuses().map((s) => s.sha), WAIT).toEqual([pushed]);
  }, 60_000);
});
