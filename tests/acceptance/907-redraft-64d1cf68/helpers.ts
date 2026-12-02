import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect } from 'vitest';
import { ulidTime } from '../../../packages/record/src/ids.js';
import { openRecord, ulid, type Connection } from '../../../packages/record/src/index.ts';
import { draftFor, loadReading, makeWorld, NODE, req, type Line } from '../29/h-d.ts';
import {
  CART, CLI, Clock, cleanup as cleanup965, DEEP_HOOK, opened, Session, settle, startHub, stopHub, TASK, type Ev, type Hub, type World,
} from '../965/helpers.ts';

export { failureOf } from '../965/helpers.ts';

export const TAG = '#907.64d1cf68';
export const TYPECHECK = '.deepbuild/checks/typecheck.sh';
export const JOURNEYS = ['.deepbuild/checks/journey-checkout.sh', '.deepbuild/checks/journey-receipt.sh'] as const;
export const E2E = 'npm run e2e';
export const PLANT = 'fills-every-slot';

const SEEDED = 'claim:01K74G1Z3X5V7T9R1P3N5M7K9H';
const CORE: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const HOUR = 3_600_000;

const leftRunning = new Set<number>();
export async function cleanup(): Promise<void> {
  for (const pid of leftRunning) {
    for (const target of [-pid, pid]) try { process.kill(target, 'SIGKILL'); } catch { continue; }
  }
  leftRunning.clear();
  await cleanup965();
}

const gitIn = (cwd: string, ...args: string[]): string => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], {
  cwd, encoding: 'utf8', env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: dirname(cwd), GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' },
}).trim();

function writeCheck(repo: string, path: string, ms: number): void {
  const suite = path.replace(/\.sh$/, '.test.mjs');
  writeFileSync(join(repo, path), `#!/bin/sh\nnode --test ${suite}\n`);
  chmodSync(join(repo, path), 0o755);
  writeFileSync(join(repo, suite), `import { test } from 'node:test';\ntest('${path}', async () => { await new Promise((done) => setTimeout(done, ${ms})); });\n`);
}

async function seedCleanRuns(ledger: string, times: Record<string, number>): Promise<void> {
  const record = await openRecord({ path: ledger, now: Date.now });
  try {
    let t = Date.now() - 86_400_000;
    for (const [check, ms] of Object.entries(times)) {
      for (let i = 0; i < 5; i++) {
        t += ms + 60_000 + Math.floor(Math.random() * 1000);
        const run = `run:${ulid(t)}`;
        await record.append(CORE, { v: 1, id: ulid(t), kind: 'run.started', ts: t, subject: run, data: { run, check, claim: SEEDED, commit: 'a'.repeat(40) } });
        await record.append(CORE, {
          v: 1, id: ulid(t + ms), kind: 'run.finished', ts: t + ms, subject: run,
          data: { run, outcome: 'passed', tests_run: 1, passed: 1, runs: 1, evidence: [], check, assertion: null, expected: null, actual: null, step: null, points_to: null, findings: [], environment: 'test' },
        });
      }
    }
  } finally {
    await record.close();
  }
}

export async function cartWorldWithTypecheckAndTwoJourneys(): Promise<World> {
  const requirements = [
    req('R1', 'the cart module typechecks', { check: TYPECHECK, on_base: 'passes', depth: 'unit' }),
    req('R2', 'checkout shows the rounded total', { check: JOURNEYS[0], on_base: 'passes', depth: 'journey' }),
    req('R3', 'the receipt shows the rounded total', { check: JOURNEYS[1], on_base: 'passes', depth: 'journey' }),
  ];
  const w = makeWorld({ drafts: [draftFor(TASK, { requirements, deliverables: [CART] })] });
  writeFileSync(join(w.repo, CART), 'export function total(lines: number[]): number {\n  return lines.reduce((a, b) => a + b, 0);\n}\n');
  writeCheck(w.repo, TYPECHECK, 3000);
  for (const journey of JOURNEYS) writeCheck(w.repo, journey, HOUR);
  gitIn(w.repo, 'add', '-A');
  gitIn(w.repo, 'commit', '-qm', 'the cart, its typecheck and its two journeys');
  const base = gitIn(w.repo, 'rev-parse', 'HEAD');
  await seedCleanRuns(join(w.root, 'ledger.db'), { [TYPECHECK]: 3000, [JOURNEYS[0]]: 300_000, [JOURNEYS[1]]: 300_000 });
  return { ...w, base };
}

function requireBuilt(): void {
  for (const [what, path] of [['the deep CLI (npm run build --workspaces)', CLI], ['deep-hook (cargo build --locked -p deep-hook)', DEEP_HOOK]] as const) {
    if (!existsSync(path)) throw Error(`BLOCKED: ${what} is not built at ${path}`);
  }
}

const claimsOf = (events: readonly Ev[], s: Session): string[] => events.filter((e) => e.kind === 'claim.made' && e.session === s.id && typeof e.data.hash === 'string').map((e) => `claim:${e.id}`);
const runsOfCheck = (events: readonly Ev[], s: Session, check: string): Ev[] => {
  const claims = claimsOf(events, s);
  return events.filter((e) => e.kind === 'run.started' && e.data.check === check && claims.includes(String(e.data.claim)));
};
const heldOfCheck = (events: readonly Ev[], s: Session, check: string): Line[] => {
  const claims = claimsOf(events, s);
  return events.filter((e) => e.kind === 'check.held' && e.data.check === check && claims.includes(String(e.data.claim))).map((e) => e.data);
};
const shownHeld = (held: readonly Line[]): string => held.map((h) => `held at ${h.held_at} for ${JSON.stringify(h.reason)}, started ${h.started_at === null ? 'never' : `at ${h.started_at} by ${h.started_by}`}`).join('; ') || 'no held place';
const journeyState = (events: readonly Ev[], s: Session, journey: string): 'running' | 'waiting for a slot' | undefined => {
  if (runsOfCheck(events, s, journey).length) return 'running';
  return heldOfCheck(events, s, journey).length ? 'waiting for a slot' : undefined;
};
const shownJourneys = (events: readonly Ev[], s: Session): string => JOURNEYS.map((j) => `${j} ${journeyState(events, s, j) ?? 'not in the slow lane'}`).join('; ');

async function twoJourneysInTheSlowLane(hub: Hub, s: Session): Promise<Ev[]> {
  const inLane = (e: readonly Ev[]) => JOURNEYS.every((j) => journeyState(e, s, j) !== undefined) && JOURNEYS.some((j) => journeyState(e, s, j) === 'running');
  const events = await settle(hub, inLane, 180_000);
  if (!inLane(events)) throw Error(`BLOCKED: the first session's green stop did not put both slow journeys in the slow lane, one of them running, within 180 s: ${shownJourneys(events, s)}`);
  return settle(hub, (e) => JOURNEYS.every((j) => journeyState(e, s, j) === 'running'), 5000);
}

interface E2eRun { out: string; marker: string; group: number }
const agentOf = (s: Session): { send(command: Line, o?: { pid?: boolean }): Promise<Line> } => (s as unknown as { agent: { send(command: Line, o?: { pid?: boolean }): Promise<Line> } }).agent;
const quoted = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;
const read = (path: string): string => (existsSync(path) ? readFileSync(path, 'utf8') : '');
const e2eStarted = (e2e: E2eRun): boolean => existsSync(e2e.marker);

async function agentRunsE2eUnderDeepLease(w: World, hub: Hub, s: Session): Promise<E2eRun> {
  const script = join(w.tmp, 'e2e.sh');
  const e2e = { out: join(w.tmp, 'e2e.out'), marker: join(w.tmp, 'e2e.pid'), group: 0 };
  writeFileSync(script, `#!/bin/sh\necho $$ > ${quoted(e2e.marker)}\nexec sleep 7200\n`);
  chmodSync(script, 0o755);
  const r = await agentOf(s).send({ op: 'background', command: `exec ${quoted(NODE)} ${quoted(CLI)} lease -- /bin/sh ${quoted(script)} > ${quoted(e2e.out)} 2>&1`, cwd: w.repo }, { pid: true });
  e2e.group = Number(r.pid);
  leftRunning.add(e2e.group);
  const asked = () => /deep lease: waiting/.test(read(e2e.out)) || e2eStarted(e2e);
  await settle(hub, asked, 60_000);
  if (e2eStarted(e2e)) leftRunning.add(Number(read(e2e.marker).trim()));
  if (!asked()) throw Error(`BLOCKED: the agent's \`deep lease -- ${E2E}\` neither waited for a lease nor started within 60 s; it printed ${JSON.stringify(read(e2e.out).slice(-800))}`);
  return e2e;
}

export async function typecheckAtAStopBesideSlowWork(plant?: string): Promise<void> {
  requireBuilt();
  const w = await cartWorldWithTypecheckAndTwoJourneys();
  const hub = await startHub(w, plant);
  try {
    const clock = new Clock(hub);
    const journeys = new Session(w, clock);
    const stopper = new Session(w, clock);
    const agent = new Session(w, clock);
    await Promise.all([journeys, stopper, agent].map((s) => s.start()));
    await journeys.typed(TASK);
    await stopper.typed(TASK);
    await opened(hub, journeys);
    await opened(hub, stopper);
    await journeys.editCart(1);
    await journeys.stop('The cart rounds each line to cents.');
    const before = await twoJourneysInTheSlowLane(hub, journeys);
    const e2e = await agentRunsE2eUnderDeepLease(w, hub, agent);
    const e2eRanBeforeTheStop = e2eStarted(e2e);
    const e2eSaid = read(e2e.out).trim().split('\n').at(-1) ?? '';
    await stopper.editCart(2);
    const seen = await stopper.stop('The receipt rounds each line to cents too.');
    const events = await settle(hub, (e) => runsOfCheck(e, stopper, TYPECHECK).length > 0, 20_000);
    if (e2eStarted(e2e)) leftRunning.add(Number(read(e2e.marker).trim()));
    const stopEvent = events.filter((e) => e.kind === 'agent.stop' && e.session === stopper.id).at(-1);
    if (!stopEvent) throw Error(`BLOCKED: the second session's Stop hook left no agent.stop in the record; deep-hook ended ${seen.ran.code} with ${JSON.stringify(seen.ran.stderr.slice(0, 400))}`);
    if (!claimsOf(events, stopper).length) throw Error(`BLOCKED: the second session's stop made no claim on its task; its reply was ${JSON.stringify(seen.ran.stdout.slice(0, 400))}`);
    const stopAt = ulidTime(stopEvent.id);
    const run = runsOfCheck(events, stopper, TYPECHECK)[0];
    const startedAfterStop = run ? run.ts - stopAt : undefined;
    const lane = run ? String(run.data.lane) : 'slow';
    const held = shownHeld(heldOfCheck(events, stopper, TYPECHECK));
    console.log(`${TAG}${plant ? ` DEEP_HUB_PLANT=${plant}` : ''}: before the stop ${shownJourneys(before, journeys)}; the agent's ${E2E} ${e2eRanBeforeTheStop ? 'was running' : `was waiting (${JSON.stringify(e2eSaid)})`}; the stop's line ${JSON.stringify(seen.line)}; ${TYPECHECK} ${run ? `started in the ${lane} lane ${startedAfterStop} ms after the stop` : 'never started in the 20 s after the stop'} (${held}); ${loadReading()}`);
    expect(run, `the stop's 3 s typecheck ${TYPECHECK} must be admitted to the fast lane and start within 1 s of the stop; it never started in the 20 s after the stop, so the pool sent it to the slow lane behind ${shownJourneys(events, journeys)} (${held})`).toBeDefined();
    expect(lane, `the stop's 3 s typecheck ${TYPECHECK} ran in the ${lane} lane; it must be admitted to the fast lane while two slow journeys and the agent's ${E2E} want slots`).toBe('fast');
    expect(startedAfterStop, `the stop's 3 s typecheck ${TYPECHECK} started ${startedAfterStop} ms after the stop; it must start within 1 s, on the slot slow runs and agents' commands never take (${held})`).toBeLessThanOrEqual(1000);
    expect(e2eRanBeforeTheStop, `the agent's \`deep lease -- ${E2E}\` must still wait for its cpu.slot lease at the stop, since slow work holds at most one of the two check slots; it was running`).toBe(false);
  } finally {
    await stopHub(hub);
  }
}
