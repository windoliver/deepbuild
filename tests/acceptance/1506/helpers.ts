import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
export const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1506-'));
  made.push(dir);
  return dir;
}
export function removeTempDirs(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function makeHomeWithDefaultRules(): string {
  const home = join(tempDir(), 'h');
  mkdirSync(join(home, '.deepbuild'), { recursive: true });
  writeFileSync(join(home, '.deepbuild', 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  return home;
}

export function childEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|AWS_)/.test(key) || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  env.HOME = home;
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.LC_ALL = 'C';
  return env;
}

export interface Ran { code: number | null; stdout: string; stderr: string; timedOut: boolean }
export function runProgram(command: string, args: readonly string[], o: { env: NodeJS.ProcessEnv; cwd: string; input?: string; timeoutMs?: number }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: o.cwd, env: o.env, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    // deadline: kills a child that hangs past its bound, so the test fails on its reading instead of hanging
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, o.timeoutMs ?? 30_000);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${String(error)}`, timedOut }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr, timedOut }); });
    child.stdin.on('error', () => undefined);
    child.stdin.end(o.input ?? '');
  });
}

export function requireDeepHook(): void {
  if (!existsSync(DEEP_HOOK)) throw Error(`BLOCKED: no deep-hook at target/debug/deep-hook; run cargo build --locked -p deep-hook first`);
}

export interface Checkout { path: string; git(args: string[]): string }
function checkoutAt(path: string, home: string): Checkout {
  return { path, git: (args) => execFileSync('git', args, { cwd: path, env: childEnv(home), encoding: 'utf8' }).trim() };
}
export function makeRepoWithLinkedWorktree(home: string): { main: Checkout; linked: Checkout } {
  const dir = tempDir();
  const main = checkoutAt(join(dir, 'repo'), home);
  mkdirSync(main.path);
  main.git(['init', '-q', '-b', 'main']);
  main.git(['config', 'user.email', 'test@example.com']);
  main.git(['config', 'user.name', 'test']);
  writeFileSync(join(main.path, 'README'), 'base\n');
  main.git(['add', 'README']);
  main.git(['commit', '-q', '-m', 'base']);
  const linkedPath = join(dir, 'linked');
  main.git(['worktree', 'add', '-q', '-b', 'wt', linkedPath]);
  return { main, linked: checkoutAt(linkedPath, home) };
}
export const gitPathIn = (c: Checkout, rel: string): string => {
  const p = c.git(['rev-parse', '--git-path', rel]);
  return p.startsWith('/') ? p : join(c.path, p);
};

export interface Session { id: string; cwd: string; transcript: string }
export function newSession(home: string, cwd: string): Session {
  const id = randomUUID();
  const transcript = join(home, '.claude/projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  return { id, cwd, transcript };
}
type Body = Record<string, unknown>;
function preToolUse(s: Session, name: string, input: Body): Body {
  return {
    session_id: s.id, transcript_path: s.transcript, cwd: s.cwd, hook_event_name: 'PreToolUse', permission_mode: 'default',
    tool_name: name, tool_input: input, tool_use_id: `toolu_${randomBytes(12).toString('hex')}`,
  };
}
export const writeCall = (s: Session, filePath: string): Body => preToolUse(s, 'Write', { file_path: filePath, content: 'echo planted\n' });
export const bashCall = (s: Session, command: string): Body => preToolUse(s, 'Bash', { command });

export function runDeepHook(home: string, s: Session, body: Body): Promise<Ran> {
  return runProgram(DEEP_HOOK, ['claude-code', 'PreToolUse'], { cwd: s.cwd, env: childEnv(home), input: JSON.stringify(body), timeoutMs: 30_000 });
}
export function decisionOf(r: Ran): 'deny' | 'allow' | 'other' {
  let said: unknown;
  try {
    const out = JSON.parse(r.stdout.trim() || '{}') as { hookSpecificOutput?: { permissionDecision?: string }; decision?: string };
    said = out.hookSpecificOutput?.permissionDecision ?? out.decision;
  } catch {
    said = undefined;
  }
  if (r.code === 2 || said === 'deny' || said === 'block') return 'deny';
  if (r.code === 0 && (said === undefined || said === 'allow')) return 'allow';
  return 'other';
}
export const shownRun = (r: Ran) => `exit ${r.code}${r.timedOut ? ' (timed out)' : ''}, stdout ${JSON.stringify(r.stdout.slice(0, 400))}, stderr ${JSON.stringify(r.stderr.slice(0, 400))}`;
export const denialText = (r: Ran) => `${r.stdout}\n${r.stderr}`;
export const withTilde = (home: string, text: string) => text.split(home).join('~');

export interface WritePattern { entry: string; pattern: string; anchor: 'home' | 'checkout'; rel: string }
function writeMatchesOf(match: unknown): string[] {
  if (typeof match === 'string') return match.startsWith('write:') ? [match.slice('write:'.length)] : [];
  if (Array.isArray(match)) return match.flatMap(writeMatchesOf);
  if (match && typeof match === 'object') return Object.values(match).flatMap(writeMatchesOf);
  return [];
}
function globMatches(glob: string, path: string): boolean {
  const re = new RegExp(`^${glob.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')}$`);
  return re.test(path);
}
export function failClosedWritePatterns(): WritePattern[] {
  const rules = JSON.parse(readFileSync(DEFAULT_RULES, 'utf8')) as { entries: Record<string, { match: unknown; fail_closed?: boolean }> };
  const found: WritePattern[] = [];
  for (const [entry, e] of Object.entries(rules.entries)) {
    if (e.fail_closed !== true) continue;
    for (const text of writeMatchesOf(e.match)) {
      const words = text.split(/\s+/).filter(Boolean);
      const negated = words.filter((w) => w.startsWith('!')).map((w) => w.slice(1));
      for (const pattern of words.filter((w) => !w.startsWith('!'))) {
        if (pattern.startsWith('/')) continue;
        const home = pattern === '~' || pattern.startsWith('~/');
        const rel = (home ? pattern.replace(/^~\/?/, '') : pattern).replace(/\*\*?/g, 'x');
        if (!rel || negated.some((n) => globMatches(n, pattern.replace(/\*\*?/g, 'x')))) continue;
        found.push({ entry, pattern, anchor: home ? 'home' : 'checkout', rel });
      }
    }
  }
  return found.filter((p) => !found.some((q) => q.anchor === p.anchor && q.rel.startsWith(`${p.rel}/`)));
}

export async function waitFor<T>(probe: () => Promise<T | undefined>, ms: number): Promise<T | undefined> {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = await probe();
    if (value !== undefined || Date.now() > deadline) return value;
    // deadline: the pause between two reads of the record, which has no event to await; the poll's own bound ends it
    await new Promise<void>((resolve) => setTimeout(resolve, 200));
  }
}
