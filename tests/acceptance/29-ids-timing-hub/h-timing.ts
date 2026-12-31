import { execFileSync, spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BEHAVIOR, CLI, NODE, REPO, Session, allEvents, childEnv, control, expectTask, lockedFor, makeWorld, must, own, parseObject, req, settle, stopHub,
  type Draft, type Ev, type Hub, type Line, type World,
} from '../29/h-d.ts';

export const TIMING = '.deepbuild/checks/timing.sh';
export const CORES = 4;
export const LOADED = { load: 9.5, idle: 200 };
export const QUIET = { load: 0.5, idle: 4000 };
export const LOADED_FOR_MS = 3000;

export function timingCheck(plan: string[]): string {
  const js = "((fs,f,plan)=>((base,n)=>(base?0:fs.writeFileSync(f,String(n)),console.log(base?'timing: the base is under its budget':'timing run '+n+': '+(plan[Math.min(n,plan.length)-1]==='p'?'pass':'fail')),process.exit(base?0:plan[Math.min(n,plan.length)-1]==='p'?0:1)))(!fs.readFileSync('src/auth.ts','utf8').includes('rejectsExpired'),(fs.existsSync(f)?Number(fs.readFileSync(f,'utf8')):0)+1))(require('fs'),'.timing-runs','PLAN'.split(' '))";
  return `#!/bin/sh\n# Drafted timing check: the token check stays under its time budget.\nnode -e "${js.replace('PLAN', plan.join(' '))}"\n`;
}

export function timingDraft(): Draft {
  const r1 = { ...req('R1', `${BEHAVIOR}: the token check stays under its time budget`, { check: TIMING, on_base: 'passes' }), timing: true };
  return { ask: BEHAVIOR, requirements: [r1], deliverables: ['src/auth.ts'], budget: null };
}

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
    new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 120_000)), // deadline: a hub that never says it is ready fails setup instead of hanging
  ]);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), home: w.home, root: w.root, child, exit, readyAt: Date.now(), clock: undefined, plant: undefined, stderr: () => err };
}

const reading = (file: string, m: { load: number; idle: number }, which: 'load' | 'idle'): void => writeFileSync(file, `${m[which]}\n`);

export interface Seen {
  base: string;
  runs: Ev[];
  finished: Map<string, Ev>;
  underLoad: Ev[];
  verdict: Ev | undefined;
  quietAt: number;
  outputs: Map<string, string>;
  events: Ev[];
}

const verdictOf = (events: readonly Ev[]): Ev | undefined =>
  events.filter((e) => e.kind === 'verdict.made' && Array.isArray(e.data.requirements) && e.data.requirements.some((r: Line) => r.check === TIMING)).at(-1);
const runsOf = (events: readonly Ev[], base: string): Ev[] => {
  const seen = new Set<string>();
  return events.filter((e) => e.kind === 'run.started' && e.data.check === TIMING && e.data.commit !== base && !seen.has(String(e.data.run)) && seen.add(String(e.data.run)) !== undefined);
};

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
    reading(files.load, LOADED, 'load');
    reading(files.idle, LOADED, 'idle');
    const stopped = s.stop('Done: expired tokens are rejected.');
    await settle(hub, (ev) => ev.some((e) => e.kind === 'run.under_load') || verdictOf(ev) !== undefined, 90_000);
    await settle(hub, (ev) => runsOf(ev, w.base).length > 1, LOADED_FOR_MS);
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
    const ended = runsOf(await allEvents(hub), w.base).length;
    events = await settle(hub, (ev) => runsOf(ev, w.base).length > ended, 3000);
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

export const handle = (r: Ev): string => String(r.data.run);
export const counted = (v: Ev | undefined): string[] => (v?.data.requirements as Line[] | undefined)?.filter((r) => r.check === TIMING).flatMap((r) => (r.runs?.counted ?? []) as string[]) ?? [];
export const shownRuns = (s: Seen): string => s.runs.map((r, i) => `#${i + 1} ${handle(r)} started ${r.ts} ${s.finished.get(handle(r))?.data.outcome ?? 'unfinished'}${s.underLoad.some((u) => u.data.run === handle(r)) ? ' under load' : ''}`).join('; ') || 'no run of the timing check';
