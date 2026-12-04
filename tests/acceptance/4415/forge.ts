import type http from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git, type LandForge } from '../1331/forge.ts';

type Send = (status: number, value: unknown) => void;
interface Reachable {
  handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void>;
  merge(req: http.IncomingMessage, url: URL, body: Buffer, pr: number, send: Send): Promise<void>;
}
export interface MergeHooks { before?: () => Promise<void>; after?: () => Promise<void> }

const GITHUB = { GIT_AUTHOR_NAME: 'GitHub', GIT_AUTHOR_EMAIL: 'noreply@example.invalid', GIT_COMMITTER_NAME: 'GitHub', GIT_COMMITTER_EMAIL: 'noreply@example.invalid' };

async function step(bare: string, args: string[], env: Record<string, string> = {}): Promise<string> {
  const r = await git(bare, args, env);
  if (r.code !== 0) throw Error(`the test forge's \`git ${args[0]}\` failed (exit ${r.code}): ${r.out}`);
  return r.out;
}

async function rewriteMain(bare: string, edit: (env: Record<string, string>, work: string) => Promise<void>, message: string, parents: (head: string) => Promise<string[]>): Promise<string> {
  const head = await step(bare, ['rev-parse', 'refs/heads/main']);
  const work = await mkdtemp(join(tmpdir(), 'ac4415-index-'));
  const env = { GIT_INDEX_FILE: join(work, 'index'), GIT_WORK_TREE: work, ...GITHUB };
  try {
    await step(bare, ['read-tree', head], env);
    await edit(env, work);
    const tree = await step(bare, ['write-tree'], env);
    const commit = await step(bare, ['commit-tree', tree, ...(await parents(head)).flatMap((p) => ['-p', p]), '-m', message], env);
    await step(bare, ['update-ref', 'refs/heads/main', commit, head]);
    return commit;
  } finally { await rm(work, { recursive: true, force: true }); }
}

export function pushToMain(forge: LandForge, path: string, bytes: string): Promise<string> {
  return rewriteMain(forge.bareRepo, async (env, work) => {
    await writeFile(join(work, 'blob'), bytes);
    const blob = await step(forge.bareRepo, ['hash-object', '-w', join(work, 'blob')]);
    await step(forge.bareRepo, ['update-index', '--add', '--cacheinfo', `100644,${blob},${path}`], env);
  }, `Someone else pushes ${path}`, async (head) => [head]);
}

export function dropFromMain(forge: LandForge, path: string): Promise<string> {
  return rewriteMain(forge.bareRepo, async (env) => { await step(forge.bareRepo, ['update-index', '--force-remove', '--', path], env); }, 'Merge pull request',
    async (head) => (await step(forge.bareRepo, ['rev-list', '--parents', '-n', '1', head])).split(' ').slice(1));
}

async function bodyOf(req: http.IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

async function updateMain(forge: LandForge, req: http.IncomingMessage, body: Buffer): Promise<{ status: number; value: unknown }> {
  const bare = forge.bareRepo;
  let ask: { sha?: unknown; force?: unknown } = {};
  try { ask = JSON.parse(body.toString('utf8') || '{}') as typeof ask; } catch { return { status: 400, value: { message: 'Problems parsing JSON' } }; }
  const sha = String(ask.sha ?? '');
  if ((await git(bare, ['cat-file', '-e', `${sha}^{commit}`])).code !== 0) return { status: 422, value: { message: 'Object does not exist' } };
  const current = await step(bare, ['rev-parse', 'refs/heads/main']);
  if (ask.force !== true && (await git(bare, ['merge-base', '--is-ancestor', current, sha])).code !== 0) return { status: 422, value: { message: 'Update is not a fast forward' } };
  if ((await git(bare, ['update-ref', 'refs/heads/main', sha, current])).code !== 0) return { status: 422, value: { message: 'Reference cannot be updated' } };
  const began = Date.now();
  const open = await fetch(`${forge.url}/repos/${forge.repoName}/pulls?state=open&per_page=100`, { headers: { authorization: String(req.headers.authorization ?? '') } });
  for (const p of (await open.json()) as { number: number; head: { sha: string }; body: string }[]) {
    if ((await git(bare, ['merge-base', '--is-ancestor', p.head.sha, sha])).code !== 0) continue;
    const meta = forge.pulls.get(p.number);
    if (!meta) continue;
    meta.merged = true; meta.mergedSha = sha; meta.updated = Date.now();
    for (const n of meta.body.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)/gi)) {
      const issue = forge.issues.get(Number(n[1]));
      if (issue && issue.state === 'open') { issue.state = 'closed'; issue.closedAt = Date.now(); issue.closedBy = 'merge'; }
    }
    forge.merges.push({ pr: p.number, began, ended: Date.now(), sha });
  }
  return { status: 200, value: { ref: 'refs/heads/main', object: { sha, type: 'commit' } } };
}

export function onFirstMerge(forge: LandForge, hooks: MergeHooks): void {
  const f = forge as unknown as Reachable;
  const handle = f.handle.bind(forge);
  const merge = f.merge.bind(forge);
  let fired = false;
  const take = (): MergeHooks => { if (fired) return {}; fired = true; return hooks; };
  let pending: MergeHooks = {};
  f.handle = async (req, res) => {
    const url = new URL(req.url ?? '/', forge.url);
    if (req.method === 'PATCH' && url.pathname === `/repos/${forge.repoName}/git/refs/heads/main`) {
      const body = await bodyOf(req);
      forge.calls.push({ method: 'PATCH', path: url.pathname, at: Date.now(), body: body.toString('utf8') });
      const h = take();
      await h.before?.();
      const r = await updateMain(forge, req, body);
      if (r.status === 200) await h.after?.();
      res.writeHead(r.status, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(r.value));
      return;
    }
    if (req.method === 'PUT' && new RegExp(`^/repos/${forge.repoName}/pulls/\\d+/merge$`).test(url.pathname)) {
      pending = take();
      await pending.before?.();
    }
    return handle(req, res);
  };
  f.merge = (req, url, body, pr, send) => {
    const h = pending;
    pending = {};
    return merge(req, url, body, pr, (status, value) => {
      if (status === 200 && h.after) void h.after().then(() => send(status, value), () => send(status, value));
      else send(status, value);
    });
  };
}
