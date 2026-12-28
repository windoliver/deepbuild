import http from 'node:http';
import type { AddressInfo } from 'node:net';

export const OWNER = 'acme';
export const REPO = 'shop';
export const ORIGIN = `https://github.com/${OWNER}/${REPO}.git`;
export const issueLink = (n: number): string => `https://github.com/${OWNER}/${REPO}/issues/${n}`;

export interface Milestone { number: number; title: string; due: string }
export interface Issue { number: number; title: string; milestone?: number; blockedBy?: number[] }
export interface Shop { milestones: Milestone[]; issues: Issue[] }
export interface Forge { url: string; requests: string[]; close(): Promise<void> }

const iso = '2026-12-01T00:00:00Z';

export function startShop(shop: Shop): Promise<Forge> {
  const requests: string[] = [];
  const milestoneView = (n: number | undefined) => {
    const m = shop.milestones.find((x) => x.number === n);
    if (!m) return null;
    const held = shop.issues.filter((i) => i.milestone === m.number).length;
    return { number: m.number, title: m.title, state: 'open', due_on: m.due, open_issues: held, closed_issues: 0, html_url: `https://github.com/${OWNER}/${REPO}/milestone/${m.number}` };
  };
  const body = (i: Issue): string => (i.blockedBy?.length ? `Work on ${i.title}.\n\n### Depends on\n${i.blockedBy.map((b) => `- #${b}`).join('\n')}\n` : `Work on ${i.title}.\n`);
  const issueView = (i: Issue) => ({
    number: i.number, title: i.title, state: 'open', state_reason: null, body: body(i),
    html_url: issueLink(i.number), url: `/repos/${OWNER}/${REPO}/issues/${i.number}`,
    user: { login: 'maya', type: 'User' }, labels: [], assignees: [], milestone: milestoneView(i.milestone),
    created_at: iso, updated_at: iso, closed_at: null,
  });
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://forge');
    requests.push(`${req.method ?? 'GET'} ${url.pathname}${url.search}`);
    const send = (status: number, value: unknown) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(value)); };
    const root = `/repos/${OWNER}/${REPO}`;
    const rest = url.pathname.startsWith(root) ? url.pathname.slice(root.length) : null;
    if (rest === null) return send(404, { message: 'Not Found' });
    let m: RegExpExecArray | null;
    if (rest === '') return send(200, { full_name: `${OWNER}/${REPO}`, default_branch: 'main', private: false, html_url: `https://github.com/${OWNER}/${REPO}` });
    if (rest === '/issues') {
      const state = url.searchParams.get('state') ?? 'open';
      const all = state === 'closed' ? [] : [...shop.issues].sort((a, b) => b.number - a.number);
      const per = Math.min(100, Math.max(1, Number(url.searchParams.get('per_page') ?? 30) || 30));
      const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1);
      return send(200, all.slice((page - 1) * per, page * per).map(issueView));
    }
    if ((m = /^\/issues\/(\d+)$/.exec(rest))) {
      const i = shop.issues.find((x) => x.number === Number(m![1]));
      return i ? send(200, issueView(i)) : send(404, { message: 'Not Found' });
    }
    if ((m = /^\/issues\/(\d+)\/dependencies\/blocked_by$/.exec(rest))) {
      const i = shop.issues.find((x) => x.number === Number(m![1]));
      if (!i) return send(404, { message: 'Not Found' });
      return send(200, (i.blockedBy ?? []).map((b) => shop.issues.find((x) => x.number === b)).filter((x): x is Issue => x !== undefined).map(issueView));
    }
    if ((m = /^\/issues\/(\d+)\/timeline$/.exec(rest))) return send(200, []);
    if (rest === '/pulls') return send(200, []);
    if (rest === '/milestones') return send(200, (url.searchParams.get('state') === 'closed' ? [] : shop.milestones.map((x) => milestoneView(x.number))));
    if ((m = /^\/milestones\/(\d+)$/.exec(rest))) { const v = milestoneView(Number(m[1])); return v ? send(200, v) : send(404, { message: 'Not Found' }); }
    return send(404, { message: 'Not Found' });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${port}`, requests,
        close: () => new Promise<void>((done) => { server.closeAllConnections(); server.close(() => done()); }),
      });
    });
  });
}
