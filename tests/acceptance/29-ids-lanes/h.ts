import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { allEvents, CLI, childEnv, DEFAULT_RULES, NODE, own, parseObject, REPO, SETTINGS, sleep, tempDir, type Ev, type Hub, type Ran, type Session, type World } from '../29/h-d.ts';

export const SECOND = 1000;
export const SORTER = JSON.stringify({ rule: 'answers-nothing', proceed: [] });
export const BUDGET_MS = 10_000;
export const HOLD_MS = 60_000;

export interface CheckSpec {
  name: string;
  text: string;
  sleep_s: number;
  expected_ms?: number;
  on_base?: 'fails' | 'passes';
  depth?: 'unit' | 'journey';
  passWhen?: { file: string; text: string; why: string };
  fails?: string;
  nodeTest?: boolean;
}
export const checkPath = (c: Pick<CheckSpec, 'name'>): string => `.deepbuild/checks/${c.name}.mjs`;
const quote = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;
function nodeTestScript(c: CheckSpec & { passWhen: NonNullable<CheckSpec['passWhen']> }): string {
  return `${[
    "import { test } from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { readFileSync } from 'node:fs';",
    `test(${JSON.stringify(c.text)}, async () => {`,
    `  await new Promise((done) => setTimeout(done, ${Math.round(c.sleep_s * 1000)}));`,
    `  assert.ok(readFileSync(${JSON.stringify(c.passWhen.file)}, 'utf8').includes(${JSON.stringify(c.passWhen.text)}), ${JSON.stringify(c.passWhen.why)});`,
    '});',
  ].join('\n')}\n`;
}
function script(c: CheckSpec): string {
  if (c.nodeTest && c.passWhen) return nodeTestScript({ ...c, passWhen: c.passWhen });
  const lines = [
    "import { readFileSync } from 'node:fs';",
    `const requirement = ${JSON.stringify(c.text)};`,
    `await new Promise((done) => setTimeout(done, ${Math.round(c.sleep_s * 1000)}));`,
  ];
  if (c.passWhen) lines.push(`if (!readFileSync(${JSON.stringify(c.passWhen.file)}, 'utf8').includes(${JSON.stringify(c.passWhen.text)})) { console.error(${JSON.stringify(c.passWhen.why)}); process.exit(1); }`);
  if (c.fails) lines.push(`console.error(${JSON.stringify(c.fails)});`, 'process.exit(1);');
  lines.push('console.log(`${requirement}: holds`);');
  return `${lines.join('\n')}\n`;
}
export function draft(ask: string, checks: CheckSpec[], deliverables: string[] = ['src/cart.ts']): Record<string, unknown> {
  return {
    ask, deliverables, budget: null,
    requirements: checks.map((c, i) => ({
      id: `R${i + 1}`, text: c.text, source_line: 'ask#L1', refuted_by: `a run where ${c.text} does not hold`, check: checkPath(c), command: `node ${c.nodeTest ? '--test ' : ''}${checkPath(c)}`,
      on_base: c.on_base ?? 'passes', asserts: [], depth: c.depth ?? 'unit', oracle: 'code', near_misses: [],
      ...(c.expected_ms !== undefined ? { expected_ms: c.expected_ms } : {}),
    })),
  };
}

const APP = `const http = require('node:http');
http.createServer((req, res) => { res.writeHead(req.url === '/health' ? 200 : 404); res.end('ok'); }).listen(Number(process.env.web), '127.0.0.1');
`;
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

export async function startLaneHub(w: World): Promise<Hub> {
  const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DRAFTS: w.drafts, DEEP_HUB_TEST_WORK: w.work, DEEP_HUB_TEST_CORES: '4', DEEP_HUB_TEST_SORTER: SORTER });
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
    new Promise<undefined>((resolve) => { setTimeout(() => resolve(undefined), 120_000).unref(); }), // deadline: a hub that never prints its ready line is BLOCKED, never waited on for ever
  ]);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), home: w.home, root: w.root, child, exit, readyAt: Date.now(), clock: undefined, plant: undefined, stderr: () => err };
}

export function replyText(r: Ran): string {
  const o = parseObject(r.stdout.trim());
  if (!o) return `${r.stdout}\n${r.stderr}`.trim();
  const specific = o.hookSpecificOutput as Record<string, unknown> | undefined;
  return [o.systemMessage, o.reason, specific?.additionalContext].filter((x): x is string => typeof x === 'string').join('\n');
}

export const sessionKey = (s: Session): string => `session:${s.id.replace(/[^0-9A-Za-z]/g, '')}`;
export interface Held { claim: string; total: number; snapshot_start: number; fast: number; budget_cost: string[]; ts: number }
export function heldOf(events: readonly Ev[], s: Session): Held[] {
  return events.filter((e) => e.kind === 'stop.held' && e.data?.session === sessionKey(s)).map((e) => ({
    claim: String(e.data.claim), total: Number(e.data.total), snapshot_start: Number(e.data.snapshot_start), fast: Number(e.data.fast),
    budget_cost: Array.isArray(e.data.budget_cost) ? (e.data.budget_cost as unknown[]).map(String) : [], ts: e.ts,
  }));
}
export async function heldAt(hub: Hub, s: Session, stopped: Ran, n = 1, timeoutMs = 90_000): Promise<Held> {
  const deadline = Date.now() + timeoutMs;
  let events = await allEvents(hub);
  let held = heldOf(events, s);
  while (held.length < n && Date.now() < deadline) {
    await sleep(250); // deadline: paces the poll for the stop's record, bounded by the deadline above
    events = await allEvents(hub);
    held = heldOf(events, s);
  }
  if (held.length < n) throw Error(`BLOCKED: the session's stop ${n} recorded no stop.held within ${timeoutMs} ms (it has ${held.length}), so its hold can't be read; the stop's hook exited ${stopped.code ?? '-'} replying ${JSON.stringify(replyText(stopped) || stopped.stdout)}; the record's kinds: ${kindsOf(events)}; hub stderr: ${hub.stderr().slice(-1500)}`);
  return held[n - 1]!;
}
const kindsOf = (events: readonly Ev[]): string => [...events.reduce((m, e) => m.set(e.kind, (m.get(e.kind) ?? 0) + 1), new Map<string, number>())].map(([k, c]) => `${k} ${c}`).join(', ');
export async function lockedAt(hub: Hub, n = 1, timeoutMs = 120_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  const locked = (events: readonly Ev[]): number => events.filter((e) => e.kind === 'definition.locked').length;
  let events = await allEvents(hub);
  while (locked(events) < n && Date.now() < deadline) {
    await sleep(250); // deadline: paces the poll for the definition's lock, bounded by the deadline above
    events = await allEvents(hub);
  }
  if (locked(events) < n) throw Error(`BLOCKED: definition ${n} never locked within ${timeoutMs} ms, so no stop can be judged against it; the record's kinds: ${kindsOf(events)}; hub stderr: ${hub.stderr().slice(-1500)}`);
}

export interface RunSeen { run: string; check: string; lane: string; commit: string; started: number; ended: number | null; outcome: string | null }
export function runsFor(events: readonly Ev[], claim: string): RunSeen[] {
  const finished = new Map(events.filter((e) => e.kind === 'run.finished').map((e) => [String(e.data.run), e] as const));
  return events.filter((e) => e.kind === 'run.started' && e.data?.claim === claim).map((e) => {
    const f = finished.get(String(e.data.run));
    return { run: String(e.data.run), check: String(e.data.check), lane: String(e.data.lane), commit: String(e.data.commit), started: e.ts, ended: f ? f.ts : null, outcome: f ? String(f.data.outcome) : null };
  });
}
export const fastChecks = (runs: readonly RunSeen[], base: string): string[] => [...new Set(runs.filter((r) => r.lane === 'fast' && r.commit !== base).map((r) => r.check))].sort();
export interface VerdictSeen { outcome: string; ts: number; requirements: { req: string; check: string; outcome: string }[] }
export function verdictsFor(events: readonly Ev[], claim: string): VerdictSeen[] {
  return events.filter((e) => e.kind === 'verdict.made' && (e.subject === claim || e.data?.claim === claim)).map((e) => ({
    outcome: String(e.data.outcome), ts: e.ts,
    requirements: (Array.isArray(e.data.requirements) ? e.data.requirements as Record<string, unknown>[] : []).map((r) => ({ req: String(r.req), check: String(r.check), outcome: String(r.outcome) })),
  }));
}
export const shownRuns = (runs: readonly RunSeen[]): string => runs.map((r) => `${r.check} lane ${r.lane} on ${r.commit.slice(0, 8)} started ${r.started} ended ${r.ended ?? '-'} ${r.outcome ?? 'running'}`).join('; ') || 'no run';
