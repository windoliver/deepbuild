// Test-side tools for the timing-hub group (README): one world per scenario, a hub run as `deep hub run` with the
// machine's load and idle cores read from files the test writes (DEEP_HUB_TEST_LOAD, DEEP_HUB_TEST_IDLE, the hub's own
// test readings in packages/hub/src/hub-shared.ts) and DEEP_HUB_TEST_CORES, a Claude Code session driven through
// deep-hook, and the record read back through the hub's socket. Nothing here stands in for the gate runner.
//
// The world, session and record parts are imported from tests/acceptance/29/h-d.ts (harness only). `startTimingHub` is
// that file's startHub with three more variables (same repo, same license).
import { execFileSync, spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BEHAVIOR, CLI, NODE, REPO, Session, allEvents, childEnv, control, expectTask, lockedFor, makeWorld, must, own, parseObject, req, settle, sleep, stopHub,
  type Draft, type Ev, type Hub, type Line, type World,
} from '../29/h-d.ts';

/** The drafted timing check, at its path under `.deepbuild/`. */
export const TIMING = '.deepbuild/checks/timing.sh';
/** The machine's core count, as the hub reads it here. */
export const CORES = 4;
/** The machine past its core count while other sessions load it: a 1-minute load of 9.5 on 4 cores, 0.2 cores idle (thousandths of a core). */
export const LOADED = { load: 9.5, idle: 200 };
/** The machine with the other sessions gone: well under its core count, 4 cores idle. */
export const QUIET = { load: 0.5, idle: 4000 };
/** How long the machine stays loaded after the first run is set aside, so a rerun that doesn't wait for it shows. */
export const LOADED_FOR_MS = 3000;

/**
 * The timing check's bytes: one `node -e` line (a drafted check is a shell line around its tool, and the gate's mask
 * rule reads more than one command as a mask). On the base (src/auth.ts without `rejectsExpired`) it is under its
 * budget and passes, so a check for unchanged behavior is never inherited; on the change, its n-th run in the claim's
 * checkout ends as the n-th entry of `plan` (f fails, p passes, the last repeating), printing `timing run <n>: <fail|pass>`.
 */
export function timingCheck(plan: string[]): string {
  const js = "((fs,f,plan)=>((base,n)=>(base?0:fs.writeFileSync(f,String(n)),console.log(base?'timing: the base is under its budget':'timing run '+n+': '+(plan[Math.min(n,plan.length)-1]==='p'?'pass':'fail')),process.exit(base?0:plan[Math.min(n,plan.length)-1]==='p'?0:1)))(!fs.readFileSync('src/auth.ts','utf8').includes('rejectsExpired'),(fs.existsSync(f)?Number(fs.readFileSync(f,'utf8')):0)+1))(require('fs'),'.timing-runs','PLAN'.split(' '))";
  return `#!/bin/sh\n# Drafted timing check: the token check stays under its time budget.\nnode -e "${js.replace('PLAN', plan.join(' '))}"\n`;
}

/** The definition handed for the prompt: one requirement, its check the timing check, declared a timing check. */
export function timingDraft(): Draft {
  const r1 = { ...req('R1', `${BEHAVIOR}: the token check stays under its time budget`, { check: TIMING, on_base: 'passes' }), timing: true };
  return { ask: BEHAVIOR, requirements: [r1], deliverables: ['src/auth.ts'], budget: null };
}

/** `deep hub run` as h-d's startHub starts it, with the load, idle and core readings the hub's test settings name. */
export async function startTimingHub(w: World, files: { load: string; idle: string }): Promise<Hub> {
  const env = childEnv(w.home, {
    DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DRAFTS: w.drafts, DEEP_HUB_TEST_WORK: w.work,
    DEEP_HUB_TEST_LOAD: files.load, DEEP_HUB_TEST_IDLE: files.idle, DEEP_HUB_TEST_CORES: String(CORES),
  });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  const ready = await Promise.race([
    new Promise<Line | undefined>((resolve) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) resolve(parseObject(out.split('\n')[0]!));
      });
    }),
    exit.then(() => undefined),
    sleep(120_000).then(() => undefined),
  ]);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), home: w.home, root: w.root, child, exit, readyAt: Date.now(), clock: undefined, plant: undefined, stderr: () => err };
}

const reading = (file: string, m: { load: number; idle: number }, which: 'load' | 'idle'): void => writeFileSync(file, `${m[which]}\n`);

/** What one scenario left in the record. */
export interface Seen {
  base: string;
  /** The timing check's runs on the claim's snapshot, in log order (run.started). */
  runs: Ev[];
  finished: Map<string, Ev>;
  underLoad: Ev[];
  /** The newest verdict.made judging the timing check, if any. */
  verdict: Ev | undefined;
  /** When the machine went quiet again (ms, the hub's clock is real time here). */
  quietAt: number;
  /** Each run's output, as `run.output` reads it from the record. */
  outputs: Map<string, string>;
  events: Ev[];
}

const verdictOf = (events: readonly Ev[]): Ev | undefined =>
  events.filter((e) => e.kind === 'verdict.made' && Array.isArray(e.data.requirements) && e.data.requirements.some((r: Line) => r.check === TIMING)).at(-1);
const runsOf = (events: readonly Ev[], base: string): Ev[] => {
  const seen = new Set<string>();
  return events.filter((e) => e.kind === 'run.started' && e.data.check === TIMING && e.data.commit !== base && !seen.has(String(e.data.run)) && seen.add(String(e.data.run)) !== undefined);
};

/**
 * One claim on a timing check whose runs on the change end as `plan` says: a session types the prompt, its definition
 * locks, the agent edits src/auth.ts and stops while other sessions load the machine past its core count; once the
 * record shows the first run set aside under load (or a verdict, on a runner that sets none aside) the machine stays
 * loaded LOADED_FOR_MS more and then goes quiet. Reads the record until every run started has finished and a verdict
 * made after the last of them judges the check (a pending verdict is never recorded), or `timeoutMs` passes, then once more after a short wait, so a runner that starts more runs shows.
 */
export async function timingClaim(plan: string[], timeoutMs = 150_000): Promise<Seen> {
  const w0 = makeWorld({ drafts: [timingDraft()] });
  writeFileSync(join(w0.repo, TIMING), timingCheck(plan), { mode: 0o755 });
  const gitIn = (args: string[]): string => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd: w0.repo, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: w0.tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
  gitIn(['add', '-A']);
  gitIn(['commit', '-q', '-m', 'the timing check']);
  const w: World = { ...w0, base: gitIn(['rev-parse', 'HEAD']) };
  const files = { load: join(w.tmp, 'load'), idle: join(w.tmp, 'idle') };
  reading(files.load, QUIET, 'load');
  reading(files.idle, QUIET, 'idle');
  const hub = await startTimingHub(w, files);
  try {
    const s = new Session(w);
    await s.start();
    await s.typed(BEHAVIOR);
    let events = await settle(hub, (ev) => ev.some((e) => e.kind === 'definition.locked'), 60_000);
    const ref = expectTask(events, s, BEHAVIOR, 'BLOCKED: setup:');
    must(lockedFor(events, ref).length > 0, `BLOCKED: setup: the definition handed for "${BEHAVIOR}" never locked`);
    await s.read('src/auth.ts');
    await s.edit('src/auth.ts', 'return token.exp > 0;', 'return token.exp * 1000 > Date.now(); // rejectsExpired');
    // Other sessions load the machine past its core count while the claim's first run goes.
    reading(files.load, LOADED, 'load');
    reading(files.idle, LOADED, 'idle');
    const stopped = s.stop('Done: expired tokens are rejected.');
    await settle(hub, (ev) => ev.some((e) => e.kind === 'run.under_load') || verdictOf(ev) !== undefined, 90_000);
    await sleep(LOADED_FOR_MS);
    reading(files.load, QUIET, 'load');
    reading(files.idle, QUIET, 'idle');
    const quietAt = Date.now();
    await stopped;
    const done = (ev: Ev[]): boolean => {
      const runs = runsOf(ev, w.base);
      const ended = runs.filter((r) => ev.some((e) => e.kind === 'run.finished' && e.subject === r.data.run));
      return ended.length > 0 && ended.length === runs.length && verdictOf(ev) !== undefined && verdictOf(ev)!.log_pos > Math.max(...ended.map((r) => ev.find((e) => e.kind === 'run.finished' && e.subject === r.data.run)!.log_pos));
    };
    await settle(hub, done, timeoutMs);
    await sleep(3000);
    events = await allEvents(hub);
    const runs = runsOf(events, w.base);
    const finished = new Map(runs.flatMap((r) => { const f = events.find((e) => e.kind === 'run.finished' && e.subject === r.data.run); return f ? [[String(r.data.run), f] as const] : []; }));
    const outputs = new Map<string, string>();
    for (const r of runs) {
      if (!finished.has(String(r.data.run))) continue;
      const o = await control(hub, 'run.output', { run: r.data.run, from: 0 }).catch((error: unknown) => ({ text: '', error: String(error) }));
      outputs.set(String(r.data.run), Buffer.from(String(o.text ?? ''), 'base64').toString('utf8'));
    }
    return { base: w.base, runs, finished, underLoad: events.filter((e) => e.kind === 'run.under_load'), verdict: verdictOf(events), quietAt, outputs, events };
  } finally {
    await stopHub(hub);
  }
}

/** A run's handle. */
export const handle = (r: Ev): string => String(r.data.run);
/** Every requirement of the verdict that the timing check judges, with its counted runs. */
export const counted = (v: Ev | undefined): string[] => (v?.data.requirements as Line[] | undefined)?.filter((r) => r.check === TIMING).flatMap((r) => (r.runs?.counted ?? []) as string[]) ?? [];
/** The record as one line per run, for failure messages. */
export const shownRuns = (s: Seen): string => s.runs.map((r, i) => `#${i + 1} ${handle(r)} started ${r.ts} ${s.finished.get(handle(r))?.data.outcome ?? 'unfinished'}${s.underLoad.some((u) => u.data.run === handle(r)) ? ' under load' : ''}`).join('; ') || 'no run of the timing check';
