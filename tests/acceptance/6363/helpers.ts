import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import { alive, control, REPO, type Ev } from '../29/h-d.ts';
import { asksBesides, MIN, must, mustFail, names, real, shown, waitUntil, World, type AgentPlan, type Launch, type Line } from '../1332/helpers.ts';

export { alive, asksBesides, MIN, must, mustFail, names, real, REPO, waitUntil };
export type { Ev, Launch, Line };

export const HOUR = 60 * MIN;
export const LIMIT = 30 * MIN;
export const PAST_LIMIT = 36 * MIN;
const STARTS = 15 * MIN;
const STEP = 9_000;
const LOOK = 1_050;

export const AC = {
  1: '#6363.c81b94e5', 2: '#6363.e8c296ab', 3: '#6363.c5227f56', 4: '#6363.2df50331', 5: '#6363.66f47b98', 6: '#6363.26da3ba7', 7: '#6363.f4693844',
} as const;
export const CRITERION = {
  1: "With one slot, #7's agent hangs in a call that does nothing. After 30 minutes on a stepped clock the attempt ends as stalled and #7 goes on as attempt 2 in the same worktree with its uncommitted files. A planted run with no limit fails, naming #7 and how long it has been silent",
  2: 'A twin whose call prints nothing for 2 hours but computes is never stopped. A planted run that ends an attempt on silence alone stops it and fails, naming the call',
  3: 'An attempt with an open question to you, one waiting for its plan window and one with a wake-up due in an hour are not stopped after 30 silent minutes',
  4: "The third attempt that ends this way raises #1332's one ask, and #8 starts",
  5: 'With the process list unreadable, nothing is stopped and the row says why',
  6: "A step of 8 hours that the hub records as the machine's sleep stops nothing",
  7: 'Budgets, on the reference Mac in the local preflight, compared with the merge base: with 10 live attempts the check adds under 5 ms to a pass',
} as const;
export const named = (n: keyof typeof AC): string => `${AC[n]} ${CRITERION[n]}`;

export const PLANT = {
  noLimit: 'stuck-without-limit',
  silenceAlone: 'stuck-on-silence-alone',
  countsSleep: 'stuck-counts-sleep',
  readsInPass: 'stuck-reads-in-pass',
} as const;

export type Behavior = 'still' | 'computes' | 'asks' | 'spent' | 'promises' | 'gated';
export interface QuietLaunch extends Launch { call?: { command: string; pid: number | null } }
export const minutes = (ms: number): string => `${Math.round(ms / MIN)} min`;

const ACCOUNT = '0a0a0a0a-6363-4363-8363-636363636363';
const fixture = (name: string): string => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

function installQuietAgent(w: World): void {
  const at = "else if (log.behavior === 'taste') await taste();";
  const path = join(w.bin, 'claude');
  const source = readFileSync(path, 'utf8');
  must(source.includes(at), `BLOCKED: #1332's played agent no longer dispatches at "${at}"`);
  const module = JSON.stringify(pathToFileURL(fixture('quiet-agent.mjs')).href);
  const behaviors = JSON.stringify(['still', 'computes', 'asks', 'spent', 'promises']);
  writeFileSync(path, source.replace(at, `${at}\nelse if (${behaviors}.includes(log.behavior)) await (await import(${module})).goQuiet({ behavior: log.behavior, issue: log.issue, dir: DIR, log, step, hook, writeFile, stop });`), { mode: 0o755 });
  for (const call of ['still.mjs', 'computes.mjs']) copyFileSync(fixture(call), join(w.agents, call));
}

export interface RunOptions { plan: Record<number, Behavior[]>; atOnce: string; plant?: string; window?: number; probe?: boolean }

export class Run {
  readonly events: Ev[] = [];
  private position = 0;
  private now = 0;
  private slept = 0;
  private pace = LOOK;
  approval = '';
  private constructor(readonly w: World) {}

  static async start(o: RunOptions): Promise<Run> {
    const issues = Object.keys(o.plan).map(Number).sort((a, b) => a - b);
    const plan = Object.fromEntries(issues.map((n) => [n, { launches: o.plan[n] }])) as unknown as Record<number, AgentPlan>;
    const w = await World.open({ issues: issues.map(() => ({})), plan, ...(o.plant ? { plant: o.plant } : {}) });
    installQuietAgent(w);
    writeFileSync(join(w.bin, 'ps'), readFileSync(fixture('ps.sh'), 'utf8').replace('__UNREADABLE__', join(w.tmp, 'ps-unreadable')), { mode: 0o755 });
    const account = `${JSON.stringify({ oauthAccount: { accountUuid: ACCOUNT, emailAddress: 'dh6363@example.invalid' }, projects: {} }, null, 2)}\n`;
    mkdirSync(join(w.home, '.claude'), { recursive: true });
    for (const file of ['.claude.json', '.claude/.claude.json']) writeFileSync(join(w.home, file), account);
    const env = w.env();
    const clock = String(Date.now());
    w.env = () => ({
      ...env, DEEP_HUB_TEST_CLOCK: clock, DEEP_HUB_TEST_CLOCK_STEPS: '1',
      ...(o.probe ? {
        NODE_OPTIONS: `--import ${pathToFileURL(fixture('pass-probe.mjs')).href}`,
        PASS_PROBE_WORK: pathToFileURL(join(REPO, 'packages/hub/dist/work.js')).href, PASS_PROBE_OUT: join(w.tmp, 'passes.jsonl'),
      } : {}),
    });
    await w.restartHub();
    const r = new Run(w);
    await r.clock(0);
    if (o.window !== undefined) await control(w.hub, 'windows.report', { agent: 'claude-code', account: ACCOUNT, rate_limits: { five_hour: { used_percentage: o.window, resets_at: Math.floor((r.now + 3 * HOUR) / 1000) } } });
    const asked = await w.run(`work through ${issues.map((n) => `#${n}`).join(', ')} with Claude Code, ${o.atOnce} at a time`);
    expect(asked.code, `deep work raises the run's one approval: ${shown(asked)}`).toBe(0);
    r.approval = (await w.approve(asked)).ask;
    return r;
  }

  async clock(ms: number): Promise<number> {
    this.now = Number((await control(this.w.hub, 'test.clock', { advance_ms: ms })).now);
    return this.now;
  }
  async read(): Promise<Ev[]> {
    for (;;) {
      const page = await control(this.w.hub, 'events.read', { after: this.position, limit: 1000 });
      const events = (typeof page.events === 'string' ? JSON.parse(page.events) : page.events) as Ev[];
      if (!events.length) return this.events;
      this.events.push(...events);
      this.position = events.at(-1)!.log_pos;
      this.slept = this.events.filter((e) => e.kind === 'machine.slept').reduce((ms, e) => ms + Number(e.data.slept_ms), 0);
    }
  }
  async event(what: string, found: (e: Ev) => boolean): Promise<Ev> {
    const e = await waitUntil(async () => (await this.read()).find(found), 2 * MIN, 250);
    must(e !== undefined, `BLOCKED: the record never held ${what}`);
    return e;
  }

  async awake(ms: number, done: () => boolean = () => false, step = STEP): Promise<number> {
    const from = await this.clock(0);
    await this.read();
    const sleptBefore = this.slept;
    for (;;) {
      const passed = this.now - from - (this.slept - sleptBefore);
      if (passed >= ms || done()) return passed;
      const sleptAtStep = this.slept;
      const stepped = performance.now();
      await this.clock(step);
      await waitUntil(async () => { await this.read(); return performance.now() - stepped >= this.pace; }, MIN, 100);
      if (this.slept > sleptAtStep) this.pace = Math.min(this.pace * 1.25, 5 * LOOK);
    }
  }

  launch(n: number, attempt: number): QuietLaunch | undefined { return this.w.on(n).find((l) => l.launch === attempt); }
  async quiet(n: number, attempt = 1): Promise<QuietLaunch> {
    const l = await waitUntil(() => { const seen = this.launch(n, attempt); return seen?.hanging ? seen : undefined; }, STARTS, 500);
    must(l !== undefined, `the run starts #${n}'s attempt ${attempt}, which goes quiet: ${this.attempts(n)}`);
    return l;
  }
  ended(n: number): Ev[] { return this.events.filter((e) => e.kind === 'work.attempt' && e.data.issue === n && e.data.step === 'ended'); }
  attempts(n: number): string {
    const starts = this.w.on(n).map((l) => `attempt ${l.launch} pid ${l.pid} ${alive(l.pid) ? 'live' : 'gone'}`);
    return `#${n}: ${[...starts, ...this.ended(n).map((e) => `attempt ${e.data.attempt} ended ${JSON.stringify(e.data.cause)}: ${JSON.stringify(e.data.verdict)}`)].join('; ') || 'never started'}`;
  }
  async row(n: number): Promise<string> {
    const { ran, rows } = await this.w.show();
    return rows.get(n)?.text ?? `no row for #${n}: ${shown(ran)}`;
  }
  processListUnreadable(): void { writeFileSync(join(this.w.tmp, 'ps-unreadable'), ''); }
  passes(): { at: number; ms: number; readForge: boolean }[] {
    const path = join(this.w.tmp, 'passes.jsonl');
    if (!existsSync(path)) return [];
    return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { at: number; ms: number; readForge: boolean });
  }
}

export async function endsAsStuck(r: Run, n: number, attempt: number): Promise<QuietLaunch> {
  const l = await r.quiet(n, attempt);
  const from = await r.clock(0);
  const silent = await r.awake(PAST_LIMIT, () => r.ended(n).length >= attempt);
  const end = r.ended(n)[attempt - 1];
  must(end !== undefined, `#${n}'s attempt ${attempt} (pid ${l.pid}) holds its slot: silent for ${minutes(silent)} in its open call "${l.call!.command}", which used no processor time, and nothing ended it`);
  const slept = r.events.filter((e) => e.kind === 'machine.slept' && Number(e.data.to) > from && Number(e.data.to) <= end.ts).reduce((ms, e) => ms + Number(e.data.slept_ms), 0);
  must(end.ts - from - slept >= LIMIT - MIN, `#${n}'s attempt ${attempt} was ended after ${minutes(end.ts - from - slept)} of silence, before its 30 min: ${r.attempts(n)}`);
  must(end.data.cause === 'stalled', `#${n}'s attempt ${attempt} ends as stalled: ${r.attempts(n)}`);
  must(/\d{1,2}:\d{2}/.test(String(end.data.verdict)), `#${n}'s attempt ${attempt} says since when nothing moved: ${r.attempts(n)}`);
  must(String(end.data.verdict).includes('Bash') || String(end.data.verdict).includes(l.call!.command), `#${n}'s attempt ${attempt} says which call was open, Bash "${l.call!.command}": ${r.attempts(n)}`);
  const left = await waitUntil(() => !alive(l.pid) && !alive(l.call!.pid!), MIN, 250);
  must(left === true, `#${n}'s attempt ${attempt} was stopped: its agent ${l.pid} is ${alive(l.pid) ? 'live' : 'gone'} and its call's process ${l.call!.pid} is ${alive(l.call!.pid!) ? 'live' : 'gone'}`);
  return l;
}

export function notStopped(r: Run, n: number, l: QuietLaunch, silent: number, why: string): void {
  must(r.ended(n).length === 0 && alive(l.pid), `#${n}'s attempt 1 was stopped after ${minutes(silent)} of silence, ${why}: ${r.attempts(n)}`);
}

export function queue(): <T>(job: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(job: () => Promise<T>): Promise<T> => {
    const next = last.then(job);
    last = next.catch(() => undefined);
    return next;
  };
}
export function once<T>(job: () => Promise<T>): () => Promise<T> {
  let made: Promise<T> | undefined;
  return () => (made ??= job());
}
