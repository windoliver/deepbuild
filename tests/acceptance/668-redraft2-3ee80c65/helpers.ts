import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CRITERION = '#668.3ee80c65';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
const SERVICE_MANAGER = fileURLToPath(new URL('./fixtures/service-manager.mjs', import.meta.url));
const FACTS = join(REPO, 'adapters/claude-code.facts.json');
export const REMOVED_EVENT = 'PreToolUse';
const OWN_COMMAND_MARK = 'own-hook.log';

export type Json = { [key: string]: any };
export interface Ran { code: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string; timedOut: boolean }
export interface DoctorItem { item: string; agent: string; code: string; level: string; evidence: string; fix: string }
export interface DoctorRun { plain: Ran; json: Ran; items: DoctorItem[] }

export const coveredClaudeVersion = (): string => {
  const versions = (JSON.parse(readFileSync(FACTS, 'utf8')) as { versions: string[] }).versions;
  return versions[versions.length - 1]!;
};

const tempDirs: string[] = [];
const startedPids = new Set<number>();
const serviceStates: string[] = [];

export function shown(r: Ran): string {
  return `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}${r.timedOut ? ', killed at its deadline' : ''}, stdout ${JSON.stringify(r.stdout.slice(0, 4000))}, stderr ${JSON.stringify(r.stderr.slice(0, 2000))}`;
}

export function run(command: string, args: readonly string[], o: { env: NodeJS.ProcessEnv; cwd: string; input?: string; timeoutMs: number; detached?: boolean; started?: (pid: number) => void }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: o.cwd, env: o.env, stdio: ['pipe', 'pipe', 'pipe'], detached: o.detached ?? false });
    if (child.pid) {
      startedPids.add(child.pid);
      o.started?.(child.pid);
    }
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    // deadline: a command that never ends is killed so the test fails naming it instead of hanging
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, o.timeoutMs);
    child.on('error', (error) => { stderr += String(error); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (child.pid) startedPids.delete(child.pid);
      resolve({ code, signal, stdout, stderr, timedOut });
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(o.input ?? '');
  });
}

function sendKill(target: number): boolean {
  try {
    process.kill(target, 'SIGKILL');
    return true;
  } catch {
    return false;
  }
}

function killGroupAndPid(pid: number): void {
  sendKill(-pid);
  sendKill(pid);
}

export function cleanup(): void {
  for (const state of serviceStates.splice(0)) {
    const file = join(state, 'started.pids');
    if (!existsSync(file)) continue;
    for (const pid of readFileSync(file, 'utf8').split('\n').map(Number).filter((n) => n > 0)) killGroupAndPid(pid);
  }
  for (const pid of [...startedPids]) killGroupAndPid(pid);
  startedPids.clear();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}

export interface Machine {
  tmp: string;
  home: string;
  bin: string;
  workspace: string;
  canvasTarget: string;
  ownHookLog: string;
  env: NodeJS.ProcessEnv;
}

const BILLING_KEYS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY'];

function writeExecutable(file: string, text: string): void {
  writeFileSync(file, text);
  chmodSync(file, 0o755);
}

export function settingsFile(m: Machine): string {
  return join(m.home, '.claude', 'settings.json');
}

export function readSettings(m: Machine): Json {
  return JSON.parse(readFileSync(settingsFile(m), 'utf8')) as Json;
}

function writeSettings(m: Machine, settings: Json): void {
  writeFileSync(settingsFile(m), `${JSON.stringify(settings, null, 2)}\n`);
}

export function ownHookCommand(m: Machine): string {
  return `printf '%s\\n' "$(date +%s)" >> '${m.ownHookLog}'`;
}

const isOwn = (command: unknown): boolean => typeof command === 'string' && command.includes(OWN_COMMAND_MARK);

export function makeMachine(): Machine {
  const tmp = realpathSync(mkdtempSync('/tmp/d668r2-'));
  tempDirs.push(tmp);
  const home = join(tmp, 'h');
  const bin = join(tmp, 'bin');
  const workspace = join(tmp, 'checkout-web');
  const canvasTarget = join(tmp, 'no-canvas-build');
  const ownHookLog = join(tmp, OWN_COMMAND_MARK);
  for (const dir of [join(home, '.claude'), bin, workspace, canvasTarget]) mkdirSync(dir, { recursive: true });
  symlinkSync(NODE, join(bin, 'node'));
  const signedIn = JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'max' });
  writeExecutable(join(bin, 'claude'), [
    '#!/bin/sh',
    `if [ "$1" = --version ]; then printf '%s (Claude Code)\\n' '${coveredClaudeVersion()}'; exit 0; fi`,
    `if [ "$1" = auth ] && [ "$2" = status ]; then printf '%s\\n' '${signedIn}'; exit 0; fi`,
    'exit 0',
    '',
  ].join('\n'));
  writeExecutable(join(bin, 'loginctl'), [
    '#!/bin/sh',
    'for word in "$@"; do if [ "$word" = show-user ]; then printf "yes\\n"; exit 0; fi; done',
    'exit 0',
    '',
  ].join('\n'));
  const serviceState = join(tmp, 'service-manager');
  serviceStates.push(serviceState);
  writeExecutable(join(bin, 'service-manager'), `#!/bin/sh\nexec '${NODE}' '${SERVICE_MANAGER}' '${serviceState}' "$@"\n`);
  writeFileSync(join(tmp, 'confirmed'), 'confirmed\n');
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || key.startsWith('TMUX') || key === 'NODE_OPTIONS' || BILLING_KEYS.includes(key)) continue;
    env[key] = value;
  }
  Object.assign(env, {
    HOME: home,
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_CACHE_HOME: join(home, '.cache'),
    SHELL: '/bin/sh',
    PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin`,
    LC_ALL: 'C',
    DEEP_HUB_LAUNCHER: join(bin, 'service-manager'),
    DEEP_HUB_TEST_LOGINCTL: join(bin, 'loginctl'),
    DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirmed'),
    DEEP_DOCTOR_CANVAS_TARGET: canvasTarget,
  });
  const m: Machine = { tmp, home, bin, workspace, canvasTarget, ownHookLog, env };
  writeSettings(m, { hooks: { [REMOVED_EVENT]: [{ matcher: 'Bash', hooks: [{ type: 'command', command: ownHookCommand(m) }] }] } });
  makeCheckoutWeb(m);
  return m;
}

const GIT_IDENTITY = { GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Checkout Dev', GIT_AUTHOR_EMAIL: 'dev@example.invalid', GIT_COMMITTER_NAME: 'Checkout Dev', GIT_COMMITTER_EMAIL: 'dev@example.invalid' };

function makeCheckoutWeb(m: Machine): void {
  writeFileSync(join(m.workspace, 'package.json'), `${JSON.stringify({ name: 'checkout-web', private: true, type: 'module', scripts: { test: 'node checkout.test.mjs' } }, null, 2)}\n`);
  writeFileSync(join(m.workspace, 'cart.mjs'), 'export const total = (items) => items.reduce((sum, item) => sum + item.price, 0);\n');
  writeFileSync(join(m.workspace, 'checkout.test.mjs'), [
    "import { total } from './cart.mjs';",
    'const got = total([{ price: 300, quantity: 2 }, { price: 150, quantity: 1 }]);',
    "if (got !== 750) { console.error(`checkout total: expected 750, got ${got}`); process.exit(1); }",
    "console.log('checkout total: ok');",
    '',
  ].join('\n'));
  const git = (...args: string[]) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args], { cwd: m.workspace, env: { ...m.env, ...GIT_IDENTITY }, stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'Checkout web with a cart total');
}

export function deep(m: Machine, args: readonly string[], timeoutMs = 600_000): Promise<Ran> {
  return run(NODE, [CLI, ...args], { env: m.env, cwd: m.workspace, timeoutMs });
}

let hookBuild: Promise<void> | undefined;
export function buildDeepHook(): Promise<void> {
  hookBuild ??= run('cargo', ['build', '--locked', '-q', '-p', 'deep-hook'], { env: process.env, cwd: REPO, timeoutMs: 1_800_000 }).then((r) => {
    if (r.code !== 0) throw Error(`${CRITERION} BLOCKED: deep-hook, which deep setup's entries run, didn't build: ${shown(r)}`);
  });
  return hookBuild;
}

export async function setUp(m: Machine): Promise<Ran> {
  if (!existsSync(CLI)) throw Error(`${CRITERION} BLOCKED: the deep CLI isn't built at ${CLI}; run npm run build --workspaces first`);
  await buildDeepHook();
  const r = await deep(m, ['setup'], 1_800_000);
  if (r.code !== 0) throw Error(`${CRITERION} BLOCKED: deep setup must exit 0 before its doctor is read: ${shown(r)}`);
  return r;
}

function parsedObject(raw: string): Json | undefined {
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Json : undefined;
  } catch {
    return undefined;
  }
}

export async function doctor(m: Machine): Promise<DoctorRun> {
  const plain = await deep(m, ['doctor']);
  const json = await deep(m, ['doctor', '--json']);
  const items = json.stdout.split('\n').flatMap((raw) => {
    const line = parsedObject(raw);
    return line && typeof line.item === 'string' && typeof line.level === 'string' ? [line as DoctorItem] : [];
  });
  return { plain, json, items };
}

export const itemShown = (i: DoctorItem): string => `${i.item} ${i.level} (${i.code}): ${i.evidence} | fix: ${i.fix}`;
export const failedItems = (d: DoctorRun): DoctorItem[] => d.items.filter((i) => i.level === 'fail');

interface HookEntry { event: string; matcher: unknown; hook: Json }

function entriesOf(settings: Json): HookEntry[] {
  const hooks = (settings.hooks ?? {}) as Record<string, unknown>;
  return Object.entries(hooks).flatMap(([event, groups]) => (Array.isArray(groups) ? groups : []).flatMap((group: Json) =>
    (Array.isArray(group?.hooks) ? group.hooks : []).map((hook: Json) => ({ event, matcher: group.matcher, hook }))));
}

export const deepBuildEntries = (settings: Json): HookEntry[] => entriesOf(settings).filter((e) => !isOwn(e.hook.command));
export const ownEntries = (settings: Json): HookEntry[] => entriesOf(settings).filter((e) => isOwn(e.hook.command));

export function removeDeepBuildEntryByHand(m: Machine, event: string): Json[] {
  const settings = readSettings(m);
  const groups = settings.hooks?.[event];
  if (!Array.isArray(groups)) return [];
  const removed: Json[] = [];
  const kept = groups.map((group: Json) => ({
    ...group,
    hooks: (Array.isArray(group.hooks) ? group.hooks : []).filter((hook: Json) => {
      if (isOwn(hook.command)) return true;
      removed.push(hook);
      return false;
    }),
  })).filter((group: Json) => group.hooks.length > 0);
  if (kept.length) settings.hooks[event] = kept;
  else delete settings.hooks[event];
  writeSettings(m, settings);
  return removed;
}

const TOOL_EVENTS = new Set(['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest']);

function matches(matcher: unknown, event: string, payload: Json): boolean {
  if (matcher === undefined || matcher === null || matcher === '' || matcher === '*') return true;
  const subject = TOOL_EVENTS.has(event) ? payload.tool_name : event === 'SessionStart' ? payload.source : event === 'SessionEnd' ? payload.reason : undefined;
  if (typeof subject !== 'string') return true;
  try { return new RegExp(`^(?:${String(matcher)})$`).test(subject); } catch { return String(matcher) === subject; }
}

export interface HookRun { event: string; command: string; own: boolean; ran: Ran }

export class ScriptedClaudeSession {
  readonly id = randomUUID();
  readonly transcript: string;
  private promptId: string | undefined;
  readonly runs: HookRun[] = [];
  private readonly background: Promise<HookRun>[] = [];
  private readonly backgroundPids: number[] = [];
  private readonly m: Machine;

  constructor(m: Machine) {
    this.m = m;
    this.transcript = join(m.home, '.claude', 'projects', m.workspace.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
  }

  private appendTranscript(entry: Json): void {
    const line = { parentUuid: null, isSidechain: false, uuid: randomUUID(), timestamp: new Date().toISOString(), sessionId: this.id, cwd: this.m.workspace, version: coveredClaudeVersion(), userType: 'external', entrypoint: 'sdk-cli', ...entry };
    writeFileSync(this.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
  }

  private payload(event: string, extra: Json = {}): Json {
    const base: Json = { session_id: this.id, transcript_path: this.transcript, cwd: this.m.workspace, hook_event_name: event, permission_mode: 'default' };
    if (this.promptId && event !== 'SessionStart') base.prompt_id = this.promptId;
    return { ...base, ...extra };
  }

  async fire(event: string, extra: Json = {}): Promise<HookRun[]> {
    const payload = this.payload(event, extra);
    const env = { ...this.m.env, CLAUDE_PROJECT_DIR: this.m.workspace };
    const fired = entriesOf(readSettings(this.m)).filter((e) => e.event === event && e.hook.type === 'command' && matches(e.matcher, event, payload));
    const foreground: Promise<HookRun>[] = [];
    for (const e of fired) {
      const command = String(e.hook.command);
      const timeoutMs = (typeof e.hook.timeout === 'number' ? e.hook.timeout : 600) * 1000;
      const inBackground = e.hook.async === true || e.hook.asyncRewake === true;
      const started = run('/bin/sh', ['-c', command], { env, cwd: this.m.workspace, input: `${JSON.stringify(payload)}\n`, timeoutMs, detached: true, started: (pid) => { if (inBackground) this.backgroundPids.push(pid); } })
        .then((ran) => ({ event, command, own: isOwn(command), ran }));
      if (inBackground) this.background.push(started);
      else foreground.push(started);
    }
    const done = await Promise.all(foreground);
    this.runs.push(...done);
    return done;
  }

  async prompt(text: string): Promise<void> {
    this.promptId = randomUUID();
    this.appendTranscript({ type: 'user', promptId: this.promptId, message: { role: 'user', content: text }, promptSource: 'typed' });
    await this.fire('UserPromptSubmit', { prompt: text });
  }

  async bash(command: string, description: string): Promise<Ran> {
    const toolUseId = `toolu_${randomBytes(12).toString('hex')}`;
    const input = { command, description };
    this.appendTranscript({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: toolUseId, name: 'Bash', input }] } });
    await this.fire('PreToolUse', { tool_name: 'Bash', tool_input: input, tool_use_id: toolUseId });
    const ran = await run('/bin/sh', ['-c', command], { env: { ...this.m.env, ...GIT_IDENTITY }, cwd: this.m.workspace, timeoutMs: 120_000 });
    const output = `${ran.stdout}${ran.stderr}`;
    this.appendTranscript({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolUseId, content: output, is_error: ran.code !== 0 }] } });
    if (ran.code === 0) await this.fire('PostToolUse', { tool_name: 'Bash', tool_input: input, tool_use_id: toolUseId, tool_response: { stdout: ran.stdout, stderr: ran.stderr, interrupted: false, isImage: false } });
    else await this.fire('PostToolUseFailure', { tool_name: 'Bash', tool_input: input, tool_use_id: toolUseId, error: `Exit code ${ran.code}\n${output}`, is_interrupt: false });
    return ran;
  }

  async edit(file: string, oldString: string, newString: string): Promise<void> {
    const toolUseId = `toolu_${randomBytes(12).toString('hex')}`;
    const path = join(this.m.workspace, file);
    const input = { file_path: path, old_string: oldString, new_string: newString, replace_all: false };
    this.appendTranscript({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: toolUseId, name: 'Edit', input }] } });
    await this.fire('PreToolUse', { tool_name: 'Edit', tool_input: input, tool_use_id: toolUseId });
    writeFileSync(path, readFileSync(path, 'utf8').replace(oldString, newString));
    this.appendTranscript({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolUseId, content: `The file ${path} has been updated.` }] } });
    await this.fire('PostToolUse', { tool_name: 'Edit', tool_input: input, tool_use_id: toolUseId, tool_response: { filePath: path, oldString, newString, replaceAll: false } });
  }

  async end(): Promise<HookRun[]> {
    this.appendTranscript({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'The checkout total counts quantities now, and the fix is committed.' }] } });
    await this.fire('Stop', { stop_hook_active: false, last_assistant_message: 'The checkout total counts quantities now, and the fix is committed.' });
    await this.fire('SessionEnd', { reason: 'other' });
    for (const pid of this.backgroundPids) killGroupAndPid(pid);
    return Promise.all(this.background);
  }
}

export async function runCheckoutSession(m: Machine): Promise<{ session: ScriptedClaudeSession; failing: Ran; passing: Ran; commit: Ran }> {
  const session = new ScriptedClaudeSession(m);
  await session.fire('SessionStart', { source: 'startup', model: 'claude-sonnet-4-5' });
  await session.prompt('The checkout test fails: the total ignores quantities. Run the test, fix cart.mjs, run the tests again and commit.');
  const failing = await session.bash('node checkout.test.mjs', 'Run the failing checkout test');
  await session.edit('cart.mjs', 'sum + item.price', 'sum + item.price * item.quantity');
  const passing = await session.bash('node checkout.test.mjs', 'Run the checkout test again');
  const commit = await session.bash("git add -A && git commit -q -m 'Count quantities in the checkout total' && git rev-parse HEAD", 'Commit the fix');
  await session.end();
  return { session, failing, passing, commit };
}

export function fixCommands(fix: string): string[][] {
  const quoted = [...fix.matchAll(/`(deep\s[^`]+)`/g)].map((match) => match[1]!);
  const named = quoted.length ? quoted : [...fix.matchAll(/(?<![\w./~-])(deep\s+[a-z][a-z-]*)/g)].map((match) => match[1]!);
  return named.map((command) => command.trim().split(/\s+/).slice(1));
}
