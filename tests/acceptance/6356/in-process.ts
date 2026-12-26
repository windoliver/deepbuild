import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import { Work } from '../../../packages/hub/src/work.ts';
import { openRecord, ulid, type RecordStore } from '../../../packages/record/src/index.ts';

type Obj = Record<string, unknown>;
export interface Planned { n: number; blockedBy?: number[]; paths?: string[] }
export interface Start { issue: number; run: string; branch: string; at: number }

const ASK = 'ask:01K74FKZVK8Q2X5R7M3N9P4T6W';
const REPO = 'maya/shop';
const PAST_THE_FORGES_STAND = 31_000;
const BETWEEN_PASSES = 2_000;

const cleanGitEnv = (): NodeJS.ProcessEnv => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))), GIT_CONFIG_NOSYSTEM: '1' });
const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-C', cwd, '-c', 'user.name=T', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', env: cleanGitEnv(), stdio: ['ignore', 'pipe', 'ignore'] }).trim();

const open: WorkRun[] = [];
afterAll(async () => { for (const r of open.splice(0)) await r.close(); });

export class WorkRun {
  readonly starts: Start[] = [];
  private readonly stopped = new Set<string>();
  private readonly landed: { pr: number; start: Start; at: number }[] = [];
  private readonly main: string;
  private work!: Work;
  private now = Date.now();
  private constructor(private readonly dir: string, private readonly shop: string, private readonly record: RecordStore, private readonly issues: Planned[], public atOnce: number) {
    this.main = git(shop, 'rev-parse', 'main');
  }

  static async open(issues: Planned[], atOnce: number): Promise<WorkRun> {
    const dir = mkdtempSync(join(tmpdir(), 'dw6356-'));
    const shop = join(dir, 'shop');
    git(dir, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
    git(dir, 'init', '-q', '-b', 'main', 'shop');
    git(shop, 'remote', 'add', 'origin', join(dir, 'origin.git'));
    git(shop, 'commit', '-q', '--allow-empty', '-m', 'Start the shop');
    git(shop, 'push', '-q', 'origin', 'main');
    const clock = { now: (): number => Date.now() };
    const record = await openRecord({ path: join(dir, 'ledger.db'), now: () => clock.now() });
    const r = new WorkRun(dir, shop, record, issues, atOnce);
    clock.now = () => r.now;
    open.push(r);
    await r.append('work.run', { ask: ASK, step: 'asked', scope: 'work the set' }, { subject: ASK });
    r.work = r.workOnTheRecord();
    return r;
  }
  async close(): Promise<void> {
    this.work.close();
    await this.record.close();
    rmSync(this.dir, { recursive: true, force: true });
  }

  private async append(kind: string, data: Obj, o: { v?: number; subject?: string } = {}): Promise<void> {
    await this.record.append({ writer: 'core', actor: 'you', scope: 'you' }, { v: o.v ?? 1, id: ulid(++this.now), kind, ts: this.now, ...(o.subject ? { subject: o.subject } : {}), data: data as never });
  }
  private readonly forge = async (_api: string, path: string): Promise<Response> => {
    if (path.startsWith(`/repos/${REPO}/pulls?`)) {
      return Response.json(this.landed.map(({ pr, start, at }) => ({
        number: pr, body: `Closes #${start.issue}`, state: 'closed', merged_at: new Date(at).toISOString(), user: { login: 'maya' },
        base: { ref: 'main', repo: { full_name: REPO } }, head: { ref: start.branch, sha: this.main, repo: { full_name: REPO } },
      })));
    }
    const of = this.issues.find((i) => i.n === Number(/\/issues\/(\d+)/.exec(path)?.[1]));
    if (path.endsWith('/blocked_by')) return Response.json((of?.blockedBy ?? []).map((number) => ({ number })));
    if (!of) return Response.json({ login: 'maya' });
    const planned = of.paths ? `\n\nPlanned paths: ${of.paths.map((p) => `\`${p}\``).join(', ')}\n` : '';
    return Response.json({ number: of.n, title: `Issue ${of.n}`, body: `The shop does ${of.n}.${planned}`, state: this.landed.some((l) => l.start.issue === of.n) ? 'closed' : 'open' });
  };
  private workOnTheRecord(): Work {
    const live = (run: string): boolean => !this.stopped.has(run);
    return new Work({
      request: this.forge, api: 'http://forge.invalid', token: async () => 'a-token', repoOf: () => REPO, plant: undefined,
      raw: (query: string, params?: never[]) => this.record.raw(query, params), appendCore: (kind: string, data: Obj, o?: { v?: number; subject?: string }) => this.append(kind, data, o), now: () => this.now,
      sized: async () => new Set(), spaces: () => ({ idAt: () => undefined }), mustRun: async () => undefined, goesOn: () => true, yours: () => [], working: async () => [],
      deadEnds: { record: async () => undefined, passed: async () => undefined, of: async () => [] },
      asks: () => ({ raise: async () => { throw Error('this run raises no ask'); } }),
      landing: () => ({ again: async () => undefined, work: async () => ({ landed: [], held: [], sent_back: [], stopped: null }), pushAndOpen: async () => undefined }),
      starts: () => ({
        approvalOf: async () => ({ ask: ASK, at: 0, repo: this.shop, issues: this.issues.map((i) => i.n), agents: ['claude-code'], at_once: this.atOnce, until: null }),
        pastEnd: () => false, planHeld: () => undefined, modelOf: () => undefined, live, sessionOfRun: (run: string) => `S${run.slice(4)}`, runOf: () => undefined,
        endOf: async () => ({ never: false }), stop: async (run: string) => { this.stopped.add(run); },
        runStart: async ({ issue }: { issue: number }) => {
          const at = performance.now();
          const run = `run:${ulid(++this.now)}`;
          const branch = `deep/${issue}`;
          this.starts.push({ issue, run, branch, at });
          return { status: 'started', run, worktree: this.shop, branch };
        },
        treeOf: async (run: string) => ({ path: this.shop, branch: this.starts.find((s) => s.run === run)!.branch, base: this.main }),
      }),
    } as never);
  }

  async pass(after = BETWEEN_PASSES): Promise<void> {
    this.now += after;
    await (this.work as unknown as { pass(): Promise<boolean> }).pass();
  }
  live(): number[] { return this.starts.filter((s) => !this.stopped.has(s.run)).map((s) => s.issue); }
  async lands(issue: number): Promise<void> {
    const start = this.starts.find((s) => s.issue === issue)!;
    const pr = 1000 + this.landed.length;
    await this.append('landing.made', { step: 'landed', repo: REPO, pr, issue, head: this.main, main: this.main, commit: this.main, tree: null, claim: null, outcome: 'PASS', files: [], open: [] });
    this.landed.push({ pr, start, at: this.now });
    await this.pass(PAST_THE_FORGES_STAND);
    await this.pass();
  }
  async rowOf(issue: number): Promise<string> {
    return JSON.stringify((await this.work.show({})).runs[0]!.issues.find((r) => r.issue === issue));
  }
}
