import { execFile, execFileSync, spawn } from 'node:child_process';
import { chmodSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { openRecord, ulid, type Connection } from '../../../../packages/record/src/index.ts';
import { childEnv, CLI, draftFor, makeWorld, NODE, own, parseObject, REPO, req, type Hub, type Line, type World } from '../../29/h-d.ts';
import { TASK, UNIT } from '../../965/helpers.ts';

export const AC2 = 'AC2 #1520.2f9bf4f3';
export const ASSERTION = 'PreventUserIdleSystemSleep';

export const SHORT = '.deepbuild/checks/journey.sh';
export const LONG = '.deepbuild/checks/soak.sh';
export const SHORT_MS = 20_000;
export const LONG_MS = 70_000;

const g = (cwd: string, ...args: string[]): string => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], {
  cwd, encoding: 'utf8', env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: dirname(cwd), GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' },
}).trim();
function writeCheck(repo: string, path: string, ms: number): void {
  const suite = path.replace(/\.sh$/, '.test.mjs');
  writeFileSync(join(repo, path), `#!/bin/sh\nnode --test ${suite}\n`);
  chmodSync(join(repo, path), 0o755);
  writeFileSync(join(repo, suite), `import { test } from 'node:test';\ntest('${path}', async () => { await new Promise((done) => setTimeout(done, ${ms})); });\n`);
}
const SEEDED = 'claim:01K74G1Z3X5V7T9R1P3N5M7K9H';
const CORE: Connection = { writer: 'core', actor: 'you', scope: 'you' };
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
    new Promise<undefined>((resolve) => {
      // deadline: a hub that never prints its ready line fails the test as BLOCKED instead of hanging it
      setTimeout(() => resolve(undefined), 120_000).unref();
    }),
  ]);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), home: w.home, root: w.root, child, exit, readyAt: Date.now(), clock: undefined, plant: undefined, stderr: () => err };
}

const out = (cmd: string, args: string[]): Promise<string> => new Promise((resolve, reject) => {
  execFile(cmd, args, { encoding: 'utf8', timeout: 60_000, maxBuffer: 8 << 20 }, (error, stdout) => (error ? reject(error) : resolve(stdout)));
});
interface Proc { pid: number; ppid: number; command: string }
export interface Held { pid: number; name: string; type: string; onBehalfOf: number | undefined }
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
function tree(procs: Proc[], roots: number[]): Set<number> {
  const mine = new Set(roots);
  for (let grew = true; grew;) {
    grew = false;
    for (const p of procs) if (!mine.has(p.pid) && mine.has(p.ppid)) { mine.add(p.pid); grew = true; }
  }
  return mine;
}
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

export function sampler(hub: Hub): { until: (holds: (x: Sample) => boolean) => Promise<void>; stop: () => Promise<Sample[]> } {
  const samples: Sample[] = [];
  const waiting: { holds: (x: Sample) => boolean; resolve: () => void }[] = [];
  let going = true;
  const loop = (async () => {
    while (going) {
      const x = await sample(hub).catch(() => undefined);
      if (!x) continue;
      samples.push(x);
      for (const w of [...waiting]) if (w.holds(x)) { waiting.splice(waiting.indexOf(w), 1); w.resolve(); }
    }
  })();
  return {
    until: (holds) => new Promise<void>((resolve) => { waiting.push({ holds, resolve }); }),
    stop: async () => { going = false; await loop; return samples; },
  };
}
export function shownTimeline(samples: Sample[], t0: number): string {
  const lines: string[] = [];
  let last = '';
  let same = 0;
  for (const x of samples) {
    const state = shownSample(x, t0).replace(/^\+[\d.]+ s: /, '');
    if (state === last) { same++; continue; }
    if (same) lines.push(`  (${same} more readings the same)`);
    lines.push(shownSample(x, t0));
    last = state;
    same = 0;
  }
  if (same) lines.push(`  (${same} more readings the same)`);
  return lines.join('\n  ');
}
