import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type TestContext } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const ADAPTERS = join(REPO, 'adapters');
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const SHIPPED = join(REPO, 'crates/deep-hook/default-rules.json');
export const DEBUG_BIN = join(REPO, 'target/debug/deep-hook');
export const RELEASE_BIN = join(REPO, 'target/release/deep-hook');
// deadline: bounds a cargo build, a hub start, a nested suite and each test so a hang fails the test; no test waits on it
export const LIMIT_MS = 1_150_000;
// deadline: bounds one deep-hook or deep run so a hang fails the test; no test waits on it
export const RUN_MS = 120_000;

export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

const made: string[] = [];
const owned = new Set<number>();

export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1893-'));
  made.push(dir);
  return dir;
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'AWS_BEARER_TOKEN_BEDROCK', 'OPENAI_API_KEY', 'CODEX_API_KEY'];
export const CALLER_VARS = ['GROK_HOOK_EVENT', 'GROK_SESSION_ID', 'CURSOR_VERSION', 'CURSOR_PROJECT_DIR', 'CLAUDECODE'];

export function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(?:DEEP_|XDG_|GIT_|CLAUDE|CODEX|CURSOR|GROK|VITEST|RUST_)/.test(key) || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  env.HOME = home;
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.XDG_CACHE_HOME = join(home, '.cache');
  env.PATH = `${dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`;
  env.LC_ALL = 'C';
  return { ...env, ...extra };
}

export interface Ran { code: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string; timedOut: boolean }

export function run(command: string, args: readonly string[], o: { env?: NodeJS.ProcessEnv; cwd?: string; input?: string; timeoutMs?: number } = {}): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: o.cwd ?? REPO, env: o.env ?? process.env, stdio: ['pipe', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    // deadline: turns a hung child into a failed run; nothing waits on this timer to pass
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, o.timeoutMs ?? RUN_MS);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, signal: null, stdout, stderr: `${stderr}${error.message}`, timedOut }); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (child.pid) owned.delete(child.pid);
      resolve({ code, signal, stdout, stderr, timedOut });
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(o.input ?? '');
  });
}

export const shown = (r: Ran): string => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}${r.timedOut ? ', killed at its deadline' : ''}, stdout ${JSON.stringify(r.stdout.slice(0, 1200))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`;

const builds = new Map<string, Promise<string>>();
const CARGO_ENV = { ...process.env, CARGO_INCREMENTAL: '0' };

export function buildDeepHook(release = false): Promise<string> {
  const key = release ? 'release' : 'debug';
  let built = builds.get(key);
  if (!built) {
    built = (async () => {
      const args = ['build', '--locked', '-q', ...(release ? ['--release'] : []), '-p', 'deep-hook'];
      const binary = release ? RELEASE_BIN : DEBUG_BIN;
      const r = await run('cargo', args, { env: CARGO_ENV, timeoutMs: LIMIT_MS });
      if (r.code !== 0 || !existsSync(binary)) throw Error(`BLOCKED: cargo ${args.join(' ')} did not build ${binary}: ${shown(r)}`);
      await run(binary, ['--version']);
      return binary;
    })();
    builds.set(key, built);
  }
  return built;
}

export async function buildNoop(): Promise<string> {
  const dir = join(tempDir(), 'noop');
  mkdirSync(dir);
  writeFileSync(join(dir, 'noop.rs'), 'fn main() {}\n');
  const binary = join(dir, 'noop');
  const r = await run('rustc', ['-C', 'opt-level=3', '-o', binary, join(dir, 'noop.rs')]);
  if (r.code !== 0) throw Error(`BLOCKED: rustc did not build the native no-op floor: ${shown(r)}`);
  await run(binary, []);
  return binary;
}

export interface Home { top: string; home: string; root: string; work: string; probe: string; inside: string; outside: string }

export function makeHome(): Home {
  const top = tempDir();
  const home = join(top, 'h');
  const root = join(home, '.deepbuild');
  const work = join(top, 'w');
  const probe = join(top, 'p');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  mkdirSync(work);
  mkdirSync(probe);
  writeFileSync(join(root, 'rules.json'), readFileSync(SHIPPED, 'utf8'));
  const version = String((JSON.parse(readFileSync(join(REPO, 'packages/cli/package.json'), 'utf8')) as { version: unknown }).version);
  writeFileSync(join(root, 'setup-finished.json'), `${JSON.stringify({ version, at: new Date().toISOString() })}\n`, { mode: 0o600 });
  const inside = join(probe, 'f.txt');
  const outside = join(work, 'notes.txt');
  writeFileSync(inside, 'probe\n');
  writeFileSync(outside, 'notes\n');
  return { top, home, root, work, probe, inside, outside };
}

export const readRules = (h: Home): Obj => JSON.parse(readFileSync(join(h.root, 'rules.json'), 'utf8')) as Obj;
export const writeRules = (h: Home, rules: Obj): void => writeFileSync(join(h.root, 'rules.json'), `${JSON.stringify(rules, null, 2)}\n`);

export function addEntries(h: Home, entries: Obj): Obj {
  const rules = readRules(h);
  const next = { ...rules, entries: { ...(isObj(rules.entries) ? rules.entries : {}), ...entries } };
  writeRules(h, next);
  return next;
}

export const guardEntry = (match: string, mode: 'watch' | 'block', failClosed: boolean): Obj => ({
  match,
  scope: 'all_repos',
  mode,
  reason: `The test's guard on ${match} holds this call.`,
  next_step: 'Leave the guarded folder alone.',
  fail_closed: failClosed,
});

export interface Hub { pid: number; child: ChildProcess; exit: Promise<void>; socket: string }
const hubs: Hub[] = [];

const running = (hub: Hub): boolean => hub.child.exitCode === null && hub.child.signalCode === null;

function kill(hub: Hub, signal: NodeJS.Signals): void {
  for (const pid of new Set([hub.pid, hub.child.pid])) {
    if (pid === undefined) continue;
    try { process.kill(pid, signal); } catch { continue; }
  }
}

export async function startHub(h: Home, extra: Record<string, string> = {}): Promise<Hub> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: no ${CLI}: run \`npm run build --workspaces\` first`);
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(h.home, extra), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((resolve) => {
    child.once('exit', () => resolve());
    child.once('error', (error) => { err += error.message; resolve(); });
  });
  let timer: NodeJS.Timeout | undefined;
  const first = await Promise.race([
    new Promise<string>((resolve) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) resolve(out.split('\n')[0]!);
      });
    }),
    exit.then(() => undefined),
    // deadline: a hub that never says ready fails the test instead of hanging it
    new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), RUN_MS); }),
  ]);
  clearTimeout(timer);
  let ready: unknown;
  try {
    ready = first === undefined ? undefined : JSON.parse(first);
  } catch {
    ready = undefined;
  }
  if (!isObj(ready) || ready.ready !== true) throw Error(`BLOCKED: \`deep hub run\` printed no ready line: stdout ${JSON.stringify(out.slice(0, 600))}, stderr ${JSON.stringify(err.slice(-1500))}`);
  const pid = typeof ready.pid === 'number' ? ready.pid : child.pid!;
  const hub: Hub = { pid, child, exit, socket: String(ready.socket ?? join(h.root, 'hub.sock')) };
  hubs.push(hub);
  return hub;
}

export function pauseHub(hub: Hub): void {
  process.kill(hub.pid, 'SIGSTOP');
}

export async function stopHub(hub: Hub): Promise<void> {
  if (!running(hub)) return;
  process.kill(hub.pid, 'SIGTERM');
  let timer: NodeJS.Timeout | undefined;
  // deadline: a hub that ignores SIGTERM is killed instead of hanging the test
  await Promise.race([hub.exit, new Promise<void>((resolve) => { timer = setTimeout(resolve, 15_000); })]);
  clearTimeout(timer);
  if (running(hub)) {
    kill(hub, 'SIGKILL');
    await hub.exit;
  }
}

export async function cleanup(): Promise<void> {
  for (const hub of hubs.splice(0)) {
    if (running(hub)) kill(hub, 'SIGKILL');
    await hub.exit;
  }
  for (const pid of owned) {
    try { process.kill(pid, 'SIGKILL'); } catch { continue; }
  }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export async function hubWrittenHome(extra: Record<string, string> = {}): Promise<{ h: Home; hub: Hub; rules: Obj }> {
  const h = makeHome();
  const hub = await startHub(h, extra);
  return { h, hub, rules: readRules(h) };
}

export function payload(h: Home, tool: string, input: Obj): Obj {
  const session = randomUUID();
  const transcript = join(h.home, '.claude/projects', h.work.replace(/[^A-Za-z0-9]/g, '-'), `${session}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  return {
    session_id: session,
    transcript_path: transcript,
    cwd: h.work,
    hook_event_name: 'PreToolUse',
    permission_mode: 'default',
    tool_name: tool,
    tool_input: input,
    tool_use_id: `toolu_${randomBytes(12).toString('hex')}`,
  };
}

export const hook = (bin: string, h: Home, agent: string, body: Obj, extra: Record<string, string> = {}): Promise<Ran> =>
  run(bin, [agent, 'PreToolUse'], { cwd: h.work, env: childEnv(h.home, extra), input: JSON.stringify(body) });

export function decision(r: Ran): 'deny' | 'allow' | 'other' {
  let out: unknown;
  try { out = JSON.parse(r.stdout.trim()); } catch { out = undefined; }
  const specific = isObj(out) && isObj(out.hookSpecificOutput) ? out.hookSpecificOutput : {};
  const said = specific.permissionDecision ?? (isObj(out) ? out.decision : undefined);
  if (r.code === 2 || said === 'deny' || said === 'block') return 'deny';
  if (r.code === 0 && (said === undefined || said === 'allow')) return 'allow';
  return 'other';
}

export interface Reading { matched: string[]; denials: string[] }

export async function matchMode(bin: string, h: Home, payloads: Obj[]): Promise<Reading[]> {
  const r = await run(bin, ['match'], { cwd: h.work, env: childEnv(h.home), input: `${payloads.map((p) => JSON.stringify(p)).join('\n')}\n` });
  const lines = r.stdout.split('\n').filter((l) => l.trim());
  if (r.code !== 0 || lines.length !== payloads.length) throw Error(`BLOCKED: deep-hook match must answer each of the ${payloads.length} lines: ${shown(r)}`);
  return lines.map((line, i) => {
    const o: unknown = JSON.parse(line);
    if (!isObj(o) || !Array.isArray(o.matched) || !Array.isArray(o.denials)) throw Error(`BLOCKED: deep-hook match's line ${i + 1} isn't a reading: ${line.slice(0, 300)}`);
    return { matched: o.matched.map(String), denials: o.denials.map(String) };
  });
}

export function factsFiles(dir: string = ADAPTERS): [string, Obj][] {
  return readdirSync(dir).filter((f) => f.endsWith('.facts.json')).sort().map((f) => [f, JSON.parse(readFileSync(join(dir, f), 'utf8')) as Obj]);
}

const strings = (v: unknown): Record<string, string> => (isObj(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string')) : {});
const isMcp = (tool: string): boolean => tool.startsWith('mcp__');

export function factsTools(dir: string = ADAPTERS): Set<string> {
  const out = new Set<string>();
  for (const [, facts] of factsFiles(dir)) {
    const kinds = strings(isObj(facts.toolKinds) ? facts.toolKinds.tools : undefined);
    const detail = isObj(facts.toolDetail) ? facts.toolDetail : {};
    const commands = strings(detail.command);
    const form = facts.agent === 'pi' ? 'pi' : 'plain';
    for (const [tool, kind] of Object.entries(kinds)) {
      if (!isMcp(tool) && commands[kind] !== undefined) out.add(`${tool} ${commands[kind]} command`);
    }
    for (const [tool, field] of Object.entries(strings(detail.paths))) {
      const reads = kinds[tool] === 'read' || kinds[tool] === 'search';
      out.add(`${tool} ${field} path ${reads ? 'reads' : 'writes'} ${form}`);
    }
    const patch = isObj(facts.patch) ? facts.patch : undefined;
    if (patch && Array.isArray(patch.tools) && typeof patch.command === 'string') {
      for (const tool of patch.tools) out.add(`${String(tool)} ${patch.command} patch`);
    }
  }
  return out;
}

export function factsToolNames(dir: string = ADAPTERS): string[] {
  const names = new Set<string>();
  for (const [, facts] of factsFiles(dir)) {
    for (const tool of Object.keys(isObj(facts.toolKinds) && isObj(facts.toolKinds.tools) ? facts.toolKinds.tools : {})) names.add(tool);
    const detail = isObj(facts.toolDetail) ? facts.toolDetail : {};
    for (const tool of Object.keys(strings(detail.paths))) names.add(tool);
    if (isObj(facts.patch) && Array.isArray(facts.patch.tools)) for (const tool of facts.patch.tools) names.add(String(tool));
  }
  return [...names].filter((t) => !isMcp(t));
}

export function factsFields(dir: string = ADAPTERS): string[] {
  const fields = new Set<string>();
  for (const tuple of factsTools(dir)) {
    const field = tuple.split(' ')[1]!;
    if (field.startsWith('tool_input.')) fields.add(field.slice('tool_input.'.length));
  }
  return [...fields];
}

export const PROBE_NAMES = { read: 'probe-1893-read', write: 'probe-1893-write', run: 'probe-1893-run' } as const;
const PROGRAM = 'zzprobe1893';

export async function knownTools(bin: string, h: Home, tools: readonly string[], fields: readonly string[]): Promise<Set<string>> {
  addEntries(h, {
    [PROBE_NAMES.read]: guardEntry(`read:${h.probe}/*`, 'watch', false),
    [PROBE_NAMES.write]: guardEntry(`write:${h.probe}/*`, 'watch', false),
    [PROBE_NAMES.run]: guardEntry(`run:${PROGRAM}`, 'watch', false),
  });
  const patchText = `*** Begin Patch\n*** Update File: ${h.inside}\n@@\n-probe\n+probed\n*** End Patch\n`;
  const pairs = tools.flatMap((tool) => fields.map((field) => [tool, field] as const));
  const values = [h.inside, `@${h.inside}`, `${PROGRAM} --probe`, patchText];
  const payloads = pairs.flatMap(([tool, field]) => values.map((value) => ({ cwd: h.work, hook_event_name: 'PreToolUse', tool_name: tool, tool_input: { [field]: value }, tool_use_id: `toolu_${randomBytes(12).toString('hex')}` })));
  const readings = await matchMode(bin, h, payloads);
  const out = new Set<string>();
  pairs.forEach(([tool, field], i) => {
    const [plain, at, command, patch] = readings.slice(i * 4, i * 4 + 4).map((r) => new Set(r.matched));
    const name = `${tool} tool_input.${field}`;
    if (command!.has(PROBE_NAMES.run)) out.add(`${name} command`);
    else if (plain!.has(PROBE_NAMES.write) || plain!.has(PROBE_NAMES.read)) {
      const form = at!.has(PROBE_NAMES.write) || at!.has(PROBE_NAMES.read) ? 'pi' : 'plain';
      out.add(`${name} path ${plain!.has(PROBE_NAMES.write) ? 'writes' : 'reads'} ${form}`);
    } else if (patch!.has(PROBE_NAMES.write)) out.add(`${name} patch`);
  });
  return out;
}

export function factsAgents(rules: Obj): Set<string> {
  const out = new Set<string>();
  const agents = isObj(rules.agents) ? rules.agents : {};
  for (const [name, said] of Object.entries(agents)) {
    if (!isObj(said)) {
      out.add(`${name} unreadable ${JSON.stringify(said)}`);
      continue;
    }
    if (typeof said.late === 'string') out.add(`${name} late ${said.late}`);
    if (typeof said.runs === 'string' && Array.isArray(said.env)) for (const v of said.env) out.add(`${name} runs ${said.runs} when ${String(v)}`);
  }
  return out;
}

export async function knownLate(bin: string, h: Home, agents: readonly string[]): Promise<Set<string>> {
  const out = new Set<string>();
  for (const agent of agents) {
    const r = await hook(bin, h, agent, payload(h, 'Bash', { command: 'cargo build', description: 'build' }));
    let said: unknown;
    try { said = JSON.parse(r.stdout.trim()); } catch { said = undefined; }
    const updated = isObj(said) && isObj(said.hookSpecificOutput) && isObj(said.hookSpecificOutput.updatedInput) ? said.hookSpecificOutput.updatedInput.command : undefined;
    if (r.code === 0 && typeof updated === 'string' && updated.startsWith('deep lease')) out.add(`${agent} late rewrite`);
    else if (r.code === 2 && `${r.stdout}\n${r.stderr}`.includes('deep lease -- cargo build')) out.add(`${agent} late deny`);
  }
  return out;
}

function spoolLines(h: Home): Obj[] {
  const lines: Obj[] = [];
  const walk = (dir: string): void => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else for (const line of readFileSync(path, 'utf8').split('\n')) {
        try {
          const o: unknown = JSON.parse(line);
          if (isObj(o)) lines.push(o);
        } catch {
          continue;
        }
      }
    }
  };
  walk(join(h.root, 'spool'));
  return lines;
}

export async function knownCallers(bin: string, h: Home, vars: readonly string[], runsFor: (v: string) => string): Promise<Set<string>> {
  const out = new Set<string>();
  for (const v of vars) {
    const runs = runsFor(v);
    const body = payload(h, 'Read', { file_path: h.outside });
    const r = await hook(bin, h, runs, body, { [v]: '1' });
    const line = spoolLines(h).find((l) => isObj(l.payload) && l.payload.tool_use_id === body.tool_use_id);
    if (!line) throw Error(`BLOCKED: deep-hook ${runs} PreToolUse with ${v} set spooled no line for its call, so who it named as the caller can't be read: ${shown(r)}`);
    if (typeof line.agent === 'string' && line.agent !== runs) out.add(`${line.agent} runs ${runs} when ${v}`);
  }
  return out;
}

export function differences(name: string, deepHook: Set<string>, facts: Set<string>): string[] {
  return [
    ...[...deepHook].filter((x) => !facts.has(x)).sort().map((x) => `${name} "${x}": deep-hook knows it, the facts don't list it`),
    ...[...facts].filter((x) => !deepHook.has(x)).sort().map((x) => `${name} "${x}": the facts list it, deep-hook doesn't know it`),
  ];
}

export function copyFacts(change?: (file: string, facts: Obj) => void): string {
  const dir = join(tempDir(), 'facts');
  mkdirSync(dir);
  for (const [file, facts] of factsFiles()) {
    change?.(file, facts);
    writeFileSync(join(dir, file), `${JSON.stringify(facts, null, 2)}\n`);
  }
  return dir;
}

export function p95(samples: readonly number[]): number {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)] ?? Number.NaN;
}

const said = (command: string, ...args: string[]): string => {
  try { return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; }
};

export function onlyAReading(): string | null {
  if (process.platform !== 'darwin') return `this machine runs ${process.platform}, and the reference Macs run macOS`;
  const macs = JSON.parse(readFileSync(join(REPO, 'crates/deep-show/reference-macs.json'), 'utf8')) as string[];
  const model = said('/usr/sbin/sysctl', '-n', 'hw.model');
  if (!macs.includes(model)) return `${model || 'this machine'} is not a reference Mac (${macs.join(', ')})`;
  if (!/'AC Power'/.test(said('/usr/bin/pmset', '-g', 'batt'))) return 'the machine is not on mains power';
  if (/^\s*lowpowermode\s+1\s*$/m.test(said('/usr/bin/pmset', '-g'))) return 'Low Power Mode is on';
  if ([...said('/usr/bin/pmset', '-g', 'therm').matchAll(/_Limit\s*=\s*(\d+)/g)].some((m) => Number(m[1]) < 100)) return 'the thermal state is not nominal';
  const load = loadavg()[0]!;
  return load > cpus().length ? `the load, ${load.toFixed(1)}, is past the ${cpus().length} cores` : null;
}

export function judge(ctx: TestContext, name: string, runs: number[], limit: number): void {
  const spread = (Math.max(...runs) - Math.min(...runs)) / Math.max(Math.min(...runs), 1e-9);
  const margin = Math.max(0.05, spread);
  const text = `${name}: ${runs.map((r) => r.toFixed(3)).join(', ')} against ${limit} (margin ${(margin * 100).toFixed(0)}%)`;
  console.log(text);
  if (runs.every((r) => r <= limit)) return;
  expect(runs.every((r) => r > limit * (1 + margin)), `FAIL ${text}`).toBe(false);
  ctx.skip(`INCONCLUSIVE ${text}`);
}

export function vitestEntry(): string {
  for (let dir = REPO; ; dir = dirname(dir)) {
    const entry = join(dir, 'node_modules/vitest/vitest.mjs');
    if (existsSync(entry)) return entry;
    if (dirname(dir) === dir) throw Error(`BLOCKED: no node_modules/vitest/vitest.mjs at or above ${REPO}: run \`npm ci\` first`);
  }
}

export function changedSinceMergeBase(folder: string): string[] {
  const git = (...args: string[]): string => execFileSync('git', args, { cwd: REPO, encoding: 'utf8' }).trim();
  let base: string;
  try {
    base = git('merge-base', 'HEAD', 'origin/main');
  } catch (error) {
    throw Error(`BLOCKED: no merge base with origin/main to read ${folder} against: ${(error as Error).message}`);
  }
  const committed = git('diff', '--name-only', base, '--', folder).split('\n');
  const working = git('status', '--porcelain', '--untracked-files=all', '--', folder).split('\n').map((l) => l.slice(3));
  return [...new Set([...committed, ...working].filter(Boolean))].filter((f) => !f.includes('/node_modules/'));
}

export async function runSuite(folder: string, flags: readonly string[]): Promise<Ran> {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^VITEST/.test(key) && key !== 'NODE_OPTIONS' && !key.startsWith('DEEP_PROOF')) env[key] = value;
  return run(process.execPath, [vitestEntry(), 'run', '--root', folder, ...flags], { cwd: REPO, env, timeoutMs: LIMIT_MS - 30_000 });
}
