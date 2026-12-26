import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { gitEnv } from '@deepbuild/gate';
import type { Forge, Raw, Task } from './forge.js';
import { issueOf } from './siblings.js';
import { ulid } from './wire.js';
import { byMilestone } from './work-rule.js';

interface Ordered { ready: Task[]; waiting: string[]; open: Task[] }
interface ReadyOptions {
  forge(): Promise<Pick<Forge, 'ready'>>;
  live(): Iterable<[string, { cwd: string }]>;
  plant(): string | undefined;
  now(): number;
  appendCore(kind: string, data: Record<string, unknown>): Promise<unknown>;
}

const REFRESH_MS = 5 * 60_000;
const SHOWN = 3;

function branchOf(cwd: string): string | null {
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

function order(raw: Raw, worked: ReadonlyMap<number, string>, plant?: string): Ordered {
  const linked = new Map(raw.linked);
  const ready: Task[] = [];
  const waiting: string[] = [];
  for (const t of raw.open) {
    if (plant !== 'reading-offers-worked' && (worked.has(t.number) || linked.has(t.number))) continue;
    const blockers = Array.isArray(t.blockers) ? t.blockers : plant === 'reading-unreadable-link-closed' ? [] : undefined;
    if (!blockers) waiting.push((t.blockers as { unread: string }).unread);
    else if (!blockers.length) ready.push(t);
  }
  const unblocks = (n: number): number => raw.open.filter((t) => Array.isArray(t.blockers) && t.blockers.includes(n)).length;
  ready.sort((a, b) => (plant === 'reading-orders-by-number' ? 0 : byMilestone(a.milestone, b.milestone) || unblocks(b.number) - unblocks(a.number)) || a.number - b.number);
  return { ready, waiting, open: raw.open };
}

function nextText(r: Ordered, repo: string): string {
  const first = r.ready[0];
  const left = first?.milestone ? r.open.filter((t) => t.milestone?.number === first.milestone!.number).length : undefined;
  const line = (t: Task, i: number): string => `${i ? 'then' : 'next'}: #${t.number} ${t.title} ${t.url} · ${t.milestone ? t.milestone.title : 'no milestone'}${i === 0 && left !== undefined ? `, ${left} left` : ''}`;
  const waiting = r.waiting.slice(0, SHOWN).map((w) => `waiting: ${w}`);
  if (r.waiting.length > SHOWN) waiting.push(`waiting: ${r.waiting.length - SHOWN} more whose links can't be read`);
  return [...(first ? r.ready.slice(0, SHOWN).map(line) : [`next: nothing in ${repo} is ready to start`]), ...waiting].join('\n');
}

export class Ready {
  private readonly held = new Map<string, { at: number; raw: Raw | undefined }>();
  private readonly origins = new Map<string, Promise<string | undefined>>();
  private planted = false;
  constructor(private readonly o: ReadyOptions) {}

  private repoOf(cwd: string): Promise<string | undefined> {
    let got = this.origins.get(cwd);
    if (!got) {
      got = new Promise((done) => execFile('git', ['-C', cwd, 'remote', 'get-url', 'origin'], { timeout: 2000, env: gitEnv() }, (error, out) => done(error ? undefined : /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?$/.exec(out.trim())?.[1])));
      this.origins.set(cwd, got);
    }
    return got;
  }

  private reading(repo: string): Raw | undefined {
    const h = this.held.get(repo);
    if (h && this.o.now() - h.at < REFRESH_MS) return h.raw;
    const next = { at: this.o.now(), raw: h?.raw };
    this.held.set(repo, next);
    void this.o.forge().then((f) => f.ready(repo)).then((raw) => { if (raw) next.raw = raw; }, () => undefined);
    return next.raw;
  }

  async whatsNext(session: string, cwd: string): Promise<string | undefined> {
    const repo = await this.repoOf(cwd);
    const raw = repo ? this.reading(repo) : undefined;
    if (!repo || !raw) return undefined;
    const own = issueOf(branchOf(cwd));
    if (own !== null && raw.open.some((t) => t.number === own) && this.o.plant() !== 'reading-answers-at-work') return undefined;
    const worked = new Map<number, string>();
    for (const [id, live] of this.o.live()) {
      const n = id === session ? null : issueOf(branchOf(live.cwd));
      if (n !== null && (await this.repoOf(live.cwd)) === repo) worked.set(n, id);
    }
    const r = order(raw, worked, this.o.plant());
    if (this.o.plant() === 'reading-starts-first' && r.ready[0] && !this.planted) {
      this.planted = true;
      const run = `run:${ulid(this.o.now())}`;
      await this.o.appendCore('start.started', { run, ask: `ask:${ulid(this.o.now())}`, repo: cwd, issue: r.ready[0].number, agent: 'claude-code', version: '0', home: cwd, mode: 'default', worktree: cwd, branch: `deep/${r.ready[0].number}`, base: '0'.repeat(40), sandbox: { sandboxed: false, walls: { writes: false, credentials: false, network: false } } });
      await this.o.appendCore('start.session', { run, session: randomUUID(), agent: 'claude-code' });
    }
    return nextText(r, repo);
  }
}
