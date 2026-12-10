import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll } from 'vitest';
import { Forge } from '../../../packages/hub/src/forge.ts';
import { lifecycleNumbers } from '../../../packages/readings/src/index.ts';

export const AC = {
  bot: '#4619.3ab17dbd',
  ready: '#4619.5f9c77b9',
  firstPass: '#4619.5307c6e2',
  mergedLast: '#4619.1253a726',
  refused: '#4619.fa7166f8',
};

export const TEST_MS = 60_000;
export const BUDGET_MS = 50_000;
export const OWNER = 'acme';
export const REPO = 'widgets';
export const KEY = 'acmewidgets';
export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
export const at = (day: number, hour: number, minute = 0): number => Date.parse('2026-11-02T00:00:00Z') + (day - 1) * DAY + hour * HOUR + minute * MIN;
const iso = (ms: number): string => new Date(ms).toISOString();
const PER_PAGE = 30;

export type Account = { login: string; type: 'User' | 'Bot' };
export const AUTHOR: Account = { login: 'pr-author', type: 'User' };
export const PERSON: Account = { login: 'maya-reviewer', type: 'User' };
export const OTHER_PERSON: Account = { login: 'li-reviewer', type: 'User' };
export const BOT_BY_TYPE: Account = { login: 'review-helper', type: 'Bot' };
export const BOT_BY_NAME: Account = { login: 'lint-checker[bot]', type: 'User' };
export const BOT: Account = { login: 'code-review-app[bot]', type: 'Bot' };

export type ReviewSpec = { by: Account; at: number; state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' };
export type TimelineSpec = { event: 'ready_for_review' | 'convert_to_draft'; at: number };
export type PullSpec = {
  number: number;
  opened: number;
  merged: number;
  updated?: number;
  reviews?: ReviewSpec[];
  timeline?: TimelineSpec[];
  timelineRefused?: boolean;
};

const servers: Server[] = [];
afterAll(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

type Answer = { body: unknown; status?: number; next?: string };

const pullJson = (p: PullSpec) => ({
  number: p.number,
  state: 'closed',
  title: `Change ${p.number}`,
  user: { login: AUTHOR.login, type: AUTHOR.type },
  body: 'A change with no closing keyword',
  draft: false,
  merged: true,
  created_at: iso(p.opened),
  updated_at: iso(p.updated ?? p.merged),
  closed_at: iso(p.merged),
  merged_at: iso(p.merged),
  merge_commit_sha: p.number.toString(16).padStart(40, '0'),
  comments: 0,
  head: { sha: 'a'.repeat(40), ref: `topic-${p.number}` },
  base: { ref: 'main' },
});

const issueJson = (p: PullSpec) => ({
  number: p.number,
  state: 'closed',
  title: `Change ${p.number}`,
  user: { login: AUTHOR.login, type: AUTHOR.type },
  body: 'A change with no closing keyword',
  created_at: iso(p.opened),
  updated_at: iso(p.updated ?? p.merged),
  closed_at: iso(p.merged),
  pull_request: { merged_at: iso(p.merged) },
});

const reviewJson = (p: PullSpec, r: ReviewSpec, i: number) => ({
  id: p.number * 1000 + i,
  user: { login: r.by.login, type: r.by.type },
  state: r.state,
  body: '',
  submitted_at: iso(r.at),
  commit_id: 'a'.repeat(40),
});

const timelineJson = (p: PullSpec): unknown[] => [
  ...(p.timeline ?? []).map((e, i) => ({ id: p.number * 1000 + 500 + i, event: e.event, actor: { login: AUTHOR.login, type: AUTHOR.type }, created_at: iso(e.at) })),
  ...(p.reviews ?? []).map((r, i) => ({ id: p.number * 1000 + i, event: 'reviewed', user: { login: r.by.login, type: r.by.type }, state: r.state.toLowerCase(), submitted_at: iso(r.at) })),
].sort((a, b) => Date.parse(String('created_at' in a ? a.created_at : a.submitted_at)) - Date.parse(String('created_at' in b ? b.created_at : b.submitted_at)));

const sortPulls = (pulls: PullSpec[], sort: string, direction: string | null): PullSpec[] => {
  const keyOf: Record<string, (p: PullSpec) => number> = {
    created: (p) => p.opened,
    updated: (p) => p.updated ?? p.merged,
    popularity: () => 0,
    'long-running': (p) => (p.updated ?? p.merged) - p.opened,
  };
  const key = keyOf[sort] ?? keyOf.created!;
  const descending = direction ? direction === 'desc' : sort === 'created' || !(sort in keyOf);
  return [...pulls].sort((a, b) => (descending ? key(b) - key(a) : key(a) - key(b)) || b.number - a.number);
};

const paged = (items: unknown[], page: number, url: URL): Answer => {
  const start = (page - 1) * PER_PAGE;
  if (start + PER_PAGE >= items.length) return { body: items.slice(start) };
  const next = new URL(url.toString());
  next.searchParams.set('page', String(page + 1));
  return { body: items.slice(start, start + PER_PAGE), next: next.toString() };
};

export class StubForge {
  readonly asked: string[] = [];
  private readonly server: Server;
  private base = '';

  constructor(private readonly pulls: PullSpec[]) {
    this.server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', this.base);
      this.asked.push(url.pathname + url.search);
      const hit = req.method === 'GET' ? this.answer(url) : undefined;
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (hit?.next) headers.link = `<${hit.next}>; rel="next"`;
      res.writeHead(hit ? hit.status ?? 200 : 404, headers);
      res.end(JSON.stringify(hit ? hit.body : { message: 'Not Found' }));
    });
    servers.push(this.server);
  }

  private answer(url: URL): Answer | undefined {
    const root = `/repos/${OWNER}/${REPO}`;
    const page = Number(url.searchParams.get('page') ?? '1');
    const path = url.pathname;
    if (path === `${root}/pulls`) {
      const state = url.searchParams.get('state') ?? 'open';
      const listed = state === 'open' ? [] : sortPulls(this.pulls, url.searchParams.get('sort') ?? 'created', url.searchParams.get('direction'));
      return paged(listed.map(pullJson), page, url);
    }
    const pull = /^\/repos\/acme\/widgets\/(pulls|issues)\/(\d+)(\/[a-z_]+)?$/.exec(path);
    const spec = pull ? this.pulls.find((p) => p.number === Number(pull[2])) : undefined;
    if (!pull || !spec) return undefined;
    const [, kind, , tail] = pull;
    if (kind === 'pulls' && tail === undefined) return { body: pullJson(spec) };
    if (kind === 'pulls' && tail === '/reviews') return paged((spec.reviews ?? []).map((r, i) => reviewJson(spec, r, i)), page, url);
    if (kind === 'issues' && tail === undefined) return { body: issueJson(spec) };
    if (kind === 'issues' && tail === '/timeline') {
      if (spec.timelineRefused) return { status: 403, body: { message: 'Resource not accessible by integration', documentation_url: 'https://docs.github.com/rest' } };
      return paged(timelineJson(spec), page, url);
    }
    return undefined;
  }

  async start(): Promise<Forge> {
    await new Promise<void>((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(0, '127.0.0.1', () => resolve());
    });
    this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return new Forge(this.base, undefined, BUDGET_MS);
  }
}

export async function mergedFromStubForge(pulls: PullSpec[]) {
  const stub = new StubForge(pulls);
  const forge = await stub.start();
  return { merged: await forge.merged(OWNER, REPO), asked: stub.asked };
}

export async function lifecycleNumbersFromStubForge(pulls: PullSpec[]) {
  const { merged, asked } = await mergedFromStubForge(pulls);
  if (!merged) throw new Error(`Forge.merged returned undefined; the stub forge was asked ${JSON.stringify(asked)}`);
  return { numbers: lifecycleNumbers(`${OWNER}/${REPO}`, merged), merged, asked };
}

type Numbers = ReturnType<typeof lifecycleNumbers>;
export const readingNamed = (numbers: Numbers, name: 'issuetomerge' | 'firstpass' | 'firstreview') => numbers.find((n) => n.reading === `reading:${KEY}${name}`);
export const readingsBesideTheThree = (numbers: Numbers) => numbers.filter((n) => n.reading.startsWith(`reading:${KEY}`) && !['issuetomerge', 'firstpass', 'firstreview'].some((name) => n.reading === `reading:${KEY}${name}`));
