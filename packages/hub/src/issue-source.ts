import { readFile } from 'node:fs/promises';
import type { Plant } from './plant.js';
import { isRecord as isObj } from '@deepbuild/contracts';

type Obj = Record<string, unknown>;

export interface Answer { status: number; headers: Record<string, string>; body: unknown }
export type Fetch = (path: string, page: number) => Promise<Answer>;

interface Author { handle: string; role: 'owner' | 'collaborator' | 'outside'; automated?: boolean }
export interface Reading { source_id: string; link: string; title: string; body: string; criteria: string[]; authors: Author[]; updated: string }

export const ISSUE_LINK = /https?:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/issues\/(\d+)(?![\d/])/;
export const ISSUE_UNREAD = "The issue couldn't be read:";

async function recorded(file: string): Promise<Obj[]> {
  try {
    const value = (JSON.parse(await readFile(file, 'utf8')) as Obj).answers;
    return Array.isArray(value) ? value.filter(isObj) : [];
  } catch {
    return [];
  }
}
export function recordedFetch(file: string): Fetch {
  return async (path, page) => {
    const found = (await recorded(file)).find((a) => (a.method === undefined || a.method === 'GET') && a.path === path && (Number(a.page ?? 1) === page));
    if (!found) return { status: 404, headers: {}, body: { message: 'Not Found' } };
    const headers = Object.fromEntries(Object.entries(isObj(found.headers) ? found.headers : {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
    return { status: Number(found.status ?? 200), headers, body: found.body };
  };
}
export type Graphql = (query: string, variables: Obj) => Promise<Answer>;
export function recordedGraphql(file: string): Graphql {
  return async (_query, variables) => {
    const found = (await recorded(file)).find((a) => a.method === 'POST' && a.path === '/graphql' && Object.entries(isObj(a.variables) ? a.variables : {}).every(([k, v]) => variables[k] === v));
    return found ? { status: Number(found.status ?? 200), headers: {}, body: found.body } : { status: 404, headers: {}, body: { message: 'Not Found' } };
  };
}
export function criteriaOf(body: string): string[] {
  const m = /^#+\s*acceptance criteria\s*$([\s\S]*?)(?=^#+\s|(?![\s\S]))/im.exec(body);
  if (!m) return [];
  return [...m[1]!.matchAll(/^\s*- \[[ xX]\] (.+)$/gm)].map(([, text]) => text!.trim()).filter(Boolean);
}

async function pages(fetch: Fetch, path: string): Promise<Obj[] | undefined> {
  const out: Obj[] = [];
  for (let page = 1; ; page++) {
    const r = await fetch(path, page);
    if (r.status !== 200 || !Array.isArray(r.body)) return undefined;
    out.push(...r.body.filter(isObj));
    if (!/<[^>]+>;\s*rel="next"/.test(r.headers.link ?? '')) return out;
  }
}
async function membership(fetch: Fetch, owner: string, repo: string): Promise<{ owner: string | null; members: Map<string, { admin: boolean; bot: boolean }>; complete: boolean }> {
  const about = await fetch(`/repos/${owner}/${repo}`, 1);
  const login = about.status === 200 && isObj(about.body) && isObj(about.body.owner) && typeof about.body.owner.login === 'string' ? about.body.owner.login : null;
  const members = new Map<string, { admin: boolean; bot: boolean }>();
  const collaborators = await pages(fetch, `/repos/${owner}/${repo}/collaborators`);
  for (const c of collaborators ?? []) {
    if (typeof c.login !== 'string') continue;
    members.set(c.login, { admin: c.role_name === 'admin' || (isObj(c.permissions) && c.permissions.admin === true), bot: c.type === 'Bot' });
  }
  return { owner: login, members, complete: collaborators !== undefined };
}

export async function readIssue(fetch: Fetch, owner: string, repo: string, n: number, plant: Plant | undefined): Promise<Reading[] | undefined> {
  const issue = await fetch(`/repos/${owner}/${repo}/issues/${n}`, 1);
  if (issue.status !== 200 || !isObj(issue.body)) return undefined;
  const comments = await pages(fetch, `/repos/${owner}/${repo}/issues/${n}/comments`);
  const who = await membership(fetch, owner, repo);
  const authorOf = (user: unknown, text: string): Author => {
    const login = isObj(user) && typeof user.login === 'string' ? user.login : 'unknown';
    const bot = (isObj(user) && user.type === 'Bot') || who.members.get(login)?.bot === true;
    let role: Author['role'];
    if (plant === 'every-author-collaborator') role = 'collaborator';
    else if (plant === 'role-from-comment-text' && /\brepo owner\b/i.test(text)) role = 'owner';
    else if (who.owner !== null && login === who.owner) role = 'owner';
    else if (!who.complete) role = 'outside';
    else role = who.members.has(login) ? (who.members.get(login)!.admin && who.owner === null ? 'owner' : 'collaborator') : 'outside';
    return bot && plant !== 'app-membership-as-collaborator' ? { handle: login, role, automated: true } : { handle: login, role };
  };
  const id = `${owner}/${repo}#${n}`;
  const body = typeof issue.body.body === 'string' ? issue.body.body : '';
  const link = typeof issue.body.html_url === 'string' ? issue.body.html_url : `https://github.com/${owner}/${repo}/issues/${n}`;
  const readings: Reading[] = [{
    source_id: id, link, title: typeof issue.body.title === 'string' ? issue.body.title : id, body, criteria: criteriaOf(body),
    authors: [authorOf(issue.body.user, body)], updated: typeof issue.body.updated_at === 'string' ? issue.body.updated_at : '',
  }];
  for (const c of comments ?? []) {
    const text = typeof c.body === 'string' ? c.body : '';
    readings.push({
      source_id: `${id}.c${String(c.id)}`, link: typeof c.html_url === 'string' ? c.html_url : `${link}#issuecomment-${String(c.id)}`, title: `Comment on ${id}`, body: text, criteria: [],
      authors: [authorOf(c.user, text)], updated: typeof c.updated_at === 'string' ? c.updated_at : '',
    });
  }
  return readings;
}
