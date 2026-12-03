import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll } from 'vitest';
import { Forge, isPrCreate, isPrEdit } from '../../../packages/hub/src/forge.ts';

export { Forge, isPrCreate, isPrEdit };

export const AC = {
  unquoted: '#4405.40912e3d',
  quoted: '#4405.c2240d9d',
  releases: '#4405.13f1f38a',
  reviews: '#4405.cb4e4d50',
};

export const TEST_MS = 60_000;
export const BUDGET_MS = 50_000;
export const OWNER = 'acme';
export const REPO = 'widgets';
export const PR = { owner: OWNER, repo: REPO, number: 7 };
export const MERGE_SHA = 'b'.repeat(40);
const OTHER_SHA = 'c'.repeat(40);
const MERGED_AT = Date.parse('2026-10-20T00:00:00Z');
const iso = (ms: number): string => new Date(ms).toISOString();
const HOUR = 3_600_000;

export const VERBS = [
  { verb: 'create', name: 'isPrCreate', check: isPrCreate, lead: 'gh pr create --title x' },
  { verb: 'edit', name: 'isPrEdit', check: isPrEdit, lead: 'gh pr edit 42' },
] as const;

export const UNQUOTED = [
  { form: 'an unquoted $(cat <<EOF) with $(echo url) in its body', tail: '--body "$(cat <<EOF\n$(echo https://github.com/a/b/pull/999)\nEOF\n)"' },
  { form: 'an unquoted $(cat <<EOF) with `id` in its body', tail: '--body "$(cat <<EOF\n`id`\nEOF\n)"' },
  { form: 'a bare unquoted --body-file - <<EOF with $(cmd) in its body', tail: '--body-file - <<EOF\n$(touch /tmp/pwn)\nEOF' },
] as const;

const BODY = '$(echo https://github.com/a/b/pull/999)\n`id`\nCloses #83';
const TABBED = '\t$(echo https://github.com/a/b/pull/999)\n\t`id`\n\tCloses #83';
export const QUOTED = [
  { form: "$(cat <<'EOF')", tail: `--body "$(cat <<'EOF'\n${BODY}\nEOF\n)"` },
  { form: '$(cat <<"EOF")', tail: `--body "$(cat <<"EOF"\n${BODY}\nEOF\n)"` },
  { form: "$(cat <<-'EOF') with a tab-indented body and terminator", tail: `--body "$(cat <<-'EOF'\n${TABBED}\n\tEOF\n)"` },
  { form: "bare --body-file - <<'EOF'", tail: `--body-file - <<'EOF'\n${BODY}\nEOF` },
  { form: 'bare --body-file - <<"EOF"', tail: `--body-file - <<"EOF"\n${BODY}\nEOF` },
  { form: "bare --body-file - <<-'EOF' with a tab-indented body and terminator", tail: `--body-file - <<-'EOF'\n${TABBED}\n\tEOF` },
] as const;

type Answer = { body: unknown; next?: string; status?: number };
type Route = (path: string, page: number, base: string) => Answer | undefined;

const servers: Server[] = [];
afterAll(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

export class StubForge {
  readonly asked: string[] = [];
  private readonly server: Server;
  base = '';

  constructor(route: Route) {
    this.server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', this.base);
      this.asked.push(url.pathname + url.search);
      const page = Number(url.searchParams.get('page') ?? '1');
      const hit = req.method === 'GET' ? route(url.pathname, page, this.base) : undefined;
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (hit?.next) headers.link = `<${hit.next}>; rel="next"`;
      res.writeHead(hit ? hit.status ?? 200 : 404, headers);
      res.end(JSON.stringify(hit ? hit.body : { message: 'Not Found' }));
    });
    servers.push(this.server);
  }

  async start(): Promise<Forge> {
    await new Promise<void>((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(0, '127.0.0.1', () => resolve());
    });
    this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return new Forge(this.base, undefined, BUDGET_MS);
  }

  askedFor(fragment: string): string[] {
    return this.asked.filter((path) => path.includes(fragment));
  }
}

const unrelated = (n: number) => ({
  id: 1000 + n,
  tag_name: `v1.${n}.0`,
  name: `v1.${n}.0`,
  draft: false,
  prerelease: false,
  target_commitish: 'main',
  published_at: iso(MERGED_AT + (100 - n) * HOUR),
});

export const MERGE_RELEASE = { id: 2000, tag_name: 'v0.9.0', name: 'v0.9.0', draft: false, prerelease: false, target_commitish: MERGE_SHA, published_at: iso(MERGED_AT + HOUR) };

export function releasesForge(): StubForge {
  return new StubForge((path, page, base) => {
    const root = `/repos/${OWNER}/${REPO}`;
    if (path === `${root}/pulls/${PR.number}`) return { body: { number: PR.number, merged: true, state: 'closed', body: 'A change with no closing keyword', merge_commit_sha: MERGE_SHA, merged_at: iso(MERGED_AT), created_at: iso(MERGED_AT - 24 * HOUR), head: { sha: 'a'.repeat(40), ref: 'topic' } } };
    if (path === `${root}/releases`) {
      if (page === 1) return { body: Array.from({ length: 30 }, (_, i) => unrelated(i + 1)), next: `${base}${root}/releases?page=2` };
      if (page === 2) return { body: [MERGE_RELEASE] };
      return { body: [] };
    }
    const tag = /^\/repos\/acme\/widgets\/git\/ref\/tags\/(.+)$/.exec(path)?.[1];
    if (tag === MERGE_RELEASE.tag_name) return { body: { ref: `refs/tags/${tag}`, object: { type: 'commit', sha: MERGE_SHA } } };
    if (tag) return { body: { ref: `refs/tags/${tag}`, object: { type: 'commit', sha: OTHER_SHA } } };
    return undefined;
  });
}

const AUTHOR = 'pr-author';
const review = (n: number, state: string) => ({ id: 5000 + n, user: { login: `reviewer-${n}` }, state, body: '', submitted_at: iso(MERGED_AT - (40 - n) * HOUR) });
export const REVIEWS_PAGE_1 = Array.from({ length: 30 }, (_, i) => review(i + 1, 'COMMENTED'));
export const REVIEWS_PAGE_2 = [review(31, 'CHANGES_REQUESTED'), review(32, 'APPROVED')];

export function reviewsForge(): StubForge {
  return new StubForge((path, page, base) => {
    const root = `/repos/${OWNER}/${REPO}`;
    if (path === `${root}/pulls`) return { body: page === 1 ? [{ number: PR.number, state: 'closed', user: { login: AUTHOR }, body: 'A change with no closing keyword', created_at: iso(MERGED_AT - 48 * HOUR), merged_at: iso(MERGED_AT), merge_commit_sha: MERGE_SHA }] : [] };
    if (path === `${root}/pulls/${PR.number}/reviews`) {
      if (page === 1) return { body: REVIEWS_PAGE_1, next: `${base}${root}/pulls/${PR.number}/reviews?page=2` };
      if (page === 2) return { body: REVIEWS_PAGE_2 };
      return { body: [] };
    }
    return undefined;
  });
}

export const reviewsAsRead = (reviews: { submitted_at: string; state: string }[]) => reviews.map((r) => ({ at: Date.parse(r.submitted_at), state: r.state }));
