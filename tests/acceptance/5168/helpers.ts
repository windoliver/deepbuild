import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openRecord, ulid, type EventInput } from '../../../packages/record/src/index.ts';
import { control, REPO, stopHub, type Ev } from '../29/h-d.ts';
import { checkFile, issueOf, MIN, must, requirement, SHOP, shown, waitUntil, World, type Line, type Ran } from '../1332/helpers.ts';

export { MIN, must, shown, waitUntil, World };
export type { Ev, Line, Ran };
export const SECOND = 1000;
export const BOUND = 5 * MIN;
export const WAITED = 6 * MIN;
export const SLOT_WAIT = 'a check slot';
export const PLANT = 'starts-past-check-queue';

export const AC = {
  1: 'AC1 #5168.85241b4a', 2: 'AC2 #5168.77029cf1', 3: 'AC3 #5168.a1016a4e', 4: 'AC4 #5168.74a7bb64', 5: 'AC5 #5168.bb1f3993',
} as const;
export const CRITERION = {
  1: "With the bound at 5 min and a planted claim that has waited 6 min, a pass of the work run starts no attempt and records the state word naming the queue. Once that claim's checks end, the next pass starts one",
  2: 'A planted work run that starts an attempt past the bound fails, naming the claim and its age',
  3: "For a fixture work run of 4 attempts, the reading gives each attempt's held time and working time from the record, with no model call",
  4: "A claim whose checks all carry adds nothing to the queue's age",
  5: 'Budgets, on the reference Mac in the local preflight, compared with the merge base: reading the queue for 200 open claims takes under 20 ms',
} as const;
export const named = (n: keyof typeof AC): string => `${AC[n]} ${CRITERION[n]}`;

export function blocked(message: string): never {
  throw Error(`BLOCKED: ${message}`);
}
export const minutes = (ms: number): string => `${Math.floor(ms / MIN)} min`;

export interface Task { claims?: { file: string; line: string; check: number }; runsOn?: string }
const DISPATCH = "else if (log.behavior === 'taste') await taste();";
const playsClaims = (program: string): string => {
  if (!program.includes(DISPATCH)) blocked(`#1332's played agent no longer dispatches at "${DISPATCH}"`);
  const module = JSON.stringify(new URL('./fixtures/claims.mjs', import.meta.url).href);
  return program.replace(DISPATCH, `${DISPATCH}\nelse if (log.behavior === 'claims') await (await import(${module})).claims({ ...mine.claims, issue: log.issue, dir: DIR, writeFile, bash, stop, step });`);
};
const builtOrBlocked = (): void => {
  const evidence = join(REPO, 'target/debug/deep-evidence');
  if (!existsSync(evidence)) blocked(`deep-evidence (cargo build --locked -p deep-evidence) is not built at ${evidence}`);
};

export async function openWorld(tasks: Task[], plant?: string): Promise<World> {
  builtOrBlocked();
  const w = await World.open({
    issues: tasks.map((t, i) => ({
      ...(t.runsOn ? { runsOn: t.runsOn } : {}),
      requirements: [requirement('R1', `the shop does ${100 + i}`, checkFile(t.claims?.check ?? 100 + i), { depth: 'journey', expected_ms: 300 * SECOND })],
    })),
    plan: Object.fromEntries(tasks.map((t, i) => [100 + i, { launches: [t.claims ? 'claims' : 'gated'], ...(t.claims ? { claims: t.claims } : {}) } as { launches: ['gated'] }])),
    ...(plant ? { plant } : {}),
  });
  const claude = join(w.bin, 'claude');
  writeFileSync(claude, playsClaims(readFileSync(claude, 'utf8')), { mode: 0o755 });
  const config = join(w.root, 'config.json');
  writeFileSync(config, `${JSON.stringify({ ...(JSON.parse(readFileSync(config, 'utf8')) as Line), audit: { rate: 0, seed: 1 } }, null, 2)}\n`);
  const env = w.env();
  w.env = () => ({ ...env, DEEP_HUB_TEST_CORES: '4', DEEP_HUB_TEST_CLOCK_STEPS: '1', DEEP_HUB_TEST_RUN: '1' });
  await w.restartHub();
  return w;
}

export const passHubClock = async (w: World, ms: number): Promise<void> => {
  await control(w.hub, 'test.clock', { advance_ms: ms });
};

export async function takeEveryCheckSlot(w: World): Promise<() => void> {
  const dir = join(w.tmp, 'slots');
  mkdirSync(dir, { recursive: true });
  const free = join(dir, 'free');
  const runs: string[] = [];
  for (let i = 0; i < 2; i++) {
    const { run } = await control(w.hub, 'test.run', {
      check: 'holds-a-slot', claim: `claim:${ulid(Date.now())}`, commit: '0'.repeat(40), lane: 'fast', cwd: dir,
      argv: ['/bin/sh', '-c', `while [ ! -e '${free}' ]; do /bin/sleep 0.2; done`],
    }, 120_000);
    runs.push(String(run));
  }
  const events = await w.events();
  const ended = events.filter((e) => e.kind === 'run.finished' && runs.includes(String(e.data.run)));
  if (ended.length) blocked(`a run meant to hold a check slot ended at once: ${JSON.stringify(ended[0]!.data).slice(0, 600)}`);
  return () => writeFileSync(free, '');
}

export const sessionsOn = (events: readonly Ev[], issue: number): string[] => {
  const runs = events.filter((e) => e.kind === 'start.started' && e.data.issue === issue).map((e) => e.data.run);
  return events.filter((e) => e.kind === 'start.session' && runs.includes(e.data.run)).map((e) => String(e.data.session));
};
export const claimsOn = (events: readonly Ev[], issue: number): string[] => {
  const sessions = sessionsOn(events, issue);
  return events.filter((e) => e.kind === 'claim.made' && sessions.includes(String(e.session))).map((e) => `claim:${e.id}`);
};
export const placeOf = (events: readonly Ev[], claims: readonly string[]): Ev | undefined =>
  events.filter((e) => e.kind === 'check.held' && e.data.reason === SLOT_WAIT && claims.includes(String(e.data.claim))).at(-1);
export const verdictOf = (events: readonly Ev[], claims: readonly string[]): Ev | undefined =>
  events.filter((e) => e.kind === 'verdict.made' && claims.includes(String(e.data.claim))).at(-1);
export const startOf = (events: readonly Ev[], issue: number): Ev | undefined =>
  events.find((e) => e.kind === 'start.started' && e.data.issue === issue);

export async function runApproved(w: World, scope: string): Promise<{ ask: string; approval: Ev }> {
  const asked = await w.run(scope);
  must(asked.code === 0, `deep work "${scope}" raises the run's one approval and exits 0: ${shown(asked)}`);
  return w.approve(asked);
}
export async function agentOn(w: World, issue: number): Promise<void> {
  const going = await waitUntil(() => w.on(issue).some((l) => l.steps.some((s) => s.what === 'turn')), 5 * MIN);
  if (!going) blocked(`no played agent took a turn on #${issue} within 5 min: ${JSON.stringify(w.launches(true)).slice(0, 1200)}; the hub's stderr ends ${w.hub.stderr().slice(-800)}`);
  await waitUntil(async () => (await w.events()).filter((e) => e.kind === 'definition.locked').length >= w.launches().length, MIN);
}
export const modelCalls = (w: World): string[] =>
  w.launches(true).filter((l) => !l.refused || /print mode|subcommand (?:exec|e)$/.test(l.refused)).map((l) => `${l.agent} ${l.refused ?? l.prompt}`);
export const readsOfIssue = (w: World, issue: number, from: number): number =>
  w.forge.calls.slice(from).filter((c) => c.path === `/repos/${SHOP}/issues/${issue}`).length;
export function letsThisMacServe(w: World, issue: number): void {
  const held = w.forge.issues.get(issue)!;
  if (!/^Runs on: /m.test(held.body)) blocked(`#${issue}'s body holds no Runs on: line`);
  held.body = held.body.replace(/^Runs on: .*\n/m, '');
}

export interface Row { word: string; waits: string; text: string }
export const recordedRow = (events: readonly Ev[], issue: number): Row | undefined => {
  const last = events.filter((e) => issueOf(e.data ?? {}) === issue && typeof e.data.word === 'string').at(-1);
  return last && { word: String(last.data.word), waits: [last.data.waits_on, last.data.why].filter((x) => typeof x === 'string').join('; '), text: JSON.stringify(last.data) };
};
export const namesTheQueue = (row: Row | undefined): boolean =>
  row !== undefined && row.word.trim() !== '' && /\bchecks?\b/i.test(row.waits) && /\b(?:queues?|queued|waits?|waited|waiting)\b/i.test(row.waits);

export function boundsIn(value: unknown, path = ''): number[] {
  if (Array.isArray(value)) return value.flatMap((v) => boundsIn(v, path));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => boundsIn(v, `${path}.${k}`));
  const said = /check|queue|wait|bound/i.test(path) ? Number.parseFloat(String(value)) : NaN;
  return Number.isNaN(said) ? [] : [said, said * SECOND, said * MIN];
}

export interface Queue { claims: unknown; oldest_ms: unknown; claim: unknown }
export interface AttemptTimes { issue: number; attempt: number; held_ms: unknown; worked_ms: unknown }
export interface Page { text: string; row(issue: number): Row | undefined; queue: Queue | undefined; attempts: AttemptTimes[] }
export function pageOf(json: Line | null, ask: string): Page {
  const run = ((json?.runs ?? []) as Line[]).find((r) => r.ask === ask);
  const row = (issue: number): Row | undefined => {
    const r = ((run?.issues ?? []) as Line[]).find((x) => issueOf(x) === issue);
    return r && { word: String(r.word), waits: [r.waits_on, r.why].filter((x) => typeof x === 'string').join('; '), text: JSON.stringify(r) };
  };
  return { text: JSON.stringify(run ?? json).slice(0, 2500), row, queue: run?.queue as Queue | undefined, attempts: (run?.attempts ?? []) as AttemptTimes[] };
}
export async function page(w: World, ask: string): Promise<Page> {
  const { ran } = await w.show();
  must(ran.code === 0, `deep work show --json exits 0: ${shown(ran)}`);
  return pageOf(ran.json, ask);
}

export type Append = (session: string | null, kind: string, v: number, ts: number, data: Line, subject?: string, id?: string) => Promise<string>;
export async function writesTheRecord(w: World, fill: (append: Append) => Promise<void>): Promise<void> {
  await stopHub(w.hub);
  const record = await openRecord({ path: join(w.root, 'ledger.db'), now: Date.now });
  try {
    await fill(async (session, kind, v, ts, data, subject, id = ulid(ts)) => {
      const hook = ['session.start', 'user.ask', 'agent.stop'].includes(kind);
      await record.append({ writer: hook ? 'hook' : 'core', actor: 'you', scope: 'you', ...(session ? { session, agent: 'claude-code' } : {}) }, { v, id, kind, ts, ...(subject ? { subject } : {}), data } as EventInput);
      return id;
    });
  } finally {
    await record.close();
  }
  await w.restartHub();
}

const handle = (session: string): string => `session:${session.replaceAll('-', '')}`;
const USAGE = { covers: 'turn', model: 'claude-haiku-5-5', input: { value: 2, exact: true }, cached: { value: 0, exact: true }, output: { value: 1, exact: true }, context_fill: 0.1, cost: { usd: 0.0001, basis: 'estimated', rate_card: 'anthropic-2026-10' } };
export interface Stretch { worked: number; held: number }
export async function sessionWith(append: Append, session: string, at: number, stretches: readonly Stretch[]): Promise<number> {
  await append(session, 'session.start', 1, at, { agent: 'claude-code', worktree: '/work/shop', branch: 'main', thread: session });
  await append(session, 'user.ask', 2, at, { msg: 1, text: 'go on', tasks: [], from: 'person', disposition: 'handled' });
  let now = at;
  for (const [i, s] of stretches.entries()) {
    now += s.worked;
    const stop = await append(session, 'agent.stop', 5, now, { turn: i + 1, did_work: true, claim: true, cause: 'unknown', outcome: 'finished', usage: USAGE }, handle(session));
    now += s.held;
    await append(session, 'stop.held', 1, now, { session: handle(session), stop, claim: null, total: s.held, question: 0, slow: 0, fast: s.held, snapshot_start: 0, queue_wait: 0, code_changing: true, budget_cost: [] }, handle(session));
  }
  return now;
}
export async function attemptWith(append: Append, w: World, o: { ask: string; issue: number; attempt: number; at: number; stretches: readonly Stretch[] }): Promise<{ session: string; end: number }> {
  const session = randomUUID();
  const run = `run:${ulid(o.at)}`;
  const worktree = join(w.tmp, `worktree-${o.issue}`);
  const branch = `deep/${o.issue}-fixture`;
  await append(null, 'start.started', 1, o.at, {
    run, ask: o.ask, repo: w.checkout, issue: o.issue, agent: 'claude-code', version: '2.1.0', home: '~/.claude', mode: 'default', worktree, branch, base: '0'.repeat(40),
    sandbox: { sandboxed: true, walls: { writes: true, credentials: true, network: true } },
  }, run);
  await append(null, 'work.attempt', 2, o.at, { ask: o.ask, step: 'started', issue: o.issue, attempt: o.attempt, run, agent: 'claude-code', model: null, worktree, branch, reason: 'ready', cause: 'none', verdict: null }, o.ask);
  await append(null, 'start.session', 1, o.at, { run, session, agent: 'claude-code' }, run);
  const end = await sessionWith(append, session, o.at, o.stretches);
  await append(null, 'work.attempt', 2, end, { ask: o.ask, step: 'ended', issue: o.issue, attempt: o.attempt, run, agent: 'claude-code', model: null, worktree: null, branch: null, reason: null, cause: 'crashed or interrupted', verdict: 'its session ended before its change landed' }, o.ask);
  return { session, end };
}
export async function openClaim(append: Append, session: string, at: number, check: string): Promise<string> {
  const claim = `claim:${await append(session, 'claim.made', 1, at, { task_ref: `task:${ulid(at)}`, attempt: 1, commit: '0'.repeat(40), scope: 'session' })}`;
  await append(null, 'check.held', 1, at, { session: handle(session), claim, check, snapshot: '1'.repeat(40), held_at: at, reason: SLOT_WAIT, started_at: null, started_by: null, replaced_by: null }, claim);
  return claim;
}
export async function pausedRun(w: World, scope: string): Promise<string> {
  const asked = await w.run(scope);
  must(asked.code === 0, `deep work "${scope}" raises the run's one approval and exits 0: ${shown(asked)}`);
  const paused = await w.deep(['work', 'pause', '--repo', w.checkout, '--json']);
  if (paused.code !== 0) blocked(`deep work pause: ${shown(paused)}`);
  return (await w.approve(asked)).ask;
}
