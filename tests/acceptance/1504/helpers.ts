import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
export const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');
export const CORPUS = join(REPO, 'adapters/corpus');
export const BASE = 'ede0111ba90ba358fac31d5e3259238f88236d09';

export const AC1 = '#1504.aa2450ad';
export const AC2 = '#1504.b792ca2e';
export const AC3 = '#1504.0ffd67fd';
export const AC4 = '#1504.b0a8fc0a';
export const AC5 = '#1504.2c427f5d';
export const AC6 = '#1504.b7513ccb';

export type Line = { [key: string]: any };
export const parseObject = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1504-'));
  made.push(dir);
  return dir;
}
export function makeHome(): string {
  const home = join(tempDir(), 'h');
  mkdirSync(home);
  return home;
}
export const rootOf = (home: string) => join(home, '.deepbuild');

const owned = new Set<number>();
export async function cleanup(): Promise<void> {
  for (const pid of owned) {
    try { process.kill(pid, 'SIGKILL'); } catch { owned.delete(pid); }
  }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const DROPPED = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'AWS_BEARER_TOKEN_BEDROCK', 'NODE_OPTIONS'];
export function childEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('GIT_') || key.startsWith('CLAUDE') || DROPPED.includes(key)) continue;
    env[key] = value;
  }
  env.HOME = home;
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.LC_ALL = 'C';
  return env;
}

export interface Ran { code: number | null; stdout: string; stderr: string; timedOut: boolean }
export function run(command: string, args: readonly string[], o: { env?: NodeJS.ProcessEnv; cwd?: string; input?: string; timeoutMs?: number } = {}): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: o.cwd ?? REPO, env: o.env ?? process.env, stdio: ['pipe', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, o.timeoutMs ?? 60_000);
    const done = (code: number | null, extra = '') => {
      clearTimeout(timer);
      if (child.pid) owned.delete(child.pid);
      resolve({ code, stdout, stderr: stderr + extra, timedOut });
    };
    child.on('error', (error) => done(null, error.message));
    child.on('close', (code) => done(code));
    child.stdin.on('error', () => undefined);
    child.stdin.end(o.input ?? '');
  });
}
export const shown = (r: Ran) => `exit ${r.code}${r.timedOut ? ', killed at the timeout' : ''}, stdout ${JSON.stringify(r.stdout.slice(0, 900))}, stderr ${JSON.stringify(r.stderr.slice(0, 900))}`;

export async function failureOf(judge: () => unknown): Promise<string | null> {
  try {
    await judge();
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
export function must(ok: boolean, message: string): void {
  if (!ok) throw Error(message);
}

const builds = new Map<string, Promise<string>>();
const CARGO_ENV = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
function once(key: string, make: () => Promise<string>): Promise<string> {
  let built = builds.get(key);
  if (!built) {
    built = make().then((binary) => {
      spawnSync(binary, ['--version'], { stdio: 'ignore', timeout: 30_000 });
      return binary;
    });
    builds.set(key, built);
  }
  return built;
}
export function buildDeepHook(): Promise<string> {
  return once('checkout', async () => {
    const args = ['build', '--locked', '-q', '-p', 'deep-hook'];
    const r = await run('cargo', args, { env: CARGO_ENV, timeoutMs: 900_000 });
    if (r.code !== 0 || !existsSync(DEEP_HOOK)) throw Error(`BLOCKED: cargo ${args.join(' ')} exited ${r.code}: ${r.stderr.slice(-2000)}`);
    return DEEP_HOOK;
  });
}
export function buildBase(): Promise<string> {
  return once('base', async () => {
    const dir = join(REPO, 'target', 'base-1504', BASE.slice(0, 12));
    const binary = join(dir, 'target', 'debug', 'deep-hook');
    if (existsSync(binary)) return binary;
    const src = join(dir, 'src');
    rmSync(src, { recursive: true, force: true });
    mkdirSync(src, { recursive: true });
    const parts = ['crates/deep-hook', 'crates/deep-contracts', 'crates/deep-local-socket', 'adapters/claude-code.facts.json', 'adapters/mcp-servers.facts.json', 'Cargo.lock', 'rust-toolchain.toml'];
    const tar = execFileSync('git', ['-C', REPO, 'archive', '--format=tar', BASE, ...parts], { maxBuffer: 256 * 1024 * 1024 });
    execFileSync('tar', ['-x', '-C', src], { input: tar });
    writeFileSync(join(src, 'Cargo.toml'), '[workspace]\nmembers = ["crates/deep-contracts", "crates/deep-local-socket", "crates/deep-hook"]\nresolver = "2"\n');
    const args = ['build', '--offline', '-q', '-p', 'deep-hook', '--target-dir', join(dir, 'target')];
    const r = await run('cargo', args, { env: CARGO_ENV, cwd: src, timeoutMs: 900_000 });
    if (r.code !== 0 || !existsSync(binary)) throw Error(`BLOCKED: deep-hook at the merge base ${BASE} did not build: cargo ${args.join(' ')} exited ${r.code}: ${r.stderr.slice(-2000)}`);
    return binary;
  });
}

export interface Guard { match: string; scope: string; mode: 'watch' | 'warn' | 'block'; reason: string; next_step: string; fail_closed: boolean }
export interface Rules { v: number; entries: Record<string, Guard> }
export const checkoutDefaults = (): Rules => JSON.parse(readFileSync(DEFAULT_RULES, 'utf8')) as Rules;
export const baseDefaults = (): Rules => JSON.parse(execFileSync('git', ['-C', REPO, 'show', `${BASE}:crates/deep-hook/default-rules.json`], { encoding: 'utf8' })) as Rules;
export const failClosedBlockNames = (rules: Rules): string[] => Object.entries(rules.entries).filter(([, g]) => g.mode === 'block' && g.fail_closed).map(([name]) => name);
export const blockNames = (rules: Rules): string[] => Object.entries(rules.entries).filter(([, g]) => g.mode === 'block').map(([name]) => name);
export const plantedEntry = (match: string): Guard => ({ match, scope: 'all_repos', mode: 'block', reason: 'A planted entry for a wrong program.', next_step: 'None.', fail_closed: true });

export function seedRules(home: string, rules: Rules): void {
  mkdirSync(rootOf(home), { recursive: true, mode: 0o700 });
  writeFileSync(join(rootOf(home), 'rules.json'), JSON.stringify(rules, null, 2));
}
export function seedShippedDefaults(home: string): void {
  mkdirSync(rootOf(home), { recursive: true, mode: 0o700 });
  writeFileSync(join(rootOf(home), 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
}
export function plant(home: string, files: Record<string, string>): void {
  for (const [path, text] of Object.entries(files)) {
    const file = join(home, path);
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(file, text, { mode: 0o600 });
  }
}
export const newHubId = () => randomBytes(32).toString('hex');

export interface Session { id: string; cwd: string; transcript: string }
export function newSession(home: string, cwd?: string): Session {
  const id = randomUUID();
  const dir = cwd ?? join(dirname(home), 'work');
  mkdirSync(dir, { recursive: true });
  const transcript = join(home, '.claude/projects', dir.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  return { id, cwd: dir, transcript };
}
export interface Call { tool_name: string; tool_input: Line; shown: string }
export const bashCall = (command: string): Call => ({ tool_name: 'Bash', tool_input: { command }, shown: `\`${command}\`` });
export const readCall = (file: string, shown: string): Call => ({ tool_name: 'Read', tool_input: { file_path: file }, shown: `a Read of ${shown}` });

let calls = 0;
export function preToolUse(s: Session, call: Call): Line {
  return { session_id: s.id, transcript_path: s.transcript, cwd: s.cwd, hook_event_name: 'PreToolUse', permission_mode: 'default', tool_name: call.tool_name, tool_input: call.tool_input, tool_use_id: `toolu_${randomBytes(12).toString('hex')}_${++calls}` };
}
export function hook(home: string, body: Line, binary: string): Promise<Ran> {
  return run(binary, ['claude-code', 'PreToolUse'], { cwd: String(body.cwd), env: childEnv(home), input: JSON.stringify(body), timeoutMs: 30_000 });
}
export function decision(r: Ran): 'deny' | 'allow' | 'other' {
  const out = parseObject(r.stdout.trim());
  const said = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  if (r.code === 2 || said === 'deny' || said === 'block') return 'deny';
  if (r.code === 0 && (said === undefined || said === 'allow')) return 'allow';
  return 'other';
}
export const told = (r: Ran) => `${r.stdout}\n${r.stderr}`;
export const guardsNamed = (text: string): string[] => [...text.matchAll(/\(guard ([A-Za-z0-9_.:-]+)/g)].map((m) => m[1]!);

export async function decideAll(binary: string, home: string, s: Session, list: Call[]): Promise<Ran[]> {
  const out: Ran[] = [];
  for (const c of list) out.push(await hook(home, preToolUse(s, c), binary));
  return out;
}
export function judgeDeniedNamingGuard(list: Call[], runs: Ran[], guards: string[]): void {
  list.forEach((c, i) => {
    const got = runs[i]!;
    must(decision(got) === 'deny', `${c.shown} must be denied with the hub stopped: ${shown(got)}`);
    must(guardsNamed(told(got)).some((g) => guards.includes(g)), `${c.shown}: the denial must name a shipped fail_closed guard: ${shown(got)}`);
  });
}
export function judgeAllowed(list: Call[], runs: Ran[]): void {
  list.forEach((c, i) => {
    must(decision(runs[i]!) === 'allow', `${c.shown} must run: ${shown(runs[i]!)}`);
  });
}

export interface Matched { matched: string[]; denials: string[]; unread: boolean }
export async function matchMode(binary: string, home: string, payloads: Line[]): Promise<Matched[]> {
  const r = await run(binary, ['match'], { env: childEnv(home), cwd: home, input: payloads.map((p) => JSON.stringify(p)).join('\n') + '\n', timeoutMs: 300_000 });
  const lines = r.stdout.split('\n').filter((l) => l.trim());
  if (r.code !== 0 || lines.length !== payloads.length) throw Error(`BLOCKED: deep-hook match (${binary}) must answer each of the ${payloads.length} lines: ${shown(r)}`);
  return lines.map((l, i) => {
    const o = parseObject(l);
    if (!o || !Array.isArray(o.matched) || !Array.isArray(o.denials)) throw Error(`BLOCKED: deep-hook match's line ${i + 1} isn't a reading: ${l.slice(0, 300)}`);
    return { matched: o.matched.map(String), denials: o.denials.map(String), unread: o.unread === true };
  });
}
