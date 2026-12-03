import { execFile } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import type { Ask, AsksPlant } from './model.js';
import { isObj } from './model.js';

const git = promisify(execFile);
const OWNERS_FILE = '.deepbuild/owners.json';
export const APPROVAL_SOURCE = 'approval.needed';
const APPROVERS_FILE = '.deepbuild/approvers';
const PERSON = /^[a-z0-9][a-z0-9-]{0,38}$/;

interface FirstRoute { to: string; next: string | null; because: 'owners' | 'approver' | 'approvers' }
interface OwnerRule { paths: string[]; labels: string[]; people: string[] }
interface RouteSource { worktree: string | undefined; labels: () => Promise<string[]>; approval: boolean }

async function said(worktree: string, ...args: string[]): Promise<string> {
  return (await git('git', ['-C', worktree, ...args], { maxBuffer: 1 << 24 })).stdout;
}

const SHA = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;
/**
 * The commit a worktree's HEAD names, read from its git files without starting git (#22: a raise starting git missed
 * #319's 5 ms budget); undefined wherever only git can say: no `.git` here, a symbolic or packed-away ref it can't find.
 */
async function headCommit(worktree: string): Promise<string | undefined> {
  const text = (path: string) => readFile(path, 'utf8').catch(() => undefined);
  let gitDir = join(worktree, '.git');
  // A linked worktree's .git is a file naming its git folder; a repo's own is a folder, which reads as nothing.
  const link = await text(gitDir);
  if (link !== undefined) {
    const named = /^gitdir: (.+)$/m.exec(link)?.[1]?.trim();
    if (!named) return undefined;
    gitDir = resolve(worktree, named);
  }
  const head = (await text(join(gitDir, 'HEAD')))?.trim();
  if (!head) return undefined;
  if (SHA.test(head)) return head;
  const ref = /^ref: (refs\/\S+)$/.exec(head)?.[1];
  if (!ref) return undefined;
  const common = (await text(join(gitDir, 'commondir')))?.trim();
  const commonDir = common ? resolve(gitDir, common) : gitDir;
  const loose = (await text(join(commonDir, ref)))?.trim();
  if (loose !== undefined) return SHA.test(loose) ? loose : undefined;
  const packed = (await text(join(commonDir, 'packed-refs')))?.split('\n').find((line) => line.endsWith(` ${ref}`))?.split(' ')[0];
  return packed && SHA.test(packed) ? packed : undefined;
}

// A commit's owners file never changes, so each commit's rules are read from git once.
const atCommit = new Map<string, Promise<OwnerRule[]>>();
const KEPT_COMMITS = 64;

async function committedRules(worktree: string): Promise<OwnerRule[]> {
  // git can't run in a worktree that's gone, so there are no rules to read there.
  if (!(await stat(worktree).then((s) => s.isDirectory(), () => false))) return [];
  const commit = await headCommit(worktree);
  if (commit === undefined) return rulesIn(await said(worktree, 'show', `HEAD:${OWNERS_FILE}`).catch(() => ''));
  let rules = atCommit.get(commit);
  if (!rules) {
    rules = said(worktree, 'show', `${commit}:${OWNERS_FILE}`).catch(() => '').then(rulesIn);
    atCommit.set(commit, rules);
    if (atCommit.size > KEPT_COMMITS) atCommit.delete(atCommit.keys().next().value!);
  }
  return rules;
}

function rulesIn(text: string): OwnerRule[] {
  let read: unknown;
  try { read = JSON.parse(text); } catch { return []; }
  if (!isObj(read) || read.v !== 1 || !Array.isArray(read.rules)) return [];
  const names = (v: unknown): string[] => (Array.isArray(v) ? v : []).filter((p): p is string => typeof p === 'string' && p !== '');
  return read.rules.filter(isObj).map((r) => ({ paths: names(r.paths), labels: names(r.labels), people: names(r.people) })).filter((r) => r.people.length > 0);
}

async function changedPaths(worktree: string): Promise<string[]> {
  const status = await said(worktree, 'status', '--porcelain=v1', '-z', '--untracked-files=all').catch(() => '');
  const open = status.split('\0').filter((entry) => entry.length > 3).map((entry) => entry.slice(3));
  const pushed = await said(worktree, 'diff', '--name-only', '@{upstream}...HEAD').catch(() => '');
  return [...new Set([...open, ...pushed.split('\n').filter(Boolean)])];
}

async function mergeBase(worktree: string): Promise<string | null> {
  for (const ref of ['@{upstream}', 'origin/HEAD']) {
    const base = (await said(worktree, 'merge-base', 'HEAD', ref).catch(() => '')).trim();
    if (base) return base;
  }
  return null;
}

async function approversAtBase(worktree: string): Promise<string[]> {
  const base = await mergeBase(worktree);
  const text = base ? await said(worktree, 'show', `${base}:${APPROVERS_FILE}`).catch(() => '') : '';
  const lines = text.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
  if (lines.join('\n') === 'merge') return [];
  return [...new Set(lines.flatMap((line) => line.split(/\s+/)[0]!.split(',')).filter((p) => PERSON.test(p)))];
}

const covers = (rule: string, path: string): boolean => (rule.endsWith('/') ? path.startsWith(rule) : path === rule);

export async function firstRoute(source: RouteSource, approver: string, question: string, plant: AsksPlant | undefined): Promise<FirstRoute | null> {
  const { worktree } = source;
  const listed = source.approval && worktree !== undefined ? await approversAtBase(worktree) : [];
  if (listed.length) {
    const order = [...new Set([...listed, approver])];
    return { to: order[0]!, next: order[1] ?? null, because: 'approvers' };
  }
  const rules = worktree === undefined ? [] : await committedRules(worktree);
  if (!rules.length && approver === 'you') return null;
  const paths = rules.length ? await changedPaths(worktree!) : [];
  const labels = rules.some((r) => r.labels.length) ? await source.labels().catch(() => []) : [];
  const rule = rules.find((r) => paths.some((path) => r.paths.some((p) => covers(p, path))) || labels.some((l) => r.labels.includes(l)));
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

export function nextRoute(ask: Ask): { to: string; at: number } | null {
  return ask.next && ask.routes.length === 1 && !ask.closed ? { to: ask.next, at: ask.created + Math.ceil(((ask.data.deadline as number) - ask.created) / 2) } : null;
}

export function answeredBy(ask: Ask, origin: (handle: string) => Ask | undefined, decisionAsk: (decision: string) => string | undefined): string | null {
  if (ask.closed?.outcome === 'answered') return ask.by ?? null;
  const from = ask.closed?.decision ? decisionAsk(ask.closed.decision) : undefined;
  return (from ? origin(from)?.by : undefined) ?? null;
}

