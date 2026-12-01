import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { constants, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const ADAPTERS = join(REPO, 'adapters');
export const NODE = process.execPath;
export const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
export const HOOKS_FACTS = 'hooks.facts.json';

export type Json = { [key: string]: any };
export const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
export function bounded<T>(wait: Promise<T>, ms: number, otherwise: T): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  // deadline: a wait on an event this suite needs never outlasts its bound
  const deadline = new Promise<T>((resolve) => { timer = setTimeout(() => resolve(otherwise), ms); });
  return Promise.race([wait, deadline]).finally(() => clearTimeout(timer));
}

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1893-'));
  made.push(dir);
  return dir;
}

const owned = new Map<number, Promise<void>>();
const servers: net.Server[] = [];
function own(child: ChildProcess): void {
  if (!child.pid) return;
  const pid = child.pid;
  owned.set(pid, new Promise<void>((resolve) => child.once('exit', () => { owned.delete(pid); resolve(); })));
}
export async function stopPid(pid: number): Promise<void> {
  const exited = owned.get(pid);
  if (!exited) return;
  try { process.kill(pid, 'SIGTERM'); } catch { return; }
  if (await bounded(exited.then(() => true), 10_000, false)) return;
  try { process.kill(pid, 'SIGKILL'); } catch { return; }
  await exited;
}
export async function cleanup(): Promise<void> {
  for (const server of servers.splice(0)) server.close();
  for (const pid of [...owned.keys()]) await stopPid(pid);
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export const CALLER_VARIABLES = ['GROK_HOOK_EVENT', 'GROK_SESSION_ID', 'CURSOR_VERSION', 'CURSOR_PROJECT_DIR', 'CLAUDECODE'];
const INHERITED_OUT = /^(DEEP_|XDG_|GIT_|GH_|GROK_|CURSOR_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|AWS_)|^NODE_OPTIONS$/;
export function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!INHERITED_OUT.test(key)) env[key] = value;
  env.HOME = home;
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.XDG_CACHE_HOME = join(home, '.cache');
  env.PATH = `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`;
  env.LC_ALL = 'C';
  return { ...env, ...extra };
}

export interface Ran { code: number | null; stdout: string; stderr: string }
export function run(command: string, args: readonly string[], o: { env?: NodeJS.ProcessEnv; cwd?: string; input?: string; timeoutMs?: number } = {}): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: o.cwd ?? REPO, env: o.env ?? process.env, stdio: ['pipe', 'pipe', 'pipe'] });
    own(child);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    // deadline: a child that never ends is killed so the wait on its close is bounded
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs ?? 60_000);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(o.input ?? '');
  });
}
export const shown = (r: Ran) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(0, 600))}, stderr ${JSON.stringify(r.stderr.slice(0, 600))}`;

let built: Promise<string> | undefined;
export function buildDeepHook(): Promise<string> {
  built ??= run('cargo', ['build', '--locked', '-q', '-p', 'deep-hook'], { timeoutMs: 900_000 }).then((r) => {
    if (r.code !== 0 || !existsSync(DEEP_HOOK)) throw Error(`BLOCKED: cargo build --locked -q -p deep-hook failed: ${r.stderr.slice(-3000)}`);
    spawnSync(DEEP_HOOK, ['--version'], { stdio: 'ignore', timeout: 30_000 });
    return DEEP_HOOK;
  });
  return built;
}

export async function inTurns<T, R>(items: readonly T[], width: number, each: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const at = next++;
      out[at] = await each(items[at]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(width, items.length) }, lane));
  return out;
}

export const pathItem = (tool: string, field: string, reads: boolean) => `tool ${tool}: ${field} is a path it ${reads ? 'reads' : 'writes'}`;
export const commandItem = (tool: string, field: string) => `tool ${tool}: ${field} is a shell command`;
export const patchItem = (tool: string, field: string) => `tool ${tool}: ${field} is a patch`;
export const agentItem = (agent: string, late: string) => `agent ${agent}: a heavy call with the hub late is ${late === 'rewrite' ? 'rewritten into its deep lease form' : late === 'deny' ? 'denied once with its deep lease form' : `handled as ${JSON.stringify(late)}`}`;
export const callerItem = (caller: string, runs: string, variable: string) => `caller ${caller}: runs ${runs}'s hooks, told apart by ${variable}`;

export function factsFiles(dir = ADAPTERS): { name: string; facts: Json }[] {
  return readdirSync(dir).filter((f) => f.endsWith('.facts.json')).sort().map((name) => ({ name, facts: JSON.parse(readFileSync(join(dir, name), 'utf8')) as Json }));
}

const field = (at: unknown): string | undefined => (typeof at === 'string' ? at : undefined);
export function hooksFactsEntries(dir = ADAPTERS): { agents: [string, string][]; callers: [string, string, string][] } {
  const agents: [string, string][] = [];
  const callers: [string, string, string][] = [];
  const file = join(dir, HOOKS_FACTS);
  if (!existsSync(file)) return { agents, callers };
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!isObj(value)) return;
    for (const [key, inner] of Object.entries(value)) {
      if (isObj(inner) && typeof inner.late === 'string') agents.push([key, inner.late]);
      if (isObj(inner) && typeof inner.runs === 'string' && Array.isArray(inner.env)) for (const v of inner.env) if (typeof v === 'string') callers.push([key, inner.runs, v]);
      visit(inner);
    }
  };
  visit(JSON.parse(readFileSync(file, 'utf8')));
  return { agents, callers };
}

export function factsListing(dir = ADAPTERS): Set<string> {
  const listed = new Set<string>();
  for (const { facts } of factsFiles(dir)) {
    const kinds: Json = isObj(facts.toolKinds) && isObj(facts.toolKinds.tools) ? facts.toolKinds.tools : {};
    const detail: Json = isObj(facts.toolDetail) ? facts.toolDetail : {};
    if (isObj(detail.paths)) for (const [tool, at] of Object.entries(detail.paths)) if (field(at)) listed.add(pathItem(tool, at as string, kinds[tool] === 'read' || kinds[tool] === 'search'));
    const shell = isObj(detail.command) ? field(detail.command.shell) : undefined;
    if (shell) for (const [tool, kind] of Object.entries(kinds)) if (kind === 'shell') listed.add(commandItem(tool, shell));
    const patch: Json = isObj(facts.patch) ? facts.patch : {};
    if (Array.isArray(patch.tools) && field(patch.command)) for (const tool of patch.tools) if (typeof tool === 'string') listed.add(patchItem(tool, patch.command));
  }
  const { agents, callers } = hooksFactsEntries(dir);
  for (const [agent, late] of agents) listed.add(agentItem(agent, late));
  for (const [caller, runs, variable] of callers) listed.add(callerItem(caller, runs, variable));
  return listed;
}

function corpusToolNames(): string[] {
  const names = new Set<string>();
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir)) {
      const at = join(dir, entry);
      if (statSync(at).isDirectory()) walk(at);
      else for (const m of readFileSync(at, 'utf8').matchAll(/"tool_name"\s*:\s*"([^"\\]+)"/g)) names.add(m[1]!);
    }
  };
  const corpus = join(ADAPTERS, 'corpus');
  if (existsSync(corpus)) walk(corpus);
  return [...names];
}

const inputField = (at: string): string | undefined => (/^tool_input\.[A-Za-z0-9_]+$/.test(at) ? at.slice('tool_input.'.length) : undefined);
export function probeUniverse(): { tools: string[]; pathFields: string[]; commandFields: string[]; agents: string[]; variables: string[] } {
  const tools = new Set<string>(corpusToolNames());
  const pathFields = new Set(['file_path', 'path', 'notebook_path']);
  const commandFields = new Set(['command']);
  const agents = new Set(['claude-code', 'codex', 'pi', 'paseo', 'cursor', 'grok', 'opencode']);
  const variables = new Set(CALLER_VARIABLES);
  for (const { facts } of factsFiles()) {
    if (typeof facts.agent === 'string') agents.add(facts.agent);
    if (isObj(facts.toolKinds) && isObj(facts.toolKinds.tools)) for (const tool of Object.keys(facts.toolKinds.tools)) tools.add(tool);
    if (isObj(facts.patch) && Array.isArray(facts.patch.tools)) for (const tool of facts.patch.tools) tools.add(String(tool));
    const detail: Json = isObj(facts.toolDetail) ? facts.toolDetail : {};
    if (isObj(detail.paths)) for (const at of Object.values(detail.paths)) { const f = inputField(String(at)); if (f) pathFields.add(f); }
    if (isObj(detail.command)) for (const at of Object.values(detail.command)) { const f = inputField(String(at)); if (f) commandFields.add(f); }
    if (isObj(facts.patch) && typeof facts.patch.command === 'string') { const f = inputField(facts.patch.command); if (f) commandFields.add(f); }
  }
  const { agents: late, callers } = hooksFactsEntries();
  for (const [agent] of late) agents.add(agent);
  for (const [caller, runs, variable] of callers) { agents.add(caller); agents.add(runs); variables.add(variable); }
  return { tools: [...tools].filter((t) => !t.startsWith('mcp__')).sort(), pathFields: [...pathFields].sort(), commandFields: [...commandFields].sort(), agents: [...agents].sort(), variables: [...variables].sort() };
}

const entry = (match: string) => ({ match, scope: 'all_repos', mode: 'block', reason: 'Probe entry of the #1893 suite.', next_step: 'Nothing to do.', fail_closed: true });
export async function checkMatches(home: string, match: string, call: Json): Promise<boolean> {
  const r = await run(DEEP_HOOK, ['check'], { env: childEnv(home), cwd: home, input: JSON.stringify({ entry: entry(match), call }), timeoutMs: 30_000 });
  if (r.code === 2 && r.stderr.startsWith('deep-hook check:')) return false;
  const said = (() => { try { return JSON.parse(r.stdout) as unknown; } catch { return undefined; } })();
  if (r.code !== 0 || !isObj(said) || typeof said.matched !== 'boolean') throw Error(`BLOCKED: deep-hook check didn't answer for ${match} on ${JSON.stringify(call)}: ${shown(r)}`);
  return said.matched;
}

export function makeHome(): { home: string; root: string; work: string } {
  const base = tempDir();
  const home = join(base, 'h');
  const work = join(base, 'w');
  mkdirSync(join(home, '.deepbuild'), { recursive: true });
  mkdirSync(work, { recursive: true });
  return { home, root: join(home, '.deepbuild'), work };
}

export function rulesWithoutMembers(root: string): void {
  writeFileSync(join(root, 'rules.json'), `${JSON.stringify({ v: 1, entries: {} })}\n`);
}

export function lateHub(root: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const server = net.createServer(() => undefined);
    servers.push(server);
    server.once('error', reject);
    server.listen(join(root, 'hub.sock'), () => resolve());
  });
}

export function claudePayload(home: string, work: string, tool: string, input: Json): Json {
  const session = randomUUID();
  const transcript = join(home, '.claude', 'projects', 'w', `${session}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  return { session_id: session, transcript_path: transcript, cwd: work, hook_event_name: 'PreToolUse', permission_mode: 'default', tool_name: tool, tool_input: input, tool_use_id: `toolu_${randomBytes(12).toString('hex')}` };
}

export function hook(home: string, work: string, agent: string, body: Json, extra: Record<string, string> = {}): Promise<Ran> {
  return run(DEEP_HOOK, [agent, 'PreToolUse'], { env: childEnv(home, extra), cwd: work, input: JSON.stringify(body), timeoutMs: 30_000 });
}

export function spooledAgent(root: string, toolUseId: string): string | undefined {
  const spool = join(root, 'spool');
  if (!existsSync(spool)) return undefined;
  const files: string[] = [];
  const walk = (dir: string): void => { for (const e of readdirSync(dir)) { const at = join(dir, e); if (statSync(at).isDirectory()) walk(at); else files.push(at); } };
  walk(spool);
  for (const file of files) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      try {
        const request = JSON.parse(line) as Json;
        if (isObj(request.payload) && request.payload.tool_use_id === toolUseId && typeof request.agent === 'string') return request.agent;
      } catch { continue; }
    }
  }
  return undefined;
}

export function lateOutcome(r: Ran): 'rewrite' | 'deny' | undefined {
  let out: unknown;
  try { out = JSON.parse(r.stdout.trim()); } catch { out = undefined; }
  const rewritten = isObj(out) && isObj(out.hookSpecificOutput) && isObj(out.hookSpecificOutput.updatedInput) ? out.hookSpecificOutput.updatedInput.command : undefined;
  if (r.code === 0 && typeof rewritten === 'string' && rewritten.includes('deep lease')) return 'rewrite';
  if (r.code === 2 && r.stderr.includes('deep lease')) return 'deny';
  return undefined;
}

export function decision(r: Ran): 'deny' | 'allow' | 'other' {
  let out: Json | undefined;
  try { const v = JSON.parse(r.stdout.trim()) as unknown; out = isObj(v) ? v : undefined; } catch { out = undefined; }
  const said = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  if (r.code === 2 || said === 'deny' || said === 'block') return 'deny';
  if (r.code === 0 && (said === undefined || said === 'allow')) return 'allow';
  return 'other';
}

const COPIED = ['package.json', 'packages', 'adapters', 'packs', 'contracts', 'crates/deep-hook/default-rules.json', 'crates/deep-contracts/src/generated.rs'];
export function hubCopy(changeFacts: (adapters: string) => void): string {
  const root = join(tempDir(), 'repo');
  for (const part of COPIED) {
    const from = join(REPO, part);
    if (!existsSync(from)) continue;
    mkdirSync(dirname(join(root, part)), { recursive: true });
    cpSync(from, join(root, part), { recursive: true, mode: constants.COPYFILE_FICLONE, verbatimSymlinks: true, filter: (src) => !src.split(sep).includes('node_modules') });
  }
  const modules = join(REPO, 'node_modules');
  mkdirSync(join(root, 'node_modules'));
  const linkInto = (from: string, to: string): void => {
    const real = realpathSync(from);
    const inside = relative(REPO, real);
    symlinkSync(!inside.startsWith('..') && !inside.startsWith('node_modules') ? join(root, inside) : real, to);
  };
  for (const entry of readdirSync(modules)) {
    const at = join(modules, entry);
    if (entry.startsWith('@') && lstatSync(at).isDirectory()) {
      mkdirSync(join(root, 'node_modules', entry));
      for (const inner of readdirSync(at)) linkInto(join(at, inner), join(root, 'node_modules', entry, inner));
    } else linkInto(at, join(root, 'node_modules', entry));
  }
  mkdirSync(join(root, 'target', 'debug'), { recursive: true });
  symlinkSync(DEEP_HOOK, join(root, 'target', 'debug', 'deep-hook'));
  changeFacts(join(root, 'adapters'));
  return root;
}

export interface Hub { pid: number; stderr: () => string }
export async function startHub(copy: string, home: string, timeoutMs = 120_000): Promise<Hub> {
  const confirmed = join(tempDir(), 'confirm');
  writeFileSync(confirmed, 'confirmed\n');
  const child = spawn(NODE, [join(copy, 'packages/cli/dist/main.js'), 'hub', 'run'], { cwd: copy, env: childEnv(home, { DEEP_HUB_TEST_CONFIRM: confirmed }), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const ready = await bounded(Promise.race([
    new Promise<boolean>((resolve) => child.stdout!.setEncoding('utf8').on('data', (d: string) => { out += d; if (out.includes('\n')) resolve(/"ready":\s*true/.test(out.split('\n')[0]!)); })),
    new Promise<boolean>((resolve) => child.on('exit', () => resolve(false))),
  ]), timeoutMs, false);
  if (!ready) throw Error(`BLOCKED: the hub run from the copy didn't start (deep hub run): ${err.slice(0, 2000)}`);
  return { pid: child.pid!, stderr: () => err };
}

export const deep = (copy: string, home: string, work: string, args: readonly string[]): Promise<Ran> =>
  run(NODE, [join(copy, 'packages/cli/dist/main.js'), ...args], { env: childEnv(home), cwd: work, timeoutMs: 180_000 });

export function adaptersDigest(dir = ADAPTERS): string {
  return factsFiles(dir).map(({ name, facts }) => `${name}:${JSON.stringify(facts)}`).join('\n');
}
