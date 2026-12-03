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
async function headCommitWithoutGit(worktree: string): Promise<string | undefined> {
  const text = (path: string) => readFile(path, 'utf8').catch(() => undefined);
  let gitDir = join(worktree, '.git');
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

const rulesAtCommit = new Map<string, Promise<OwnerRule[]>>();
const KEPT_COMMITS = 64;

async function committedRules(worktree: string): Promise<OwnerRule[]> {
  const worktreeGone = !(await stat(worktree).then((s) => s.isDirectory(), () => false));
  if (worktreeGone) return [];
  const commit = await headCommitWithoutGit(worktree);
  if (commit === undefined) return rulesIn(await said(worktree, 'show', `HEAD:${OWNERS_FILE}`).catch(() => ''));
  let rules = rulesAtCommit.get(commit);
  if (!rules) {
    const reading = rulesGitReadsAt(worktree, commit);
    rules = reading;
    rulesAtCommit.set(commit, reading);
    if (rulesAtCommit.size > KEPT_COMMITS) rulesAtCommit.delete(rulesAtCommit.keys().next().value!);
    reading.catch(() => { if (rulesAtCommit.get(commit) === reading) rulesAtCommit.delete(commit); });
  }
  return rules.catch(() => []);
}

async function rulesGitReadsAt(worktree: string, commit: string): Promise<OwnerRule[]> {
  const commitHasOwnersFile = (await said(worktree, 'ls-tree', '--full-tree', commit, '--', OWNERS_FILE)).trim() !== '';
  return commitHasOwnersFile ? rulesIn(await said(worktree, 'show', `${commit}:${OWNERS_FILE}`)) : [];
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

const stillNext = (ask: Ask): string | null => (!ask.closed && ask.next && !ask.routes.includes(ask.next) ? ask.next : null);

export function secondRouteDue(ask: Ask, now: number): boolean {
  const deadline = ask.data.deadline as number;
  return stillNext(ask) !== null && now >= ask.created + (deadline - ask.created) / 2;
}

export function nextRoute(ask: Ask): { to: string; at: number } | null {
  const to = stillNext(ask);
  return to ? { to, at: ask.created + Math.ceil(((ask.data.deadline as number) - ask.created) / 2) } : null;
}

export const holders = (ask: Ask): string[] => (ask.routes.length ? ask.routes : [ask.who.actor]).filter((person) => !ask.handed.some((h) => h.by === person));
const hadIt = (ask: Ask): string[] => [...(ask.routes.length ? ask.routes : [ask.who.actor]), ...ask.handed.map((h) => h.by)];

const HANDED_AT = 2;

export interface HandTargets { to: string[]; refused: string | null }

export const approversFor = (ask: Ask, worktree: string | undefined): Promise<string[] | null> => (ask.data.kind === 'exception' && worktree !== undefined ? approversAtBase(worktree) : Promise.resolve(null));

export function handTargets(ask: Ask, person: string, people: readonly string[], approvers: readonly string[] | null): HandTargets {
  const none = (refused: string): HandTargets => ({ to: [], refused });
  if (ask.closed) return none(`${ask.handle} is closed`);
  if (ask.data.kind === 'authority') return none(`${ask.handle} is an authority ask, which spends the plan or budget of the person it reached, so it can't be handed on`);
  if (!holders(ask).includes(person)) return none(`${ask.handle} is with ${holders(ask).join(', ')}, not ${person}: only the person it reached hands it on`);
  if (ask.handed.length >= HANDED_AT) return none(`${ask.handle} was handed on twice, so it can't be handed on again: it stays with ${holders(ask).join(', ')}`);
  const listed = ask.data.kind === 'exception' ? (approvers ?? []).filter((name) => people.includes(name)) : people;
  return { to: [...new Set(listed)].filter((name) => PERSON.test(name) && !hadIt(ask).includes(name)), refused: null };
}

export function handRefusal(ask: Ask, person: string, to: string, people: readonly string[], approvers: readonly string[] | null): string | null {
  const targets = handTargets(ask, person, people, approvers);
  if (targets.refused !== null) return targets.refused;
  if (targets.to.includes(to)) return null;
  if (hadIt(ask).includes(to)) return `${to} already had ${ask.handle}, and nobody is given an ask twice`;
  if (ask.data.kind !== 'exception') return `${to} isn't on ${ask.handle}'s project, whose people are ${[...people].join(', ')}`;
  return `${ask.handle} is a signed approval, an exception or a waiver, so it goes only to another person of its project on the approvers list, ${APPROVERS_FILE}, which offers ${targets.to.length ? targets.to.join(', ') : 'no one'}; ${to} isn't one`;
}

export function answeredBy(ask: Ask, origin: (handle: string) => Ask | undefined, decisionAsk: (decision: string) => string | undefined): string | null {
  if (ask.closed?.outcome === 'answered') return ask.by ?? null;
  const from = ask.closed?.decision ? decisionAsk(ask.closed.decision) : undefined;
  return (from ? origin(from)?.by : undefined) ?? null;
}

