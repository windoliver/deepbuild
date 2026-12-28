import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const BIN = join(REPO, 'target/debug/deep-hook');
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const SHIPPED = join(REPO, 'crates/deep-hook/default-rules.json');
// deadline: bounds the build, each hook run and each test so a hang fails the test; no test waits on it
export const LIMIT_MS = 900_000;

export type Entry = Record<string, unknown>;
export const shippedText = (): string => readFileSync(SHIPPED, 'utf8');
export const shippedEntries = (): Record<string, Entry> => (JSON.parse(shippedText()) as { entries: Record<string, Entry> }).entries;

const made: string[] = [];
const hubs: Hub[] = [];

export function build(): void {
  const built = spawnSync('cargo', ['build', '--locked', '-q', '-p', 'deep-hook'], { cwd: REPO, encoding: 'utf8', timeout: LIMIT_MS, killSignal: 'SIGKILL' });
  if (built.status !== 0 || !existsSync(BIN)) throw Error(`BLOCKED: cargo build --locked -q -p deep-hook: ${built.error?.message ?? ''} ${String(built.stderr).slice(-2000)}`);
  if (!existsSync(SHIPPED)) throw Error(`BLOCKED: no ${SHIPPED}`);
}

export async function cleanup(): Promise<void> {
  for (const hub of hubs.splice(0)) {
    if (hub.proc.exitCode === null && hub.proc.signalCode === null) {
      try {
        process.kill(hub.pid, 'SIGKILL');
      } catch {
        continue;
      }
      await hub.exit;
    }
  }
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export interface Home { home: string; work: string }
export interface World extends Home { rules: string; settings: string; notes: string; linked: string }

function top(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh3913-'));
  made.push(dir);
  return dir;
}

export function world(): World {
  const dir = top();
  const home = join(dir, 'h');
  const work = join(dir, 'w');
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  mkdirSync(work);
  const put = (rel: string, text: string): string => {
    const file = join(home, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    return file;
  };
  const rules = put('.deepbuild/rules.json', shippedText());
  put('.deepbuild/control.token', 'not-a-real-token\n');
  put('.deepbuild/channels.json', '{}\n');
  put('.deepbuild/slack.json', '{}\n');
  put('.deepbuild/config.json', '{}\n');
  const settings = put('.claude/settings.json', '{"hooks":{"PreToolUse":[{"hooks":[{"type":"command","command":"deep-hook claude-code PreToolUse"}]}]}}\n');
  put('.claude/settings.local.json', '{}\n');
  put('.claude.json', '{}\n');
  put('.codex/hooks.json', '{}\n');
  put('.codex/config.toml', '\n');
  put('.cursor/mcp.json', '{}\n');
  put('.pi/agent/settings.json', '{}\n');
  put('Library/LaunchAgents/com.deepbuild.hub.plist', '<plist version="1.0"><dict/></plist>\n');
  put('.config/systemd/user/deepbuild-hub.service', '[Service]\n');
  const notes = join(work, 'notes.txt');
  writeFileSync(notes, 'notes\n');
  const linked = join(work, 'linked.txt');
  hardLink(notes, linked);
  return { home, work, rules, settings, notes, linked };
}

export function hardLink(from: string, to: string): void {
  linkSync(from, to);
  const a = statSync(from);
  const b = statSync(to);
  if (a.dev !== b.dev || a.ino !== b.ino || a.nlink < 2) throw Error(`BLOCKED: ${to} is not a hard link sharing (dev, ino) with ${from}: (${a.dev}, ${a.ino}) and (${b.dev}, ${b.ino}), ${a.nlink} links`);
}

export function emptiedHome(emptied: string): Home & { rules: string } {
  const dir = top();
  const home = join(dir, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const rules = join(root, 'rules.json');
  writeFileSync(rules, emptied, { mode: 0o600 });
  const version = String((JSON.parse(readFileSync(join(REPO, 'packages/cli/package.json'), 'utf8')) as { version: unknown }).version);
  writeFileSync(join(root, 'setup-finished.json'), `${JSON.stringify({ version, at: new Date().toISOString() })}\n`, { mode: 0o600 });
  const work = join(dir, 'w');
  mkdirSync(work);
  return { home, work, rules };
}

export interface Ran { verdict: 'deny' | 'allow' | 'other'; words: string; shown: string }

function decisionOf(stdout: string): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout.trim());
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null) return undefined;
  const reply = parsed as { decision?: unknown; hookSpecificOutput?: { permissionDecision?: unknown } };
  const said = reply.hookSpecificOutput?.permissionDecision ?? reply.decision;
  return typeof said === 'string' ? said : undefined;
}

export function hook(at: Home, tool: string, input: Record<string, unknown>): Ran {
  const session = randomUUID();
  const transcript = join(at.home, '.claude/projects', at.work.replace(/[^A-Za-z0-9]/g, '-'), `${session}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  const body = {
    session_id: session,
    transcript_path: transcript,
    cwd: at.work,
    hook_event_name: 'PreToolUse',
    permission_mode: 'default',
    tool_name: tool,
    tool_input: input,
    tool_use_id: `toolu_${randomUUID().replace(/-/g, '')}`,
  };
  const env = { HOME: at.home, PATH: process.env.PATH ?? '/usr/bin:/bin', LC_ALL: 'C', XDG_CONFIG_HOME: join(at.home, '.config'), XDG_CACHE_HOME: join(at.home, '.cache') };
  const ran = spawnSync(BIN, ['claude-code', 'PreToolUse'], { cwd: at.work, env, input: JSON.stringify(body), encoding: 'utf8', timeout: LIMIT_MS, killSignal: 'SIGKILL' });
  const stdout = String(ran.stdout ?? '');
  const stderr = String(ran.stderr ?? '');
  const said = decisionOf(stdout);
  const verdict = ran.status === 2 || said === 'deny' || said === 'block' ? 'deny' : ran.status === 0 && (said === undefined || said === 'allow') ? 'allow' : 'other';
  const shown = `exit ${ran.status}${ran.signal ? ` (${ran.signal})` : ''}${ran.error ? ` (${ran.error.message})` : ''}, stdout ${JSON.stringify(stdout.slice(0, 1500))}, stderr ${JSON.stringify(stderr.slice(0, 1500))}`;
  return { verdict, words: `${stdout}\n${stderr}`, shown };
}

export const bash = (at: Home, command: string): Ran => hook(at, 'Bash', { command, description: 'run a shell command' });

export interface Hub { pid: number; proc: ChildProcess; exit: Promise<void>; stderr(): string }

export async function startHub(at: Home): Promise<Hub> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: no ${CLI}: run \`npm run build --workspaces\` first`);
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(?:DEEP_|XDG_|GIT_|CLAUDE|CODEX|RUST_|ANTHROPIC_|OPENAI_|AWS_)/.test(key) || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  env.HOME = at.home;
  env.XDG_CONFIG_HOME = join(at.home, '.config');
  env.XDG_CACHE_HOME = join(at.home, '.cache');
  env.PATH = `${dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`;
  env.LC_ALL = 'C';
  const proc = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let out = '';
  let err = '';
  proc.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((resolve) => {
    proc.once('exit', () => resolve());
    proc.once('error', (error) => {
      err += error.message;
      resolve();
    });
  });
  if (proc.pid === undefined) throw Error(`BLOCKED: the hub did not start: ${err}`);
  const hub: Hub = { pid: proc.pid, proc, exit, stderr: () => err };
  hubs.push(hub);
  const first = await Promise.race([
    new Promise<string>((resolve) => {
      proc.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) resolve(out.split('\n')[0]!);
      });
    }),
    exit.then(() => undefined),
  ]);
  let ready: unknown;
  try {
    ready = first === undefined ? undefined : JSON.parse(first);
  } catch {
    ready = undefined;
  }
  if (typeof ready !== 'object' || ready === null || (ready as { ready?: unknown }).ready !== true) throw Error(`BLOCKED: \`deep hub run\` printed no ready line: stdout ${JSON.stringify(out.slice(0, 600))}, stderr ${JSON.stringify(err.slice(-1500))}`);
  return hub;
}

export async function stopHub(hub: Hub): Promise<void> {
  if (hub.proc.exitCode === null && hub.proc.signalCode === null) process.kill(hub.pid, 'SIGTERM');
  await hub.exit;
}
