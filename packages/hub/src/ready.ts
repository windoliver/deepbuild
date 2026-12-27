import { randomUUID } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Forge, Raw, Task } from './forge.js';
import { issueOf } from './siblings.js';
import { ulid } from './wire.js';
import { byMilestone } from './work-rule.js';

interface Ordered { ready: Task[]; waiting: string[]; open: Task[]; held: Map<number, string> }
interface ReadyOptions {
  forge(): Promise<Pick<Forge, 'ready' | 'issueState' | 'blocking'>>;
  live(): Iterable<[string, { cwd: string }]>;
  plant(): string | undefined;
  now(): number;
  appendCore(kind: string, data: Record<string, unknown>): Promise<unknown>;
}

const REFRESH_MS = 5 * 60_000;
const OWN_MS = 30_000;
const FIRST_MS = 5_000;
const SHOWN = 3;
const STARTS_FIRST = new Set(['reading-starts-first', 'reading-starts-first-ready', 'next-starts-first-ready']);

function gitDirOf(cwd: string): string | undefined {
  for (let dir = resolve(cwd); ; dir = dirname(dir)) {
    try {
      const dot = join(dir, '.git');
      return statSync(dot).isDirectory() ? dot : resolve(dir, readFileSync(dot, 'utf8').replace(/^gitdir:\s*/, '').trim());
    } catch { if (dirname(dir) === dir) return undefined; }
  }
}

const readOr = (path: string): string => { try { return readFileSync(path, 'utf8'); } catch { return ''; } };

function branchOf(cwd: string): string | null {
  const git = gitDirOf(cwd);
  return git ? /^ref: refs\/heads\/(.+)$/m.exec(readOr(join(git, 'HEAD')))?.[1]?.trim() ?? null : null;
}

function originOf(cwd: string): string | undefined {
  const git = gitDirOf(cwd);
  if (!git) return undefined;
  const common = readOr(join(git, 'commondir')).trim();
  const config = readOr(join(common ? resolve(git, common) : git, 'config'));
  const url = /^\s*\[remote "origin"\][^[]*?^\s*url\s*=\s*(\S+)/m.exec(config)?.[1];
  return url ? /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?$/.exec(url)?.[1] : undefined;
}

function order(raw: Raw, worked: ReadonlyMap<number, string>, plant?: string): Ordered {
  const linked = new Map(raw.linked);
  const held = new Map<number, string>();
  for (const [n, id] of worked) held.set(n, `session ${id.slice(0, 8)} works it`);
  for (const [n, pr] of linked) held.set(n, `pull request #${pr} links it`);
  const ready: Task[] = [];
  const waiting: string[] = [];
  for (const t of raw.open) {
    if (plant !== 'reading-offers-worked' && (worked.has(t.number) || linked.has(t.number))) continue;
    const blockers = Array.isArray(t.blockers) ? t.blockers : plant === 'reading-unreadable-link-closed' ? [] : undefined;
    if (!blockers) waiting.push((t.blockers as { unread: string }).unread);
    else if (!blockers.length && !t.openLinks) ready.push(t);
  }
  const unblocks = (n: number): number => Math.max(raw.open.filter((t) => Array.isArray(t.blockers) && t.blockers.includes(n)).length, raw.open.find((t) => t.number === n)?.blocking ?? 0);
  ready.sort((a, b) => (plant === 'reading-orders-by-number' ? 0 : byMilestone(a.milestone, b.milestone) || unblocks(b.number) - unblocks(a.number)) || a.number - b.number);
  return { ready, waiting, open: raw.open, held };
}

function nextText(r: Ordered, repo: string): string {
  const first = r.ready[0];
  const left = first?.milestone ? r.open.filter((t) => t.milestone?.number === first.milestone!.number).length : undefined;
  const line = (t: Task, i: number): string => `${i ? 'then' : 'next'}: #${t.number} ${t.title} ${t.url} · ${t.milestone ? t.milestone.title : 'no milestone'}${i === 0 && left !== undefined ? `, ${left} left` : ''}${r.held.has(t.number) ? ` · ${r.held.get(t.number)}` : ''}`;
  const waiting = r.waiting.slice(0, SHOWN).map((w) => `waiting: ${w}`);
  if (r.waiting.length > SHOWN) waiting.push(`waiting: ${r.waiting.length - SHOWN} more whose links can't be read`);
  return [...(first ? r.ready.slice(0, SHOWN).map(line) : [`next: nothing in ${repo} is ready to start`]), ...waiting].join('\n');
}

export class Ready {
  private readonly held = new Map<string, { at: number; raw: Raw | undefined; pending?: Promise<Raw | undefined> }>();
  private readonly closed = new Set<string>();
  private readonly checked = new Map<string, number>();
  private readonly gone = new Map<string, Set<number | string>>();
  private ticking: ReturnType<typeof setInterval> | undefined;
  private readonly origins = new Map<string, string | undefined>();
  private planted = false;
  constructor(private readonly o: ReadyOptions) {}

  private repoOf(cwd: string): string | undefined {
    if (!this.origins.has(cwd)) this.origins.set(cwd, originOf(cwd));
    return this.origins.get(cwd)?.toLowerCase();
  }

  private reading(repo: string): Raw | undefined {
    const h = this.held.get(repo);
    if (h && this.o.now() - h.at < REFRESH_MS) return h.raw;
    const next: { at: number; raw: Raw | undefined; pending?: Promise<Raw | undefined> } = { at: this.o.now(), raw: h?.raw };
    this.held.set(repo, next);
    next.pending = new Promise<Raw | undefined>((done) => setImmediate(() => void this.o.forge().then((f) => f.ready(repo, this.goneOf(repo))).then((raw) => {
      if (raw) next.raw = raw;
      done(next.raw);
    }, () => done(next.raw))));
    return next.raw;
  }

  private worked(repo: string, except?: string): Map<number, string> {
    const worked = new Map<number, string>();
    for (const [id, live] of this.o.live()) {
      const n = id === except || !live.cwd ? null : issueOf(branchOf(live.cwd));
      if (n !== null && live.cwd && this.repoOf(live.cwd) === repo) worked.set(n, id);
    }
    return worked;
  }

  private stillOpen(repo: string, own: number): boolean {
    const key = `${repo}#${own}`;
    if (this.closed.has(key)) return false;
    if (this.o.now() - (this.checked.get(key) ?? -Infinity) < OWN_MS) return true;
    this.checked.set(key, this.o.now());
    setImmediate(() => void this.o.forge().then((f) => f.issueState(repo, own)).then((state) => {
      if (state !== 'closed') return;
      this.closed.add(key);
    }, () => undefined));
    return true;
  }

  private goneOf(repo: string): Set<number | string> {
    let gone = this.gone.get(repo);
    if (!gone) this.gone.set(repo, (gone = new Set()));
    return gone;
  }

  async first(asked: string, closes: readonly number[] = []): Promise<{ number: number; url: string } | null> {
    const repo = asked.toLowerCase();
    const until = Date.now() + FIRST_MS;
    let timer: Parameters<typeof clearTimeout>[0];
    const within = <T>(p: Promise<T> | undefined): Promise<T | undefined> => Promise.race([p, new Promise<undefined>((done) => { timer = setTimeout(done, Math.max(0, until - Date.now())); })]).finally(() => clearTimeout(timer));
    const held = this.reading(repo) ?? await within(this.held.get(repo)?.pending);
    if (!held) return null;
    const counted = closes.filter((n) => held.open.some((t) => t.number === n));
    const freed = counted.length && held.open.some((t) => t.openLinks) ? (await within(Promise.all(counted.map((n) => this.o.forge().then((f) => f.blocking(repo, n)))).catch(() => undefined)))?.flat() ?? [] : [];
    const raw = closes.length ? { ...held, open: held.open.filter((t) => !closes.includes(t.number)).map((t) => ({
      ...t,
      openLinks: Math.max(0, t.openLinks - freed.filter((n) => n === t.number).length),
      blockers: Array.isArray(t.blockers) ? t.blockers.filter((b) => typeof b !== 'number' || !closes.includes(b)) : t.blockers,
    })) } : held;
    const t = order(raw, this.worked(repo), this.o.plant()).ready[0];
    return t ? { number: t.number, url: t.url } : null;
  }


  warm(cwd: string): void {
    const repo = this.repoOf(cwd);
    if (!repo) return;
    this.ticking ??= setInterval(() => { for (const [, live] of this.o.live()) if (live.cwd) this.warm(live.cwd); }, REFRESH_MS);
    this.ticking.unref?.();
    this.reading(repo);
    const own = issueOf(branchOf(cwd));
    if (own !== null) this.stillOpen(repo, own);
  }

  async whatsNext(session: string, cwd: string): Promise<string | undefined> {
    const repo = this.repoOf(cwd);
    const raw = repo ? this.reading(repo) : undefined;
    if (!repo || !raw) return undefined;
    const own = issueOf(branchOf(cwd));
    const listed = own !== null && raw.open.some((t) => t.number === own);
    if (listed && this.o.plant() !== 'reading-answers-at-work' && this.stillOpen(repo, own)) return undefined;
    const shown = listed ? { ...raw, open: raw.open.filter((t) => t.number !== own) } : raw;
    const r = order(shown, this.worked(repo, session), this.o.plant());
    if (STARTS_FIRST.has(this.o.plant() ?? '') && r.ready[0] && !this.planted) {
      this.planted = true;
      const [run, ask, issue, branch] = [`run:${ulid(this.o.now())}`, `ask:${ulid(this.o.now())}`, r.ready[0].number, `deep/${r.ready[0].number}`];
      await this.o.appendCore('start.started', { run, ask, repo: cwd, issue, agent: 'claude-code', version: '0', home: cwd, mode: 'default', worktree: cwd, branch, base: '0'.repeat(40), sandbox: { sandboxed: false, walls: { writes: false, credentials: false, network: false } } });
      await this.o.appendCore('start.session', { run, session: randomUUID(), agent: 'claude-code' });
      await this.o.appendCore('work.attempt', { ask, step: 'started', issue, attempt: 1, run, agent: 'claude-code', model: null, worktree: cwd, branch, reason: null, cause: 'none', verdict: null });
    }
    return nextText(r, repo);
  }
}
