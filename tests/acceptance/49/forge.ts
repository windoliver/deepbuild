import http from 'node:http';
import type { AddressInfo } from 'node:net';

type Obj = Record<string, unknown>;
export interface Call { method: string; path: string; query: Record<string, string>; body: string; status: number; token: string | null }
export interface Comment { id: number; repo: string; issue: number; body: string; login: string }
interface Repo { full_name: string; private: boolean }

export const BODY_MAX = 65_536;
export const GATE_LOGIN = 'deepbuild-gate[bot]';

export class CommentForge {
  readonly calls: Call[] = [];
  readonly comments: Comment[] = [];
  private readonly repos = new Map<string, Repo>();
  private ids = 1000;
  private constructor(private readonly server: http.Server, readonly url: string) {}

  static async start(): Promise<CommentForge> {
    let forge: CommentForge | undefined;
    const server = http.createServer((req, res) => void forge!.handle(req, res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    forge = new CommentForge(server, `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    return forge;
  }
  close(): Promise<void> {
    this.server.closeAllConnections();
    return new Promise((resolve) => this.server.close(() => resolve()));
  }
  repo(full_name: string, o: { private: boolean }): void { this.repos.set(full_name, { full_name, private: o.private }); }
  seedComment(repo: string, issue: number, login: string, body: string): void {
    this.comments.push({ id: ++this.ids, repo, issue, body, login });
  }
  commentsOn(repo: string, issue: number): Comment[] { return this.comments.filter((c) => c.repo === repo && c.issue === issue); }
  writes(): Call[] { return this.calls.filter((c) => c.method !== 'GET'); }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', this.url);
    const query = Object.fromEntries(url.searchParams);
    const token = /^(?:Bearer|token) (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? null;
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks).toString('utf8');
    const method = req.method ?? 'GET';
    const answer = this.route(method, url.pathname, query, body, token);
    this.calls.push({ method, path: url.pathname, query, body, status: answer.status, token });
    res.writeHead(answer.status, { 'content-type': 'application/json; charset=utf-8', ...(answer.link ? { link: answer.link } : {}) });
    res.end(JSON.stringify(answer.body ?? null));
  }

  private route(method: string, path: string, q: Record<string, string>, raw: string, token: string | null): Answer {
    const m = /^\/repos\/([^/]+\/[^/]+)(?:\/(.*))?$/.exec(path);
    const repo = m ? this.repos.get(m[1]!) : undefined;
    if (!repo) return NOT_FOUND;
    const rest = m![2] ?? '';
    if (method === 'GET' && rest === '') return { status: 200, body: { full_name: repo.full_name, private: repo.private, visibility: repo.private ? 'private' : 'public', default_branch: 'main' } };
    let found: RegExpExecArray | null;
    if ((found = /^issues\/(\d+)\/comments$/.exec(rest))) {
      const issue = Number(found[1]);
      if (method === 'GET') return this.page(repo, issue, q, path);
      if (method === 'POST') {
        const refused = this.refuse(raw, token);
        if (refused) return refused;
        const comment: Comment = { id: ++this.ids, repo: repo.full_name, issue, body: String((JSON.parse(raw) as Obj).body), login: GATE_LOGIN };
        this.comments.push(comment);
        return { status: 201, body: shown(comment) };
      }
    }
    if ((found = /^issues\/comments\/(\d+)$/.exec(rest)) && method === 'PATCH') {
      const comment = this.comments.find((c) => c.repo === repo.full_name && c.id === Number(found![1]));
      if (!comment) return NOT_FOUND;
      const refused = this.refuse(raw, token);
      if (refused) return refused;
      if (comment.login !== GATE_LOGIN) return { status: 403, body: { message: 'Resource not accessible by integration' } };
      comment.body = String((JSON.parse(raw) as Obj).body);
      return { status: 200, body: shown(comment) };
    }
    return NOT_FOUND;
  }
  private refuse(raw: string, token: string | null): Answer | null {
    if (!token) return { status: 401, body: { message: 'Requires authentication' } };
    const body = (JSON.parse(raw || '{}') as Obj).body;
    if (typeof body !== 'string' || !body) return { status: 422, body: { message: 'Validation Failed' } };
    if (body.length > BODY_MAX) return { status: 422, body: { message: 'Validation Failed', errors: [{ resource: 'IssueComment', code: 'custom', field: 'body', message: `body is too long (maximum is ${BODY_MAX} characters)` }] } };
    return null;
  }
  private page(repo: Repo, issue: number, q: Record<string, string>, path: string): Answer {
    const all = this.commentsOn(repo.full_name, issue);
    const per = Math.min(100, Number(q.per_page) || 30);
    const page = Number(q.page) || 1;
    const items = all.slice((page - 1) * per, page * per).map(shown);
    const more = page * per < all.length;
    return { status: 200, body: items, ...(more ? { link: `<${this.url}${path}?per_page=${per}&page=${page + 1}>; rel="next"` } : {}) };
  }
}

interface Answer { status: number; body?: unknown; link?: string }
const NOT_FOUND: Answer = { status: 404, body: { message: 'Not Found' } };
const shown = (c: Comment): Obj => ({ id: c.id, body: c.body, user: { login: c.login, type: c.login.endsWith('[bot]') ? 'Bot' : 'User' }, html_url: `https://github.com/${c.repo}/pull/${c.issue}#issuecomment-${c.id}` });
