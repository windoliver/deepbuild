import http from 'node:http';
import type { AddressInfo } from 'node:net';

export interface Milestone { number: number; title: string; due: string | null }
export interface Task {
  number: number;
  title: string;
  state: 'open' | 'closed';
  milestone: number | null;
  links: number[];
  depends: number[];
  epic: number | null;
  linksStatus?: number;
}
export interface Pull { number: number; state: 'open' | 'closed'; body: string; branch: string; head: string; login: string }
export interface Spec { owner: string; repo: string; milestones: Milestone[]; issues: Task[]; pulls: Pull[] }
export interface Request { at: number; method: string; path: string; query: string }

const STAMP = '2026-12-01T09:00:00Z';
const PERSON = 'maya';

export function bodyOf(t: Task): string {
  const parts = [`${t.title}.`];
  if (t.epic !== null) parts.push(`**Epic:** #${t.epic}`);
  parts.push(`### Depends on\n${t.depends.length ? t.depends.map((n) => `- #${n} Earlier work`).join('\n') : '- None'}`);
  return `${parts.join('\n\n')}\n`;
}

export class Forge {
  readonly requests: Request[] = [];
  readonly spec: Spec;
  readonly url: string;
  private readonly server: http.Server;
  private constructor(spec: Spec, server: http.Server, url: string) {
    this.spec = spec;
    this.server = server;
    this.url = url;
  }

  static async start(spec: Spec): Promise<Forge> {
    let forge: Forge | undefined;
    const server = http.createServer((req, res) => forge!.handle(req, res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    forge = new Forge(spec, server, `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    return forge;
  }

  async close(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  web(kind: 'issues' | 'pull' | 'milestone', n: number): string { return `https://github.com/${this.spec.owner}/${this.spec.repo}/${kind}/${n}`; }

  task(n: number): Task | undefined { return this.spec.issues.find((i) => i.number === n); }

  private milestoneJson(n: number | null): Record<string, unknown> | null {
    const m = this.spec.milestones.find((x) => x.number === n);
    if (!m) return null;
    const of = this.spec.issues.filter((i) => i.milestone === m.number);
    return {
      id: 7000 + m.number, number: m.number, title: m.title, state: 'open', due_on: m.due, description: '',
      html_url: this.web('milestone', m.number), open_issues: of.filter((i) => i.state === 'open').length, closed_issues: of.filter((i) => i.state === 'closed').length,
      created_at: STAMP, updated_at: STAMP,
    };
  }

  private issueJson(t: Task): Record<string, unknown> {
    return {
      id: 1000 + t.number, node_id: `I_${t.number}`, number: t.number, title: t.title, state: t.state, body: bodyOf(t),
      html_url: this.web('issues', t.number), user: { login: PERSON, type: 'User' }, author_association: 'OWNER',
      labels: [], assignee: null, assignees: [], milestone: this.milestoneJson(t.milestone), comments: 0, locked: false,
      created_at: STAMP, updated_at: STAMP, closed_at: t.state === 'closed' ? STAMP : null,
    };
  }

  private pullJson(p: Pull): Record<string, unknown> {
    return {
      id: 5000 + p.number, number: p.number, state: p.state, title: p.body.split('\n')[0], body: p.body, draft: false,
      html_url: this.web('pull', p.number), user: { login: p.login, type: 'User' }, author_association: 'OWNER',
      head: { ref: p.branch, sha: p.head, label: `${this.spec.owner}:${p.branch}` }, base: { ref: 'main' },
      merged: false, merged_at: null, merge_commit_sha: null, created_at: STAMP, updated_at: STAMP, closed_at: p.state === 'closed' ? STAMP : null,
    };
  }

  private blocker(n: number): Record<string, unknown> {
    const t = this.task(n);
    return t ? this.issueJson(t) : { number: n, state: 'open', title: '', html_url: this.web('issues', n) };
  }

  private handle(req: http.IncomingMessage, res: http.ServerResponse): void {
    const url = new URL(req.url ?? '/', 'http://forge');
    this.requests.push({ at: Date.now(), method: req.method ?? 'GET', path: url.pathname, query: url.search });
    const send = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    const missing = () => send(404, { message: 'Not Found', documentation_url: 'https://docs.github.com/rest' });
    if (url.pathname === '/user') return send(200, { login: PERSON, type: 'User' });
    const root = `/repos/${this.spec.owner}/${this.spec.repo}`;
    if (url.pathname === root) return send(200, { full_name: `${this.spec.owner}/${this.spec.repo}`, name: this.spec.repo, owner: { login: this.spec.owner }, default_branch: 'main', private: false, html_url: `https://github.com/${this.spec.owner}/${this.spec.repo}` });
    if (!url.pathname.startsWith(`${root}/`)) return missing();
    const rest = url.pathname.slice(root.length);
    const q = url.searchParams;
    const page = Number(q.get('page') ?? '1');
    const paged = <T>(items: T[]) => send(200, page > 1 ? [] : items);
    const state = (s: string, want: string | null) => (want ?? 'open') === 'all' || s === (want ?? 'open');
    let m: RegExpExecArray | null;
    if (rest === '/issues') {
      const milestone = q.get('milestone');
      const inMilestone = (t: Task) => milestone === null || (milestone === 'none' ? t.milestone === null : milestone === '*' ? t.milestone !== null : t.milestone === Number(milestone));
      return paged(this.spec.issues.filter((t) => state(t.state, q.get('state')) && inMilestone(t)).sort((a, b) => b.number - a.number).map((t) => this.issueJson(t)));
    }
    if ((m = /^\/issues\/(\d+)$/.exec(rest))) { const t = this.task(Number(m[1])); return t ? send(200, this.issueJson(t)) : missing(); }
    if ((m = /^\/issues\/(\d+)\/dependencies\/blocked_by$/.exec(rest))) {
      const t = this.task(Number(m[1]));
      if (!t) return missing();
      if (t.linksStatus && t.linksStatus !== 200) return send(t.linksStatus, { message: 'Not Found', documentation_url: 'https://docs.github.com/rest' });
      return paged(t.links.map((n) => this.blocker(n)));
    }
    if ((m = /^\/issues\/(\d+)\/dependencies\/blocking$/.exec(rest))) {
      const n = Number(m[1]);
      return paged(this.spec.issues.filter((t) => t.links.includes(n)).map((t) => this.issueJson(t)));
    }
    if (/^\/issues\/\d+\/(?:sub_issues|comments|timeline|events|labels)$/.test(rest)) return paged([]);
    if (rest === '/milestones') return paged(this.spec.milestones.map((x) => this.milestoneJson(x.number)));
    if ((m = /^\/milestones\/(\d+)$/.exec(rest))) { const x = this.milestoneJson(Number(m[1])); return x ? send(200, x) : missing(); }
    if (rest === '/pulls') {
      const head = q.get('head');
      return paged(this.spec.pulls.filter((p) => state(p.state, q.get('state')) && (head === null || `${this.spec.owner}:${p.branch}` === head)).map((p) => this.pullJson(p)));
    }
    if ((m = /^\/pulls\/(\d+)$/.exec(rest))) { const p = this.spec.pulls.find((x) => x.number === Number(m![1])); return p ? send(200, this.pullJson(p)) : missing(); }
    if (/^\/pulls\/\d+\/(?:reviews|files|commits)$/.test(rest)) return paged([]);
    if (/^\/commits\/[0-9a-f]{40}\/check-runs$/.test(rest)) return send(200, { total_count: 0, check_runs: [] });
    if (/^\/commits\/[0-9a-f]{40}\/status$/.test(rest)) return send(200, { state: 'success', statuses: [] });
    if (rest === '/releases') return paged([]);
    if (rest === '/labels') return paged([]);
    return missing();
  }
}
