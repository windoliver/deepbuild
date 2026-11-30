// What #1854's tests share (README): a scratch home with the real hub (`deep hub run`), deep-hook built from this
// checkout and recorded as setup records it, real pi 1.4.0 in RPC mode with the package under test (packages/pi) and
// #40's scripted provider, a stand-in `cargo` on the session's PATH, and the record's leases. Nothing here stands in
// for deep-hook, the package, the hub or `deep lease`: every decision comes from them. It stops only processes it
// started, by PID, and never touches ~/.pi, ~/.deepbuild or any account.
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll } from 'vitest';
import { deepHook } from '../18/mapping/helpers.ts';
import { blocked, childEnv, cleanup, CLI, Client, needPackage, NODE, own, Pi, piCli, REPO, sleep, tempDir, waitFor, type Hub, type Line, type Step } from '../40/helpers.ts';

export { sleep, type Line, type Step };

// ---- Criterion tags: `#1854.<first 8 hex of the SHA-256 of the criterion's text>`, as scripts/proof-change.mjs computes them.
export const AC1 = 'AC1 #1854.ea8692c6';
export const AC2 = 'AC2 #1854.583d86b2';
export const AC3 = 'AC3 #1854.332ee0ee';

export const WORKSPACE = 'cargo test --workspace';
export const FOCUSED = 'cargo test -p one';
export const LEASED = `deep lease -- ${WORKSPACE}`;
export const bash = (command: string): Step => ({ tools: [{ name: 'bash', arguments: { command } }] });
export const letters = (s: string): string => s.replace(/[^0-9A-Za-z]/g, '');

const STANDIN = `#!/bin/sh
# Stand-in cargo: marks its start (PID, arguments), waits for its go file, marks its end, and prints a test summary.
runs='__RUNS__'
printf 'S\\t%s\\t%s\\n' "$$" "$*" >> "$runs/log"
i=0
while [ ! -e "$runs/go/$$" ] && [ ! -e "$runs/go/all" ] && [ $i -lt 600 ]; do sleep 0.2; i=$((i+1)); done
printf 'E\\t%s\\n' "$$" >> "$runs/log"
echo "test result: ok. 1 passed; 0 failed (stand-in cargo $*)"
`;

// ---- The record's leases, folded from `lease.acquired` and `lease.released`.
export interface LeaseRow { id: string; kind: string; key: string; mode: string; holder: string; released: boolean }
export async function leaseRows(client: Client): Promise<LeaseRow[]> {
  const rows = new Map<string, LeaseRow>();
  for (const e of await client.events()) {
    if (e.kind === 'lease.acquired') {
      const r = e.data?.resource as Line | undefined;
      const id = String(e.subject ?? e.id);
      rows.set(id, { id, kind: String(r?.kind), key: String(r?.key), mode: String(e.data?.mode), holder: String(e.data?.holder), released: false });
    }
    if (e.kind === 'lease.released') {
      const row = rows.get(String(e.subject));
      if (row) row.released = true;
    }
  }
  return [...rows.values()];
}
export const shownLeases = (rows: readonly LeaseRow[]): string => rows.map((r) => `${r.kind} ${r.key} ${r.mode} by ${r.holder}${r.released ? ' (released)' : ''}`).join('; ') || 'none';

/** One run of the stand-in cargo: its arguments, and the leases the record held when it started. */
export interface CargoRun { pid: number; args: string; held: LeaseRow[]; ended: boolean }

export interface World { tmp: string; home: string; cwd: string; hub: Hub; client: Client; pi: Pi; runs: CargoRun[]; script(steps: Step[]): void; stop(): Promise<void> }

/** The real hub for `home`, with your settings as setup drafts them and deep-hook recorded as setup records it. */
async function startHub(home: string, hook: string, env: Record<string, string>): Promise<Hub> {
  if (!existsSync(CLI)) return blocked(`the hub isn't built (${CLI}); run npm run build --workspaces`);
  const confirm = join(dirname(home), 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  writeFileSync(join(home, '.deepbuild/config.json'), `${JSON.stringify({ asks: { deadline: { taste: '3d' }, default: { taste: 'recommended' } }, hook: { binary: hook } }, null, 2)}\n`);
  copyFileSync(join(REPO, 'crates/deep-hook/default-rules.json'), join(home, '.deepbuild/rules.json'));
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, { DEEP_HUB_TEST_CONFIRM: confirm, ...env }), stdio: ['ignore', 'pipe', 'pipe'] });
  own(child.pid);
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (out += d));
  const ready = await new Promise<boolean>((resolve) => {
    let first = '';
    const timer = setTimeout(() => resolve(false), 60_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      first += d;
      if (first.includes('\n')) { clearTimeout(timer); resolve(first.includes('"ready":true')); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(false); });
  });
  if (!ready) return blocked(`the hub didn't start: ${out.slice(0, 2000)}`);
  return { pid: child.pid!, home, socket: join(home, '.deepbuild/hub.sock'), child, output: () => out };
}

/**
 * A scratch home with the hub up, and one pi session in a cargo workspace (members: `one`) whose `cargo` is the
 * stand-in. Each stand-in run is held until the record's leases are read, then let end.
 */
export async function openWorld(steps: Step[]): Promise<World> {
  piCli();
  needPackage();
  const hook = await deepHook();
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const cwd = join(tmp, 'w');
  const bin = join(tmp, 'bin');
  const runsDir = join(tmp, 'runs');
  for (const dir of [home, join(cwd, 'one/src'), bin, join(runsDir, 'go')]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(runsDir, 'log'), '');
  writeFileSync(join(cwd, 'Cargo.toml'), '[workspace]\nmembers = ["one"]\nresolver = "2"\n');
  writeFileSync(join(cwd, 'one/Cargo.toml'), '[package]\nname = "one"\nversion = "0.1.0"\nedition = "2021"\n');
  writeFileSync(join(cwd, 'one/src/lib.rs'), '#[test]\nfn adds() { assert_eq!(1 + 1, 2); }\n');
  writeFileSync(join(bin, 'cargo'), STANDIN.replace('__RUNS__', runsDir), { mode: 0o755 });
  // `deep` as an installed CLI is: the built CLI on PATH, so the session can run `deep lease`.
  writeFileSync(join(bin, 'deep'), `#!/bin/sh\nexec '${NODE}' '${CLI}' "$@"\n`, { mode: 0o755 });
  // The lease reads memory pressure; this shared machine's own would make a leased command wait for what isn't under test.
  const pressure = join(tmp, 'memory-pressure');
  writeFileSync(pressure, 'normal\n');
  const seams = { DEEP_TEST_MEMORY_PRESSURE_FILE: pressure, DEEP_HUB_TEST_CORES: '12' };
  const hub = await startHub(home, hook, seams);
  const client = await Client.open(hub);
  const pi = await Pi.start(home, cwd, { steps, env: { ...seams, PATH: `${bin}:${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin` } });
  await waitFor(async () => (await client.events()).some((e) => e.kind === 'session.start' && e.session === pi.session), 30_000, `the hub to record session.start for pi session ${pi.session}: pi's stderr ${pi.stderr().slice(-500)}`);

  // The watcher: each stand-in run's leases are read when it starts, then it is let end.
  const runs: CargoRun[] = [];
  let watching = true;
  const watcher = (async () => {
    while (watching) {
      const lines = readFileSync(join(runsDir, 'log'), 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t'));
      for (const [kind, pid, args] of lines) {
        if (kind === 'S' && !runs.some((r) => r.pid === Number(pid))) {
          const held = (await leaseRows(client)).filter((r) => !r.released);
          runs.push({ pid: Number(pid), args: args ?? '', held, ended: false });
          writeFileSync(join(runsDir, 'go', String(pid)), 'go');
        }
        if (kind === 'E') { const run = runs.find((r) => r.pid === Number(pid)); if (run) run.ended = true; }
      }
      await sleep(150);
    }
  })();
  return {
    tmp, home, cwd, hub, client, pi, runs,
    script: (all) => writeFileSync(join(pi.dir, 'script.json'), JSON.stringify(all)),
    stop: async () => {
      watching = false;
      await watcher;
      writeFileSync(join(runsDir, 'go', 'all'), 'go');
      client.close();
      await pi.stop();
    },
  };
}
afterAll(cleanup, 60_000);

/** One prompt, to the end of its run: the tool calls' ends it brought, in order. */
export async function prompt(w: World, message: string): Promise<Line[]> {
  const ends = w.pi.count('tool_execution_end');
  const settled = w.pi.count('agent_settled');
  await w.pi.call({ type: 'prompt', message });
  await w.pi.until('agent_settled', settled + 1, 240_000);
  return w.pi.events.filter((e) => e.type === 'tool_execution_end').slice(ends);
}
export function resultText(end: Line | undefined): string {
  const content = (end?.result as Line | undefined)?.content;
  return Array.isArray(content) ? content.map((part: Line) => String(part.text ?? '')).join('') : JSON.stringify(end?.result ?? null);
}
/** The `deep lease` command a deny gives to run instead: the first span in backticks that holds `deep lease`. */
export const leasedForm = (reason: string): string | undefined => [...reason.matchAll(/`([^`]*\bdeep lease\b[^`]*)`/g)].map((m) => m[1]!)[0];
/** The cpu.slot leases the session held: holder `session:<its ID>`, the ID's letters and digits as the hub writes holders. */
export const slotsOf = (rows: readonly LeaseRow[], session: string): LeaseRow[] => rows.filter((r) => r.kind === 'cpu.slot' && r.holder.startsWith('session:') && letters(r.holder.slice('session:'.length)) === letters(session));
export const shownRuns = (runs: readonly CargoRun[]): string => runs.map((r) => `\`cargo ${r.args}\` (pid ${r.pid}, leases held at its start: ${shownLeases(r.held)})`).join('; ') || 'none';
