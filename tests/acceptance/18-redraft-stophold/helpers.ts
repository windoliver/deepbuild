import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const FACTS = join(REPO, 'adapters/claude-code.facts.json');
const STAND_IN = fileURLToPath(new URL('./fixtures/claude.mjs', import.meta.url));
const NODE = process.execPath;

export type Line = { [key: string]: any };
export const blocked = (message: string): Error => Error(`BLOCKED: ${message}`);
const parseObject = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};

export function builtOrBlocked(): void {
  if (!existsSync(CLI)) throw blocked(`the deep CLI is not built at ${CLI}: run npm run build --workspaces first`);
  if (!['release', 'debug'].some((profile) => existsSync(join(REPO, 'target', profile, 'deep-hook')))) {
    throw blocked(`no deep-hook is built under ${join(REPO, 'target')}, which deep setup installs: run cargo build --locked -p deep-hook first`);
  }
}

const made: string[] = [];
const owned: ChildProcess[] = [];
const exited = (child: ChildProcess): Promise<void> => new Promise((done) => {
  if (child.exitCode !== null || child.signalCode !== null) done();
  else child.once('exit', () => done());
});
export function within<T>(work: Promise<T>, ms: number): Promise<{ done: true; value: T } | { done: false }> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    work.then((value) => ({ done: true as const, value })),
    // deadline: bounds how long the test waits on this step; past it the step reads as not done
    new Promise<{ done: false }>((done) => { timer = setTimeout(() => done({ done: false }), ms); }),
  ]).finally(() => clearTimeout(timer));
}
async function stopOwned(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) return;
  try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill('SIGTERM'); }
  if ((await within(exited(child), 10_000)).done) return;
  try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
  await exited(child);
}
export async function cleanup(): Promise<void> {
  for (const child of owned.splice(0).reverse()) await stopOwned(child);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export interface World { tmp: string; home: string; root: string; bin: string; repo: string; env: NodeJS.ProcessEnv; settings: string }
const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN', 'AWS_BEARER_TOKEN_BEDROCK'];
function cleanEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|CLAUDE|CODEX|GIT_|XDG_|OTEL_)/.test(key) || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  return env;
}
function git(w: { tmp: string }, cwd: string, ...args: string[]): void {
  execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, stdio: ['ignore', 'pipe', 'pipe'],
    env: { PATH: '/usr/bin:/bin', HOME: w.tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
}
const covered = (): string => {
  const versions = (JSON.parse(readFileSync(FACTS, 'utf8')) as { versions: string[] }).versions;
  return versions[versions.length - 1]!;
};

export function makeWorld(): World {
  const tmp = realpathSync(mkdtempSync('/tmp/dh18sh-'));
  made.push(tmp);
  const home = join(tmp, 'h');
  const bin = join(tmp, 'bin');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(bin);
  for (const name of ['launchctl', 'systemctl']) writeFileSync(join(bin, name), '#!/bin/sh\nexit 0\n');
  writeFileSync(join(bin, 'claude'), `#!/bin/sh\nif [ "$1" = --version ]; then echo '${covered()} (Claude Code)'; fi\nexit 0\n`);
  writeFileSync(join(bin, 'deep'), `#!/bin/sh\nexec '${NODE}' '${CLI}' "$@"\n`);
  for (const name of ['launchctl', 'systemctl', 'claude', 'deep']) chmodSync(join(bin, name), 0o755);
  symlinkSync(NODE, join(bin, 'node'));
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const dir = join(tmp, 'banner');
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeFileSync(join(dir, 'src', 'banner.js'), "module.exports = { colour: 'grey' };\n");
  writeFileSync(join(dir, 'README.md'), '# banner\n');
  git({ tmp }, dir, 'init', '-q', '-b', 'main');
  git({ tmp }, dir, 'add', '.');
  git({ tmp }, dir, 'commit', '-q', '-m', 'Start the banner');
  const repo = realpathSync(dir);
  writeFileSync(join(home, '.claude.json'), `${JSON.stringify({ hasCompletedOnboarding: true, numStartups: 3, projects: { [repo]: { allowedTools: [], hasTrustDialogAccepted: true } } }, null, 2)}\n`);
  const env: NodeJS.ProcessEnv = {
    ...cleanEnv(),
    HOME: home, SHELL: '/bin/sh', LC_ALL: 'C',
    PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin`,
    DEEP_HUB_TEST_CONFIRM: confirm,
  };
  return { tmp, home, root: join(home, '.deepbuild'), bin, repo, env, settings: join(home, '.claude', 'settings.json') };
}

export interface Ran { code: number | null; stdout: string; stderr: string }
export function run(args: string[], w: World, cwd: string, ms: number): Promise<Ran> {
  const child = spawn(NODE, [CLI, ...args], { cwd, env: w.env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  owned.push(child);
  let stdout = '';
  let stderr = '';
  child.stdout!.setEncoding('utf8').on('data', (d: string) => { stdout += d; });
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
  return within(exited(child), ms).then(async (r) => {
    if (!r.done) {
      await stopOwned(child);
      throw blocked(`deep ${args.join(' ')} did not finish within ${ms} ms: ${stderr.slice(-1500)}`);
    }
    return { code: child.exitCode, stdout, stderr };
  });
}

export interface Hub { child: ChildProcess; socket: string; root: string; output(): string }
export async function startHub(w: World): Promise<Hub> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: w.env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  owned.push(child);
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { out += d; });
  const first = new Promise<Line | undefined>((done) => {
    let head = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      head += d;
      if (head.includes('\n')) done(parseObject(head.split('\n')[0]!));
    });
    child.once('exit', () => done(undefined));
  });
  const ready = await within(first, 120_000);
  if (!ready.done || ready.value?.['ready'] !== true) throw blocked(`the hub did not start: ${out.slice(-2000)}`);
  return { child, socket: String(ready.value['socket'] ?? join(w.root, 'hub.sock')), root: w.root, output: () => out };
}
export async function stopHub(hub: Hub): Promise<void> {
  await stopOwned(hub.child);
}

export function control(hub: Hub, method: string, params: Line = {}): Promise<Line> {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((done, fail) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
    // deadline: a socket call the hub never answers fails after 60 s instead of hanging
    const timer = setTimeout(() => { sock.destroy(); fail(Error(`no reply to ${method} within 60 s`)); }, 60_000);
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); fail(error); });
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      let at: number;
      while ((at = buffer.indexOf('\n')) >= 0) {
        const line = parseObject(buffer.slice(0, at));
        buffer = buffer.slice(at + 1);
        if (step === 0) {
          step = 1;
          sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        } else if (step === 1 && line?.['role'] !== undefined) {
          step = 2;
          sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
        } else if (step === 2 && line?.['id'] === 1) {
          clearTimeout(timer);
          sock.destroy();
          if (line['error']) fail(Error(`${method} refused: ${JSON.stringify(line['error'])}`));
          else done((line['result'] ?? {}) as Line);
        }
      }
    });
  });
}

export async function setUp(w: World): Promise<void> {
  const first = await startHub(w);
  const setup = await run(['setup'], w, w.repo, 300_000);
  await stopHub(first);
  if (setup.code !== 0) throw blocked(`deep setup must exit 0 and write DeepBuild's entries into ${w.settings}; it exited ${setup.code}: ${(setup.stderr + setup.stdout).slice(-2000)}`);
  if (ourStops(readSettings(w)).length !== 1) throw blocked(`deep setup wrote no single foreground Stop entry running deep-hook into ${w.settings}: ${JSON.stringify(readSettings(w)['hooks']?.['Stop'] ?? null).slice(0, 1500)}`);
}
function readSettings(w: World): Line {
  return parseObject(readFileSync(w.settings, 'utf8')) ?? {};
}
function ourStops(settings: Line): Line[] {
  const groups: Line[] = Array.isArray(settings['hooks']?.['Stop']) ? settings['hooks']['Stop'] : [];
  return groups.flatMap((g) => (Array.isArray(g?.['hooks']) ? (g['hooks'] as Line[]) : []))
    .filter((h) => typeof h['command'] === 'string' && h['command'].includes('deep-hook') && !h['async'] && !h['asyncRewake']);
}
export function setStopTimeout(w: World, seconds: number): void {
  const settings = readSettings(w);
  const stops = ourStops(settings);
  if (stops.length !== 1) throw blocked(`${w.settings} holds ${stops.length} foreground Stop entries running deep-hook, not one`);
  stops[0]!['timeout'] = seconds;
  const partial = `${w.settings}.edit`;
  writeFileSync(partial, `${JSON.stringify(settings, null, 2)}\n`);
  renameSync(partial, w.settings);
}

export function stringsIn(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(stringsIn);
  if (value && typeof value === 'object') return Object.values(value as Line).flatMap(stringsIn);
  return [];
}
export const STOP_HOLD = /\bstop[ -]hold\b/i;
export const seconds = (text: string, n: number): number => (text.match(new RegExp(`(?<![\\d.])${n}\\s?(?:s|sec|secs|seconds?)\\b`, 'g')) ?? []).length;

export async function hubReadings(hub: Hub): Promise<string[]> {
  const health = await control(hub, 'health');
  return stringsIn(health).filter((s) => STOP_HOLD.test(s));
}
export interface DoctorItem { level: string; code: string; evidence: string; item: string }
export async function doctorStopHold(w: World): Promise<{ items: DoctorItem[]; all: number }> {
  const ran = await run(['doctor', '--json'], w, w.repo, 300_000);
  const items = ran.stdout.split('\n').flatMap((raw) => {
    const line = parseObject(raw);
    return line ? [line] : [];
  });
  if (!items.length) throw blocked(`deep doctor --json printed no item (exit ${ran.code}): ${(ran.stderr + ran.stdout).slice(-1500)}`);
  const ours = items.filter((i) => STOP_HOLD.test(String(i['item'] ?? '').replaceAll('_', ' ')) || STOP_HOLD.test(String(i['evidence'] ?? '')))
    .map((i) => ({ level: String(i['level']), code: String(i['code']), evidence: String(i['evidence'] ?? ''), item: String(i['item']) }));
  return { items: ours, all: items.length };
}

export interface HookRun { command: string; background: boolean; timeout: number; code: number | null; signal: string | null; stdout: string; stderr: string; timedOut: boolean; reply: Line | null }
export interface Fired { started: Promise<Line>; ran: Promise<HookRun[]> }
export class Claude {
  private readonly child: ChildProcess;
  private next = 0;
  private readonly waiting = new Map<number, { started?: (line: Line) => void; ran: (line: Line) => void }>();
  readonly session = randomUUID();
  readonly transcript: string;
  constructor(private readonly w: World) {
    const env = { ...w.env };
    delete env['DEEP_HUB_TEST_CONFIRM'];
    const projects = join(w.home, '.claude', 'projects', w.repo.replace(/[^0-9A-Za-z]/g, '-'));
    mkdirSync(projects, { recursive: true });
    this.transcript = join(projects, `${this.session}.jsonl`);
    this.child = spawn(NODE, [STAND_IN, FACTS], { cwd: w.repo, env, stdio: ['pipe', 'pipe', 'inherit'], detached: true });
    owned.push(this.child);
    createInterface({ input: this.child.stdout! }).on('line', (raw) => {
      const line = parseObject(raw);
      const n = Number(line?.['n']);
      const waiter = this.waiting.get(n);
      if (!line || !waiter) return;
      if (line['started'] !== undefined && waiter.started) {
        waiter.started(line);
        delete waiter.started;
        return;
      }
      this.waiting.delete(n);
      waiter.ran(line);
    });
  }
  private send(command: Line, started?: (line: Line) => void): Promise<Line> {
    const n = ++this.next;
    return new Promise((ran) => {
      this.waiting.set(n, started ? { started, ran } : { ran });
      this.child.stdin!.write(`${JSON.stringify({ ...command, n })}\n`);
    });
  }
  payload(extra: Line = {}): Line {
    return { session_id: this.session, transcript_path: this.transcript, cwd: this.w.repo, permission_mode: 'default', ...extra };
  }
  fire(event: string, extra: Line = {}): Fired {
    let started!: (line: Line) => void;
    const first = new Promise<Line>((done) => { started = done; });
    const ran = this.send({ op: 'hook', event, payload: this.payload(extra) }, started).then((line) => {
      if (line['error']) throw blocked(`the Claude Code stand-in could not run the ${event} hooks: ${line['error']}`);
      return line['ran'] as HookRun[];
    });
    return { started: first, ran };
  }
  async hook(event: string, extra: Line = {}): Promise<HookRun[]> {
    return this.fire(event, extra).ran;
  }
  async mcp(message: Line): Promise<Line> {
    const line = await this.send({ op: 'mcp', message });
    if (line['error']) throw blocked(String(line['error']));
    return (line['reply'] ?? {}) as Line;
  }
  async exit(): Promise<void> {
    await this.hook('SessionEnd', { reason: 'prompt_input_exit' });
    this.child.stdin!.write(`${JSON.stringify({ op: 'exit' })}\n`);
    await within(exited(this.child), 10_000);
  }
}

export async function openAsk(claude: Claude): Promise<string> {
  await claude.hook('SessionStart', { source: 'startup', model: 'claude-sonnet-5-6' });
  await claude.hook('UserPromptSubmit', { prompt: 'Make the banner a colour I like; ask me which before you change it.' });
  const init = await claude.mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: covered() } } });
  if (!init['result']) throw blocked(`the deepbuild MCP server refused initialize: ${JSON.stringify(init).slice(0, 1500)}`);
  await claude.mcp({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const args = {
    kind: 'choice', question: 'Which colour should the banner be?',
    options: [{ id: 'teal', label: 'Teal' }, { id: 'amber', label: 'Amber' }],
    recommended: null, steps: null, where: null, why: null, check: null, thread: null, subject: null,
  };
  const toolUse = `toolu_${claude.session.replaceAll('-', '').slice(0, 20)}`;
  await claude.hook('PreToolUse', { tool_name: 'mcp__deepbuild__deep_ask', tool_input: args, tool_use_id: toolUse });
  const asked = await claude.mcp({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'deep_ask', arguments: args } });
  await claude.hook('PostToolUse', { tool_name: 'mcp__deepbuild__deep_ask', tool_input: args, tool_use_id: toolUse, tool_response: asked['result'] ?? null });
  const handle = /ask:[0-9A-Za-z]+/.exec(JSON.stringify(asked))?.[0];
  if (!handle) throw blocked(`deep_ask returned no ask handle, so no ask is open for the stop to carry: ${JSON.stringify(asked).slice(0, 1500)}`);
  return handle;
}

export async function answer(hub: Hub, ask: string, option: string): Promise<void> {
  await control(hub, 'ask.answer', { ask, option }).catch((error: unknown) => {
    throw blocked(`the hub took no answer to ${ask}, so what the stop carries can't be judged: ${error instanceof Error ? error.message : String(error)}`);
  });
}

export function blockOf(runs: readonly HookRun[]): string | undefined {
  for (const r of runs) {
    if (r.timedOut || r.signal) continue;
    if (r.code === 2) return r.stderr;
    if (r.code === 0 && r.reply?.['decision'] === 'block') return String(r.reply['reason'] ?? '');
  }
  return undefined;
}
export const decisionsOf = (runs: readonly HookRun[]): unknown[] => runs.flatMap((r) => (r.reply && 'decision' in r.reply ? [r.reply['decision']] : []));
export const shownRuns = (runs: readonly HookRun[]): string => JSON.stringify(runs.map((r) => ({ command: r.command.slice(-40), code: r.code, signal: r.signal, timedOut: r.timedOut, timeout: r.timeout, reply: r.reply, stderr: r.stderr.slice(0, 400) })));
