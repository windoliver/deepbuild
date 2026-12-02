import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
export const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');
export const DESIGN = join(REPO, 'docs/technical-design.md');

export function requireBuilt(): void {
  const missing = [DEEP_HOOK, CLI].filter((file) => !existsSync(file));
  if (missing.length) throw Error(`BLOCKED: build first (cargo build --locked -p deep-hook; npm run build --workspaces); missing ${missing.map((f) => f.replace(REPO, '')).join(', ')}`);
}

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh3920-'));
  made.push(dir);
  return dir;
}

export function childEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|GH_|GROK_|CURSOR_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|AWS_)|^NODE_OPTIONS$/.test(key)) continue;
    env[key] = value;
  }
  env.HOME = home;
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.XDG_CACHE_HOME = join(home, '.cache');
  env.PATH = `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`;
  env.LC_ALL = 'C';
  return env;
}

export function homeWithShippedRules(): { home: string; work: string } {
  const base = tempDir();
  const home = join(base, 'h');
  const work = join(base, 'w');
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  mkdirSync(work, { recursive: true });
  writeFileSync(join(home, '.deepbuild', 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  return { home, work };
}

export interface Ran { code: number | null; stdout: string; stderr: string }
export function run(command: string, args: readonly string[], o: { env: NodeJS.ProcessEnv; cwd: string; input: string }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: o.cwd, env: o.env, stdio: ['pipe', 'pipe', 'pipe'], timeout: 30_000, killSignal: 'SIGKILL' });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    child.stdin.on('error', () => undefined);
    child.stdin.end(o.input);
  });
}
export const shown = (r: Ran) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(0, 600))}, stderr ${JSON.stringify(r.stderr.slice(0, 600))}`;

export function claudeCodeBashHook(home: string, work: string, command: string): Promise<Ran> {
  const session = randomUUID();
  const transcript = join(home, '.claude', 'projects', 'w', `${session}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  const payload = { session_id: session, transcript_path: transcript, cwd: work, hook_event_name: 'PreToolUse', permission_mode: 'default', tool_name: 'Bash', tool_input: { command }, tool_use_id: `toolu_${randomBytes(12).toString('hex')}` };
  return run(DEEP_HOOK, ['claude-code', 'PreToolUse'], { env: childEnv(home), cwd: work, input: JSON.stringify(payload) });
}

export function verdict(r: Ran): 'deny' | 'allow' | 'other' {
  let said: unknown;
  try {
    const out = JSON.parse(r.stdout.trim()) as { hookSpecificOutput?: { permissionDecision?: unknown }; decision?: unknown };
    said = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  } catch {
    said = undefined;
  }
  if (r.code === 2 || said === 'deny' || said === 'block') return 'deny';
  if (r.code === 0 && (said === undefined || said === 'allow')) return 'allow';
  return 'other';
}

export interface Hub { pid: number; socket: string; child: ChildProcess }
const hubs: Hub[] = [];
const exited = (child: ChildProcess) => child.exitCode !== null || child.signalCode !== null;

export async function startHub(home: string): Promise<Hub> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const lines = createInterface({ input: child.stdout! });
  const first = await Promise.race([
    once(lines, 'line', { signal: AbortSignal.timeout(120_000) }).then(([line]) => String(line), () => ''),
    once(child, 'exit').then(() => ''),
  ]);
  let ready: { ready?: unknown; pid?: unknown; socket?: unknown } = {};
  try { ready = JSON.parse(first) as typeof ready; } catch { ready = {}; }
  const hub = { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket ?? join(home, '.deepbuild', 'hub.sock')), child };
  hubs.push(hub);
  if (ready.ready !== true) throw Error(`BLOCKED: deep hub run didn't start: ${first} ${err.slice(-1500)}`);
  return hub;
}

export function pauseHub(hub: Hub): void {
  process.kill(hub.pid, 'SIGSTOP');
}

export function socketAccepts(socket: string): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = net.connect(socket);
    sock.once('connect', () => { sock.destroy(); resolve(true); });
    sock.once('error', () => resolve(false));
  });
}

async function stopHub(hub: Hub): Promise<void> {
  for (const pid of new Set([hub.pid, hub.child.pid!])) {
    try { process.kill(pid, 'SIGCONT'); } catch { continue; }
    try { process.kill(pid, 'SIGTERM'); } catch { continue; }
  }
  if (exited(hub.child)) return;
  const gone = await once(hub.child, 'exit', { signal: AbortSignal.timeout(15_000) }).then(() => true, () => false);
  if (gone) return;
  for (const pid of new Set([hub.pid, hub.child.pid!])) {
    try { process.kill(pid, 'SIGKILL'); } catch { continue; }
  }
}

export async function cleanup(): Promise<void> {
  for (const hub of hubs.splice(0)) await stopHub(hub);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function designSentences(...headings: string[]): string[] {
  const lines = readFileSync(DESIGN, 'utf8').split('\n');
  return headings.flatMap((heading) => {
    const at = lines.findIndex((line) => line.startsWith(`### ${heading}`));
    if (at < 0) throw Error(`docs/technical-design.md has no section ${heading}`);
    let end = at + 1;
    while (end < lines.length && !/^#{1,3} /.test(lines[end]!)) end++;
    return lines.slice(at + 1, end).join('\n').split(/(?<=[.!?])\s+|\n+/);
  });
}
