// Helpers for #29's lane tests (README): a world whose repo holds the tests' check scripts (and, for journeys, an
// environment the first-party env-local starts), the hub started with two check slots, a stop's reply text, and the
// record's runs, holds and verdicts read back through the hub's socket. Nothing here stands in for the gate runner:
// every reading is the real hub's, through deep-hook and `events.read`. The world, hub and session plumbing come from
// tests/acceptance/29/h-d.ts (imported as harness); this file adds only what these tests need besides.
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { allEvents, CLI, childEnv, DEFAULT_RULES, NODE, own, parseObject, REPO, SETTINGS, sleep, tempDir, type Ev, type Hub, type Ran, type Session, type World } from '../29/h-d.ts';

export const SECOND = 1000;
/** The design's fast-lane budget and hold, which the hub's production construction sets (core.ts). */
export const BUDGET_MS = 10_000;
export const HOLD_MS = 60_000;

/** One check of a definition: a shell script under `.deepbuild/checks/`, which sleeps, then passes or fails. */
export interface CheckSpec {
  name: string;
  /** The requirement's words. */
  text: string;
  /** How long a run sleeps before it decides, in seconds. */
  sleep_s: number;
  /** The time the requirement says its check took when drafted (`expected_ms`), the expected time before any run. */
  expected_ms?: number;
  on_base?: 'fails' | 'passes';
  depth?: 'unit' | 'journey';
  /** Passes only when this file of the checkout holds this text; otherwise fails, printing `why`. */
  passWhen?: { file: string; text: string; why: string };
  /** Always fails, printing this. */
  fails?: string;
}
export const checkPath = (c: Pick<CheckSpec, 'name'>): string => `.deepbuild/checks/${c.name}.sh`;
const quote = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;
function script(c: CheckSpec): string {
  const lines = ['#!/bin/sh', `# ${c.text}`, `sleep ${c.sleep_s}`];
  if (c.passWhen) lines.push(`grep -qF ${quote(c.passWhen.text)} ${quote(c.passWhen.file)} || { echo ${quote(c.passWhen.why)} >&2; exit 1; }`);
  if (c.fails) lines.push(`echo ${quote(c.fails)} >&2`, 'exit 1');
  lines.push('exit 0');
  return `${lines.join('\n')}\n`;
}
/** A definition handed to the kernel for a prompt: one requirement per check, in the order given. */
export function draft(ask: string, checks: CheckSpec[], deliverables: string[] = ['src/cart.ts']): Record<string, unknown> {
  return {
    ask, deliverables, budget: null,
    requirements: checks.map((c, i) => ({
      id: `R${i + 1}`, text: c.text, source_line: 'ask#L1', refuted_by: `a run where ${c.text} does not hold`, check: checkPath(c),
      on_base: c.on_base ?? 'passes', asserts: [], depth: c.depth ?? 'unit', oracle: 'code', near_misses: [],
      ...(c.expected_ms !== undefined ? { expected_ms: c.expected_ms } : {}),
    })),
  };
}

/** The sample app: a health route on the leased port, as env-local reads it. */
const APP = `const http = require('node:http');
http.createServer((req, res) => { res.writeHead(req.url === '/health' ? 200 : 404); res.end('ok'); }).listen(Number(process.env.web), '127.0.0.1');
`;
/** The environment block of done.yaml (written as JSON, which YAML reads): the app, and start steps that take the times given. */
export interface EnvSpec { app_sleep_s: number; install_s?: number; migrate_s?: number; seed_s?: number }
function environment(e: EnvSpec): Record<string, unknown> {
  const env: Record<string, unknown> = {
    up: `sleep ${e.app_sleep_s}; exec ${quote(NODE)} app.js`,
    ports: ['web'],
    ready: { http: 'http://127.0.0.1:${web}/health', within: 60 },
  };
  if (e.install_s !== undefined) env.install = `sleep ${e.install_s}; mkdir -p node_modules/money && echo ok > node_modules/money/index.js`;
  if (e.migrate_s !== undefined) {
    env.migrate = `sleep ${e.migrate_s}; echo migrated > "$DB"`;
    env.seed = { run: `sleep ${e.seed_s ?? 0}; echo seeded >> "$DB"; printf '%s' '{"source":"fixture","copied_at":"2026-01-01T00:00:00Z","migration":"1"}' > "$DEEP_SEED_RECORD"`, database: 'DB' };
  }
  return { environment: env };
}

function git(cwd: string, home: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}

/**
 * A world as h-d's makeWorld makes one (a home with the shipped guards and your ask settings, the OS-confirmation stub,
 * the drafts and the test work source), whose repo holds the sample cart, the given check scripts and, with `env`, an
 * environment in `.deepbuild/done.yaml`. Claude Code's own trust record trusts the repo, as it would after its dialog.
 */
export function laneWorld(o: { checks: CheckSpec[]; drafts: Record<string, unknown>[]; env?: EnvSpec }): World {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS }, null, 2)}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const repo = join(tmp, 'repo');
  const files: Record<string, string> = {
    'src/cart.ts': 'export const total = (cents: number[]): number => cents.reduce((a, b) => a + b, 0);\n',
    'src/receipt.ts': "export const receipt = (): string => 'Total: $18.00';\n",
    'package.json': `${JSON.stringify({ name: 'shop', version: '1.0.0', scripts: { test: 'node -e 0' }, dependencies: { money: '1.0.0' } }, null, 2)}\n`,
    'package-lock.json': `${JSON.stringify({ name: 'shop', version: '1.0.0', lockfileVersion: 3, packages: { '': { name: 'shop', version: '1.0.0' }, 'node_modules/money': { version: '1.0.0' } } }, null, 2)}\n`,
    'app.js': APP,
    '.gitignore': 'node_modules/\n',
  };
  for (const c of o.checks) files[checkPath(c)] = script(c);
  if (o.env) files['.deepbuild/done.yaml'] = `${JSON.stringify(environment(o.env), null, 2)}\n`;
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), bytes);
    if (path.endsWith('.sh')) chmodSync(join(repo, path), 0o755);
  }
  git(repo, tmp, ['init', '-q', '-b', 'main']);
  git(repo, tmp, ['add', '-A']);
  git(repo, tmp, ['commit', '-q', '-m', 'base']);
  const base = git(repo, tmp, ['rev-parse', 'HEAD']);
  const real = realpathSync(repo);
  writeFileSync(join(home, '.claude.json'), `${JSON.stringify({ projects: { [real]: { hasTrustDialogAccepted: true } } }, null, 2)}\n`);
  const drafts = join(tmp, 'drafts.json');
  writeFileSync(drafts, `${JSON.stringify({ drafts: o.drafts }, null, 2)}\n`);
  const work = join(tmp, 'work.json');
  writeFileSync(work, `${JSON.stringify({ readings: [] }, null, 2)}\n`);
  return { tmp, home, root, repo: real, confirm, drafts, work, base };
}

/**
 * `deep hub run` as h-d's startHub starts it, with DEEP_HUB_TEST_CORES=4: the hub's own check slots are half the cores
 * (core.ts), so 2, as the criteria's "2 check slots". Everything else is the production construction: the 10 s budget
 * and the 60 s hold. A hub that doesn't start is BLOCKED.
 */
export async function startLaneHub(w: World): Promise<Hub> {
  const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DRAFTS: w.drafts, DEEP_HUB_TEST_WORK: w.work, DEEP_HUB_TEST_CORES: '4' });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  const ready = await Promise.race([
    new Promise<Record<string, unknown> | undefined>((resolve) => {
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

/** What the agent is shown by a hook's reply: the chat's line (systemMessage), a block's reason and any added context. */
export function replyText(r: Ran): string {
  const o = parseObject(r.stdout.trim());
  if (!o) return `${r.stdout}\n${r.stderr}`.trim();
  const specific = o.hookSpecificOutput as Record<string, unknown> | undefined;
  return [o.systemMessage, o.reason, specific?.additionalContext].filter((x): x is string => typeof x === 'string').join('\n');
}

/** The session's handle as the gate records it in stop.held (`session:<id, letters and digits only>`). */
export const sessionKey = (s: Session): string => `session:${s.id.replace(/[^0-9A-Za-z]/g, '')}`;
/** A stop's record of its hold, `stop.held`: the claim it held for, its total from deep-hook's stamp to the reply, and its split. */
export interface Held { claim: string; total: number; snapshot_start: number; fast: number; budget_cost: string[]; ts: number }
export function heldOf(events: readonly Ev[], s: Session): Held[] {
  return events.filter((e) => e.kind === 'stop.held' && e.data?.session === sessionKey(s)).map((e) => ({
    claim: String(e.data.claim), total: Number(e.data.total), snapshot_start: Number(e.data.snapshot_start), fast: Number(e.data.fast),
    budget_cost: Array.isArray(e.data.budget_cost) ? (e.data.budget_cost as unknown[]).map(String) : [], ts: e.ts,
  }));
}
/** Waits for the session's n-th stop.held; BLOCKED when none comes, since nothing else can be read without it. */
export async function heldAt(hub: Hub, s: Session, n = 1, timeoutMs = 30_000): Promise<Held> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const held = heldOf(await allEvents(hub), s);
    if (held.length >= n) return held[n - 1]!;
    if (Date.now() > deadline) throw Error(`BLOCKED: the session's stop ${n} recorded no stop.held within ${timeoutMs} ms (it has ${held.length}), so its hold can't be read`);
    await sleep(250);
  }
}

/** One run of a claim, from its run.started and run.finished. */
export interface RunSeen { run: string; check: string; lane: string; commit: string; started: number; ended: number | null; outcome: string | null }
export function runsFor(events: readonly Ev[], claim: string): RunSeen[] {
  const finished = new Map(events.filter((e) => e.kind === 'run.finished').map((e) => [String(e.data.run), e] as const));
  return events.filter((e) => e.kind === 'run.started' && e.data?.claim === claim).map((e) => {
    const f = finished.get(String(e.data.run));
    return { run: String(e.data.run), check: String(e.data.check), lane: String(e.data.lane), commit: String(e.data.commit), started: e.ts, ended: f ? f.ts : null, outcome: f ? String(f.data.outcome) : null };
  });
}
/** The checks a claim ran in the fast lane on its snapshot (its runs on the merge base left out). */
export const fastChecks = (runs: readonly RunSeen[], base: string): string[] => [...new Set(runs.filter((r) => r.lane === 'fast' && r.commit !== base).map((r) => r.check))].sort();
/** The claim's verdicts as the record has them, oldest first: outcome, each requirement's check and outcome. */
export interface VerdictSeen { outcome: string; ts: number; requirements: { req: string; check: string; outcome: string }[] }
export function verdictsFor(events: readonly Ev[], claim: string): VerdictSeen[] {
  return events.filter((e) => e.kind === 'verdict.made' && (e.subject === claim || e.data?.claim === claim)).map((e) => ({
    outcome: String(e.data.outcome), ts: e.ts,
    requirements: (Array.isArray(e.data.requirements) ? e.data.requirements as Record<string, unknown>[] : []).map((r) => ({ req: String(r.req), check: String(r.check), outcome: String(r.outcome) })),
  }));
}
export const shownRuns = (runs: readonly RunSeen[]): string => runs.map((r) => `${r.check} lane ${r.lane} on ${r.commit.slice(0, 8)} started ${r.started} ended ${r.ended ?? '-'} ${r.outcome ?? 'running'}`).join('; ') || 'no run';
