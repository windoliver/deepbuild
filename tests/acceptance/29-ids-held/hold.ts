import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GateRunner, type ClaimCheck, type GateOptions } from '../../../packages/hub/src/gate-runner.ts';
import { StopReply } from '../../../packages/hub/src/stop-reply.ts';
import { ulid } from '../../../packages/record/src/ids.js';

export const T0 = Date.UTC(2026, 9, 1, 12, 0, 0);
export const S = 1000;
const sha = (s: string): string => createHash('sha256').update(s).digest('hex');
const EMPTY = sha('');

export interface Split { total: number; question: number; slow: number; fast: number; snapshot_start: number; queue_wait: number }
export interface Scripted {
  check: string; depth?: 'unit' | 'journey'; ms: number;
  ends?: 'passed' | 'failed';
  slotFreeAt?: number;
}
export interface Scenario {
  name: string;
  agent: 'claude-code' | 'codex';
  checkoutAt: number;
  checks: Scripted[];
  slots?: number;
  questionHolds?: boolean;
}
export interface Held { split: Split; stop: string; event: Record<string, unknown> | undefined; events: { kind: string; data: Record<string, unknown> }[] }

const made: string[] = [];
export function cleanup(): void {
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
}
function repo(): { dir: string; base: string } {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh29held-')));
  made.push(dir);
  const env = { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: dir, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' };
  const git = (...args: string[]) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, env, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeFileSync(join(dir, 'src', 'cart.ts'), 'export const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  writeFileSync(join(dir, 'src', 'cart.ts'), 'export const total = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;\n');
  return { dir, base: git('rev-parse', 'HEAD') };
}

export async function holdStop(sc: Scenario): Promise<Held> {
  const { dir: cwd, base } = repo();
  const checkoutDir = realpathSync(mkdtempSync(join(tmpdir(), 'dh29held-co-')));
  made.push(checkoutDir);
  let now = T0;
  const clock = () => now;
  const stopAt = T0;
  const at = (ms: number) => { now = Math.max(now, stopAt + ms); };
  const events: { kind: string; data: Record<string, unknown> }[] = [];
  let seen: (e: { kind: string; data: Record<string, unknown> }) => void = () => undefined;
  const heldEvents: { kind: string; data: Record<string, unknown> }[] = [];
  const runs = new Map<string, { s: Scripted; startedAt: number }>();
  const byName = new Map(sc.checks.map((c) => [c.check, c]));
  let gate!: GateRunner;
  let n = 0;
  const snapshotCommit = sha(`snapshot ${sc.name}`).slice(0, 40);
  const options: GateOptions = {
    raw: async () => [],
    now: clock,
    append: async (_c, input) => {
      const e = { kind: String((input as { kind: string }).kind), data: (input as { data: Record<string, unknown> }).data };
      events.push(e);
      if (e.kind === 'stop.held') { heldEvents.push(e); seen(e); }
    },
    core: { writer: 'core', actor: 'deepbuild', scope: 'core' } as unknown as GateOptions['core'],
    start: async (r) => {
      const s = byName.get(r.check);
      if (!s) throw Error(`no scripted check ${r.check}`);
      if (s.slotFreeAt !== undefined) at(s.slotFreeAt);
      const run = `run:${ulid(now + ++n)}`;
      runs.set(run, { s, startedAt: now });
      return run;
    },
    ended: async (run) => {
      const r = runs.get(run);
      if (!r) return 'missing';
      now = Math.max(now, r.startedAt + r.s.ms);
      const failed = r.s.ends === 'failed';
      const out = failed ? `${r.s.check} failed: expected 18.01, got 18.00` : `${r.s.check} passed`;
      gate.recorded(run, {
        run, outcome: failed ? 'failed' : 'passed', testsRun: 1,
        failures: failed ? [{ test: r.s.check, file: 'src/cart.ts', line: 1, stack: null, assertion: true, message: out }] : [],
        evidence: [sha(out)], read: ['src/cart.ts'], mask: null, exit: { code: failed ? 1 : 0, signal: null, cause: 'exit' },
        output: { stdout: out, stderr: '', sha256: { stdout: sha(out), stderr: EMPTY } }, attempts: [], seeded: [], contract: null,
      } as never);
      return failed ? 'failed' : 'passed';
    },
    slots: () => ({ free: sc.slots ?? 2 }),
    budget_ms: 10_000,
    hold_ms: 60_000,
    checkouts: () => ({
      budget: () => ({ since: now }),
      snapshot: async () => ({ commit: snapshotCommit, wrote: true, tree: sha(`tree ${sc.name}`).slice(0, 40) }),
      checkout: async (r: { commit: string }) => { at(sc.checkoutAt); return { dir: checkoutDir, commit: r.commit }; },
      ended: async () => undefined,
    }) as unknown as ReturnType<GateOptions['checkouts']>,
    invalid: async () => undefined,
    stopping: () => false,
    stoodIn: async () => undefined,
  };
  gate = new GateRunner(options);

  const session = 'S29HELD' + sc.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
  const claim = `claim:${ulid(T0)}`;
  const req = 'req:01K74G0A1B2C3D4E5F6G7H8J9K#R1';
  const checks: ClaimCheck[] = sc.checks.map((c) => ({
    check: c.check, approved: null, command: `sh .deepbuild/checks/${c.check.replace(/[^a-z]/g, '')}.sh`, covers: [req], depth: c.depth ?? 'unit',
    on_base: 'passes', asserts: [], expected_ms: c.ms, ...(c.depth === 'journey' ? { deadline_ms: c.ms } : {}), source: 'definition',
  }));
  let lane: ReturnType<GateRunner['stop']> | undefined;
  const live = { claim, olderClaims: [] as string[] };
  const failing = new Set(sc.checks.filter((c) => c.ends === 'failed').map((c) => c.check));
  const judging = {
    judging: async () => {
      lane = gate.stop({ session, claim, task: 'task:01K74FX2B4D6F8H0K2M4P6R8T0', cwd, base, requirements: [{ req, depth: 'unit', oracle: 'code', on_base: 'passes' }] as never, checks, stopAt, definition: 'locked' });
      return live;
    },
    laneOf: async () => {
      const l = await lane!;
      const back = l.fast.filter((c) => failing.has(c));
      return { ...l, unjudged: [], ...(back.length ? { sendBack: `DeepBuild sent this claim back: ${back.map((c) => `${c} FAIL`).join('; ')}.` } : {}) };
    },
    lanes: new Map(), late: { delete: () => undefined, follow: async () => undefined, has: () => false }, verdictWrites: new Map(), claimRequirements: new Map(),
    requirementsOf: async () => [], completion: async () => undefined, prDelivery: async () => undefined, noWorkOnce: async () => false,
    stallGate: async (_m: unknown, _c: string, back: string | undefined) => (sc.questionHolds ? undefined : back),
    sizedAt: async () => undefined, idleOrResumed: async () => undefined, questionHolds: async () => sc.questionHolds === true,
    slowStop: async (_m: unknown, _r: unknown, c: string, held: number, turnEnds: () => Promise<void>) => { await turnEnds(); await gate.slowEnded(c, held); return undefined; },
    provisionalCarried: async () => undefined, smallestOf: async () => undefined, stopHold: async () => undefined, stillNeeded: async () => undefined,
    judgedLine: async () => 'PASS', heldLine: async (_s: string, line: string) => line,
  };
  const reply = new StopReply({
    settings: {},
    services: {
      holds: { planted: () => undefined, record: async () => undefined, offers: new Map() },
      questions: { atStop: async () => ({ proceeds: [], back: [], followUps: [], noHold: false }), ruledBack: async () => [] },
      now: clock, gate,
    },
    events: { appendReading: async () => undefined },
    kernel: { blocked: undefined },
    schedule: { queue: <T>(work: () => Promise<T>) => work(), askingSoon: () => undefined, abandoned: new Set<string>() },
    delivery: () => ({ deliver: async () => undefined, handed: new Map(), offer: () => undefined, unwoken: async () => undefined, answers: { waitingFor: async () => [] }, cap: () => 3 }),
    judging: () => judging,
    state: () => ({ live: new Map() }),
  } as unknown as ConstructorParameters<typeof StopReply>[0]);

  const stop = ulid(stopAt);
  const meta = { id: stop, agent: sc.agent, event: 'Stop', session, cwd, transcript: join(cwd, 't.jsonl'), pid: process.pid, ppid: process.ppid, matched: [], fields: { last_assistant_message: 'Done.' } };
  const routes = { cwd, shown: new Set<string>(), covered: false, holding: 0, busy: 0, ended: 0, continued: 0, capped: false, sendBacks: [], later: [] };
  await reply.stopReply(meta as never, Date.now() + 60_000, routes as never, () => 0);
  const mine = (e: { data: Record<string, unknown> }) => e.data.stop === stop;
  let timer: NodeJS.Timeout | undefined;
  const event = heldEvents.find(mine) ?? await Promise.race([
    new Promise<{ kind: string; data: Record<string, unknown> }>((done) => { seen = (e) => { if (mine(e)) done(e); }; }),
    new Promise<undefined>((done) => { timer = setTimeout(() => done(undefined), 10_000); }), // deadline: a stop.held that never comes fails the test instead of hanging it
  ]);
  clearTimeout(timer);
  const num = (k: string) => (typeof event?.data[k] === 'number' ? (event.data[k] as number) : NaN);
  const split: Split = { total: num('total'), question: num('question'), slow: num('slow'), fast: num('fast'), snapshot_start: num('snapshot_start'), queue_wait: num('queue_wait') };
  return { split, stop, event: event?.data, events };
}
