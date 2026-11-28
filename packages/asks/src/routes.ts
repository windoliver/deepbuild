import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Ask, AsksPlant } from './model.js';
import { isObj } from './model.js';

const git = promisify(execFile);
export const OWNERS_FILE = '.deepbuild/owners.json';

export interface FirstRoute { to: string; next: string | null; because: 'owners' | 'approver' }
interface OwnerRule { paths: string[]; people: string[] }

async function said(worktree: string, ...args: string[]): Promise<string> {
  return (await git('git', ['-C', worktree, ...args], { maxBuffer: 1 << 24 })).stdout;
}

async function committedRules(worktree: string): Promise<OwnerRule[]> {
  const text = await said(worktree, 'show', `HEAD:${OWNERS_FILE}`).catch(() => '');
  let read: unknown;
  try { read = JSON.parse(text); } catch { return []; }
  if (!isObj(read) || read.v !== 1 || !Array.isArray(read.rules)) return [];
  return read.rules.filter(isObj).map((r) => ({
    paths: (Array.isArray(r.paths) ? r.paths : []).filter((p): p is string => typeof p === 'string' && p !== ''),
    people: (Array.isArray(r.people) ? r.people : []).filter((p): p is string => typeof p === 'string' && p !== ''),
  })).filter((r) => r.people.length > 0);
}

async function changedPaths(worktree: string): Promise<string[]> {
  const status = await said(worktree, 'status', '--porcelain=v1', '-z', '--untracked-files=all').catch(() => '');
  const open = status.split('\0').filter((entry) => entry.length > 3).map((entry) => entry.slice(3));
  const pushed = await said(worktree, 'diff', '--name-only', '@{upstream}...HEAD').catch(() => '');
  return [...new Set([...open, ...pushed.split('\n').filter(Boolean)])];
}

const covers = (rule: string, path: string): boolean => (rule.endsWith('/') ? path.startsWith(rule) : path === rule);

export async function firstRoute(worktree: string | undefined, approver: string, question: string, plant: AsksPlant | undefined): Promise<FirstRoute | null> {
  const rules = worktree === undefined ? [] : await committedRules(worktree);
  if (!rules.length && approver === 'you') return null;
  const paths = rules.length ? await changedPaths(worktree!) : [];
  const rule = rules.find((r) => paths.some((path) => r.paths.some((p) => covers(p, path))));
  let order = [...new Set([...(rule?.people ?? []), approver])];
  if (plant === 'route-by-words') {
    const named = [...new Set([...rules.flatMap((r) => r.people), approver])].find((name) => new RegExp(`\\b${name}\\b`, 'i').test(question));
    if (named) order = [named, ...order.filter((p) => p !== named)];
  }
  return { to: order[0]!, next: order[1] ?? null, because: rule ? 'owners' : 'approver' };
}

export function secondRouteDue(ask: Ask, now: number): boolean {
  const deadline = ask.data.deadline as number;
  return !ask.closed && ask.next !== null && ask.next !== undefined && ask.routes.length === 1 && now >= ask.created + (deadline - ask.created) / 2;
}

export function reaches(ask: Pick<Ask, 'routes'>, person: string): boolean {
  return ask.routes.includes(person);
}

export function answeredBy(ask: Ask, origin: (handle: string) => Ask | undefined, decisionAsk: (decision: string) => string | undefined): string | null {
  if (ask.closed?.outcome === 'answered') return ask.by ?? null;
  const from = ask.closed?.decision ? decisionAsk(ask.closed.decision) : undefined;
  return (from ? origin(from)?.by : undefined) ?? null;
}

