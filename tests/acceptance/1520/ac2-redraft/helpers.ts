// Test-side tools for #1520 AC2 (README): a world whose ask names two slow checks of different real lengths, so one
// green stop starts both at once; and a reader of `pmset -g assertions` that counts only the assertions the hub's own
// process tree holds, or a `caffeinate` holds for the hub's PID. The hub, its sessions and the record come from the
// #965 suite (its `startHub`, `Session`, `Clock`, `opened`, `judgedAt`) and the #29 suite's world (`makeWorld`), imported,
// never copied. Nothing here stands in for the hub.
//
// Safety: `pmset -g assertions` and `ps` are only read; no setting changes, nothing sleeps the Mac, no root, no prompt.
// Assertions other processes hold (other sessions' hubs, agents, apps) are never counted, touched or stopped.

import { execFile, execFileSync, spawn } from 'node:child_process';
import { chmodSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { openRecord, ulid, type Connection } from '../../../../packages/record/src/index.ts';
import { childEnv, CLI, draftFor, makeWorld, NODE, own, parseObject, REPO, req, sleep, type Hub, type Line, type World } from '../../29/h-d.ts';
import { TASK, UNIT } from '../../965/helpers.ts';

export const AC2 = 'AC2 #1520.2f9bf4f3';
export const ASSERTION = 'PreventUserIdleSystemSleep';

/** The two slow-lane checks the stop starts side by side: the shorter one ends first, the longer one goes on alone. */
export const SHORT = '.deepbuild/checks/journey.sh';
export const LONG = '.deepbuild/checks/soak.sh';
/** How long each really runs. */
export const SHORT_MS = 20_000;
export const LONG_MS = 70_000;

const g = (cwd: string, ...args: string[]): string => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], {
  cwd, encoding: 'utf8', env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: dirname(cwd), GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' },
}).trim();
/** A drafted check: `sh` runs a node:test suite of one test that passes after `ms` of real time. */
function writeCheck(repo: string, path: string, ms: number): void {
  const suite = path.replace(/\.sh$/, '.test.mjs');
  writeFileSync(join(repo, path), `#!/bin/sh\nnode --test ${suite}\n`);
  chmodSync(join(repo, path), 0o755);
  writeFileSync(join(repo, suite), `import { test } from 'node:test';\ntest('${path}', async () => { await new Promise((done) => setTimeout(done, ${ms})); });\n`);
}
const SEEDED = 'claim:01K74G1Z3X5V7T9R1P3N5M7K9H';
const CORE: Connection = { writer: 'core', actor: 'you', scope: 'you' };
/** Five clean runs of each check a day ago, so the gate runner expects their times (as the #965 suite seeds them). */
async function seed(ledger: string, times: Record<string, number>): Promise<void> {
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

/**
 * The #29 world with `src/cart.ts` and one ask, the #965 suite's TASK, whose handed definition has R1 checked by UNIT
 * (unit depth, 2 s: the fast lane), R2 by SHORT and R3 by LONG (journey depth: the slow lane, started when the fast
 * lane ends). The record holds clean runs of UNIT at 2 s, SHORT at 300 s and LONG at 20 minutes, as the #965 suite's.
 */
export async function world(): Promise<World> {
  const requirements = [
    req('R1', 'each line of the cart total is rounded to cents', { check: UNIT, on_base: 'passes', depth: 'unit' }),
    req('R2', 'checkout shows the rounded total', { check: SHORT, on_base: 'passes', depth: 'journey' }),
    req('R3', 'the total stays rounded under a long checkout soak', { check: LONG, on_base: 'passes', depth: 'journey' }),
  ];
  const w = makeWorld({ drafts: [draftFor(TASK, { requirements, deliverables: ['src/cart.ts'] })] });
  writeFileSync(join(w.repo, 'src/cart.ts'), 'export function total(lines: number[]): number {\n  return lines.reduce((a, b) => a + b, 0);\n}\n');
  writeCheck(w.repo, UNIT, 2000);
  writeCheck(w.repo, SHORT, SHORT_MS);
  writeCheck(w.repo, LONG, LONG_MS);
  g(w.repo, 'add', '-A');
  g(w.repo, 'commit', '-qm', 'the cart and its drafted checks');
  const base = g(w.repo, 'rev-parse', 'HEAD');
  await seed(join(w.root, 'ledger.db'), { [UNIT]: 2000, [SHORT]: 300_000, [LONG]: 20 * 60_000 });
  return { ...w, base };
}

// ---- The hub.
/**
 * `deep hub run` as the #965 suite starts it (its startHub, with HOME the world's, the stepped clock and a closed forge
 * port), but with DEEP_HUB_TEST_CORES=6: the hub's check slots are half the cores, three, and slow runs may hold all
 * but one of them, two, so the stop's two slow checks run side by side. With the #965 suite's 4 cores (two slots, one
 * slow) the base runs them one after the other (BASE-FAILURE.txt).
 */
export async function startHub(w: World): Promise<Hub> {
  const env = childEnv(w.home, {
    DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DRAFTS: w.drafts, DEEP_HUB_TEST_WORK: w.work,
    DEEP_HUB_TEST_CORES: '6', DEEP_HUB_TEST_CLOCK_STEPS: '1', DEEP_HUB_TEST_FORGE: 'http://127.0.0.1:9',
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

// ---- Reading the hub's assertions.
const out = (cmd: string, args: string[]): Promise<string> => new Promise((resolve, reject) => {
  execFile(cmd, args, { encoding: 'utf8', timeout: 60_000, maxBuffer: 8 << 20 }, (error, stdout) => (error ? reject(error) : resolve(stdout)));
});
interface Proc { pid: number; ppid: number; command: string }
/** One assertion `pmset -g assertions` lists by owning process. */
export interface Held { pid: number; name: string; type: string; onBehalfOf: number | undefined }
/** One reading: when it was taken (wall clock, as the hub's clock is with no step), the hub's assertions and its caffeinate processes. */
export interface Sample { at: number; held: Held[]; caffeinates: { pid: number; command: string }[] }

function parseAssertions(text: string): Held[] {
  const listed = text.split(/\nListed by owning process:\n/)[1]?.split(/\n(?:Kernel Assertions|Idle sleep preventers)/)[0] ?? '';
  const held: Held[] = [];
  for (const line of listed.split('\n')) {
    const m = /^\s+pid (\d+)\((.*?)\): \[0x[0-9a-f]+\] \S+ (\w+) named:/.exec(line);
    if (m) { held.push({ pid: Number(m[1]), name: m[2]!, type: m[3]!, onBehalfOf: undefined }); continue; }
    const by = /(?:on behalf of Process ID|Created for PID:) (\d+)/.exec(line);
    if (by && held.length) held[held.length - 1]!.onBehalfOf ??= Number(by[1]);
  }
  return held;
}
/** The PIDs in the hub's process tree: the process `deep hub run` started and the hub's PID, and every descendant. */
function tree(procs: Proc[], roots: number[]): Set<number> {
  const mine = new Set(roots);
  for (let grew = true; grew;) {
    grew = false;
    for (const p of procs) if (!mine.has(p.pid) && mine.has(p.ppid)) { mine.add(p.pid); grew = true; }
  }
  return mine;
}
/** A caffeinate whose `-w` names the hub, or that runs in the hub's tree, belongs to the hub. */
const forHub = (command: string, hub: Hub): boolean => new RegExp(`(?:^|\\s)-\\w*w\\s*${hub.pid}(?:\\s|$)`).test(command);
export async function sample(hub: Hub): Promise<Sample> {
  const [assertions, ps] = await Promise.all([out('/usr/bin/pmset', ['-g', 'assertions']), out('/bin/ps', ['-axo', 'pid=,ppid=,command='])]);
  const at = Date.now();
  const procs: Proc[] = ps.split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter((m) => m !== null).map((m) => ({ pid: Number(m![1]), ppid: Number(m![2]), command: m![3]! }));
  const mine = tree(procs, [hub.pid, hub.child.pid!].filter((p) => p > 0));
  const caffeinates = procs.filter((p) => /(^|\/)caffeinate(\s|$)/.test(p.command) && (mine.has(p.pid) || forHub(p.command, hub))).map((p) => ({ pid: p.pid, command: p.command }));
  const ours = new Set(caffeinates.map((c) => c.pid));
  const held = parseAssertions(assertions).filter((h) => h.type === ASSERTION && (mine.has(h.pid) || ours.has(h.pid) || (h.name === 'caffeinate' && h.onBehalfOf === hub.pid)));
  return { at, held, caffeinates };
}
export const shownSample = (s: Sample, t0: number): string =>
  `+${((s.at - t0) / 1000).toFixed(1)} s: ${s.held.length ? s.held.map((h) => `pid ${h.pid}(${h.name})${h.onBehalfOf ? ` for ${h.onBehalfOf}` : ''}`).join(', ') : 'no assertion'}; caffeinate children: ${s.caffeinates.map((c) => `${c.pid} "${c.command}"`).join(', ') || 'none'}`;

/** Reads every `everyMs` until `stop()` is called; resolves with all readings. */
export function sampler(hub: Hub, everyMs = 1500): { stop: () => Promise<Sample[]> } {
  const samples: Sample[] = [];
  let going = true;
  const loop = (async () => {
    while (going) {
      const started = Date.now();
      try { samples.push(await sample(hub)); } catch { /* a reading the loaded machine timed out on is left out */ }
      const wait = everyMs - (Date.now() - started);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    }
  })();
  return { stop: async () => { going = false; await loop; return samples; } };
}
