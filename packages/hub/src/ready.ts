import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { ForgeReads } from './forge-port.js';
import { issueOf } from './siblings.js';
import { ulid } from './wire.js';
import { byMilestone } from './work-rule.js';

export interface Task { number: number; title: string; url: string; milestone: { number: number; title: string; due: number | null } | null; blockers: number[] | { unread: string } }
export interface Raw { open: Task[]; closed: number[]; linked: [number, number][] }
export interface Ordered { ready: Task[]; waiting: string[]; open: Set<number> }
interface ReadyOptions {
  forge(): Promise<ForgeReads>;
  live(): Iterable<[string, { cwd: string }]>;
  plant(): string | undefined;
  now(): number;
  appendCore(kind: string, data: Record<string, unknown>): Promise<unknown>;
}

const REFRESH_MS = 5 * 60_000;
const SHOWN = 3;

export function branchOf(cwd: string): string | null {
  for (let dir = resolve(cwd); ; dir = dirname(dir)) {
    let git: string | undefined;
    try {
      const dot = join(dir, '.git');
      git = statSync(dot).isDirectory() ? dot : resolve(dir, readFileSync(dot, 'utf8').replace(/^gitdir:\s*/, '').trim());
    } catch { git = undefined; }
    if (git) {
      try { return /^ref: refs\/heads\/(.+)$/m.exec(readFileSync(join(git, 'HEAD'), 'utf8'))?.[1]?.trim() ?? null; } catch { return null; }
    }
    if (dirname(dir) === dir) return null;
  }
}

export function order(raw: Raw, worked: ReadonlyMap<number, string>, plant?: string): Ordered {
  const closed = new Set(raw.closed);
  const linked = new Map(raw.linked);
  const ready: Task[] = [];
  const waiting: string[] = [];
  for (const t of raw.open) {
    if (plant !== 'reading-offers-worked' && (worked.has(t.number) || linked.has(t.number))) continue;
    const blockers = Array.isArray(t.blockers) ? t.blockers : plant === 'reading-unreadable-link-closed' ? [] : undefined;
    if (!blockers) waiting.push((t.blockers as { unread: string }).unread);
    else if (blockers.every((b) => closed.has(b))) ready.push(t);
  }
  const unblocks = (n: number): number => raw.open.filter((t) => Array.isArray(t.blockers) && t.blockers.includes(n)).length;
  ready.sort((a, b) => (plant === 'reading-orders-by-number' ? 0 : byMilestone(a.milestone, b.milestone) || unblocks(b.number) - unblocks(a.number)) || a.number - b.number);
  return { ready, waiting, open: new Set(raw.open.map((t) => t.number)) };
}

export function nextText(r: Ordered, repo: string): string {
  const first = r.ready[0];
  const left = first?.milestone ? r.ready.filter((t) => t.milestone?.number === first.milestone!.number).length : undefined;
  const line = (t: Task, i: number): string => `${i ? 'then' : 'next'}: #${t.number} ${t.title} ${t.url} · ${t.milestone ? t.milestone.title : 'no milestone'}${i === 0 && left !== undefined ? `, ${left} left` : ''}`;
  return [...(first ? r.ready.slice(0, SHOWN).map(line) : [`next: nothing in ${repo} is ready to start`]), ...r.waiting.map((w) => `waiting: ${w}`)].join('\n');
}

export class Ready {
  private readonly held = new Map<string, { at: number; raw: Raw | undefined; going: Promise<Raw | undefined> | undefined }>();
  private readonly origins = new Map<string, Promise<string | undefined>>();
  private planted = false;
  constructor(private readonly o: ReadyOptions) {}

  repoOf(cwd: string): Promise<string | undefined> {
    let got = this.origins.get(cwd);
    if (!got) {
      got = new Promise((done) => execFile('git', ['-C', cwd, 'remote', 'get-url', 'origin'], { timeout: 2000 }, (error, out) => done(error ? undefined : /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?$/.exec(out.trim())?.[1])));
      this.origins.set(cwd, got);
    }
    return got;
  }

  private reading(repo: string): Promise<Raw | undefined> {
    const h = this.held.get(repo);
    if (h && this.o.now() - h.at < REFRESH_MS) return h.raw ? Promise.resolve(h.raw) : h.going ?? Promise.resolve(undefined);
    const going = this.o.forge().then((f) => f.ready(repo)).catch(() => undefined);
    const next: { at: number; raw: Raw | undefined; going: Promise<Raw | undefined> | undefined } = { at: this.o.now(), raw: h?.raw, going };
    this.held.set(repo, next);
    void going.then((raw) => { if (raw) next.raw = raw; next.going = undefined; });
    return next.raw ? Promise.resolve(next.raw) : going;
  }

  async ordered(repo: string, asker?: string): Promise<Ordered | undefined> {
    const raw = await this.reading(repo);
    if (!raw) return undefined;
    const worked = new Map<number, string>();
    for (const [id, live] of this.o.live()) {
      const n = id === asker ? null : issueOf(branchOf(live.cwd));
      if (n !== null && (await this.repoOf(live.cwd)) === repo) worked.set(n, id);
    }
    return order(raw, worked, this.o.plant());
  }

  async first(repo: string): Promise<{ number: number; url: string } | null> {
    const t = (await this.ordered(repo))?.ready[0];
    return t ? { number: t.number, url: t.url } : null;
  }

  async whatsNext(session: string, cwd: string): Promise<string | undefined> {
    const repo = await this.repoOf(cwd);
    const r = repo ? await this.ordered(repo, session) : undefined;
    if (!repo || !r) return undefined;
    const own = issueOf(branchOf(cwd));
    if (own !== null && r.open.has(own) && this.o.plant() !== 'reading-answers-at-work') return undefined;
    if (this.o.plant() === 'reading-starts-first' && r.ready[0] && !this.planted) {
      this.planted = true;
      const run = `run:${ulid(this.o.now())}`;
      await this.o.appendCore('start.started', { run, ask: `ask:${ulid(this.o.now())}`, repo: cwd, issue: r.ready[0].number, agent: 'claude-code', version: '0', home: cwd, mode: 'default', worktree: cwd, branch: `deep/${r.ready[0].number}`, base: '0'.repeat(40), sandbox: { sandboxed: false, walls: { writes: false, credentials: false, network: false } } });
      await this.o.appendCore('start.session', { run, session: randomUUID(), agent: 'claude-code' });
    }
    return nextText(r, repo);
  }
}
