import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export type Json = Record<string, unknown>;
export interface Run { command: string; exit: number | null; signal: string | null; stdout: string; stderr: string }
export interface Hooked { event: string; phase: 'hub' | 'away'; tool?: string; input?: Json; heavy: boolean; runs: Run[] }
interface Ev { kind: string; session?: string; log_pos: number }
interface Facts { versions: string[]; hookTimeouts: { defaultMs: number; perHook: Record<string, number> }; events: { versions: Record<string, Json> } }

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const FACTS = join(REPO, 'adapters/claude-code.facts.json');
const STAND_IN = fileURLToPath(new URL('./fixtures/claude-code.mjs', import.meta.url));
const MODEL = 'claude-haiku-5-5';

export const ISSUE_HOOKS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUse', 'PostToolUseFailure', 'Stop', 'StopFailure', 'SessionEnd'];
const RECORDED: Record<string, number> = { 'session.start': 2, 'user.ask': 3, 'tool.before': 1, 'permission.request': 1, 'tool.after': 1, 'agent.stop': 1, 'session.end': 2 };

export function blocked(why: string): never {
  throw Error(`BLOCKED: ${why}`);
}

const sleep = (ms: number): void => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); // deadline: paces the record poll below, which the clock bounds
};

export const isObj = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

const facts = (): Facts => JSON.parse(readFileSync(FACTS, 'utf8')) as Facts;

function ran(command: string, args: string[], o: { cwd: string; env: NodeJS.ProcessEnv; timeout: number }): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd: o.cwd, env: o.env, stdio: ['ignore', 'pipe', 'pipe'], timeout: o.timeout });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (text: string) => { stdout += text; });
    child.stderr.setEncoding('utf8').on('data', (text: string) => { stderr += text; });
    child.on('error', (error) => done({ code: null, stdout, stderr: `${stderr}${error.message}` }));
    child.on('close', (code) => done({ code, stdout, stderr }));
  });
}

function git(cwd: string, env: NodeJS.ProcessEnv, ...args: string[]): void {
  const r = spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, env, encoding: 'utf8' });
  if (r.status !== 0) blocked(`git ${args.join(' ')} failed in the scratch repo: ${r.stderr}`);
}

const builtHook = (): string | undefined => ['release', 'debug'].map((profile) => join(REPO, 'target', profile, 'deep-hook')).find((path) => existsSync(path));

export const updatedInputOf = (run: Run): Json | undefined => {
  const out = parsed(run.stdout);
  const specific = out && isObj(out.hookSpecificOutput) ? out.hookSpecificOutput : undefined;
  return specific && isObj(specific.updatedInput) ? specific.updatedInput : undefined;
};

export function parsed(stdout: string): Json | undefined {
  const text = stdout.trim();
  if (!text.startsWith('{')) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    return isObj(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

class ClaudeCode {
  private readonly waiting: ((line: Json) => void)[] = [];
  private gone = false;
  private constructor(readonly child: ChildProcess) {
    createInterface({ input: child.stdout! }).on('line', (line) => this.waiting.shift()?.(JSON.parse(line) as Json));
    child.once('exit', () => {
      this.gone = true;
      for (const wake of this.waiting.splice(0)) wake({});
    });
  }
  static start(cwd: string, env: NodeJS.ProcessEnv): ClaudeCode {
    return new ClaudeCode(spawn(process.execPath, [STAND_IN], { cwd, env, stdio: ['pipe', 'pipe', 'inherit'] }));
  }
  async send(event: string, payload: Json, defaultMs: number): Promise<Run[]> {
    if (this.gone) blocked(`the Claude Code stand-in exited before ${event}`);
    const reply = new Promise<Json>((done) => this.waiting.push(done));
    this.child.stdin!.write(`${JSON.stringify({ event, payload, defaultMs })}\n`);
    const line = await reply;
    if (!Array.isArray(line.runs)) blocked(`the Claude Code stand-in gave no answer for ${event}`);
    return line.runs as Run[];
  }
}

export class World {
  readonly tmp: string;
  readonly home: string;
  readonly repo: string;
  readonly env: NodeJS.ProcessEnv;
  readonly version: string;
  session = randomUUID();
  transcript: string;
  readonly first: string;
  readonly hooked: Hooked[] = [];
  readonly installed = new Set<string>();
  private phase: 'hub' | 'away' = 'hub';
  private hub: { child: ChildProcess; socket: string; stderr: () => string } | undefined;
  private claude: ClaudeCode | undefined;
  private parent: string | null = null;
  private prompt: string | undefined;

  private constructor() {
    if (!existsSync(CLI)) blocked(`${CLI} isn't built, so deep setup and deep hub can't run; run npm run build`);
    if (!builtHook()) blocked(`no deep-hook is built under ${join(REPO, 'target')}, so DeepBuild's entries have nothing to run; run cargo build -p deep-hook`);
    const listed = facts().versions;
    const newest = listed[listed.length - 1];
    if (!newest) blocked(`${FACTS} lists no Claude Code version`);
    this.version = newest;
    this.tmp = realpathSync(mkdtempSync(join(tmpdir(), 'd18r-')));
    this.home = join(this.tmp, 'h');
    this.repo = join(this.tmp, 'r');
    const bin = join(this.tmp, 'b');
    for (const dir of [this.home, this.repo, bin]) mkdirSync(dir, { recursive: true });
    writeFileSync(join(bin, 'claude'), `#!/bin/sh\nif [ "$1" = "--version" ]; then echo "${this.version} (Claude Code)"; exit 0; fi\nexit 1\n`);
    chmodSync(join(bin, 'claude'), 0o755);
    const env: NodeJS.ProcessEnv = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (!/^(DEEP_|XDG_|CLAUDE|CODEX|GIT_|OTEL_|ANTHROPIC_|OPENAI_|VITEST|NODE_OPTIONS$|NODE_TEST_CONTEXT$)/.test(key)) env[key] = value;
    }
    Object.assign(env, {
      HOME: this.home, XDG_CONFIG_HOME: join(this.home, '.config'), XDG_CACHE_HOME: join(this.home, '.cache'), SHELL: '/bin/sh', LC_ALL: 'C',
      PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`, DEEP_HUB_TEST_CONFIRM: join(this.tmp, 'confirm'),
    });
    this.env = env;
    this.first = this.session;
    this.transcript = this.transcriptOf(this.session);
    mkdirSync(dirname(this.transcript), { recursive: true });
  }

  private transcriptOf(session: string): string {
    return join(this.home, '.claude', 'projects', this.repo.replace(/[^A-Za-z0-9]/g, '-'), `${session}.jsonl`);
  }

  nextSession(): void {
    this.session = randomUUID();
    this.transcript = this.transcriptOf(this.session);
    this.parent = null;
    this.prompt = undefined;
  }

  static async open(): Promise<World> {
    const w = new World();
    try {
      git(w.repo, w.env, 'init', '-q', '-b', 'main');
      writeFileSync(join(w.repo, 'CLAUDE.md'), '# Notes\n\nKeep notes in notes.txt.\n');
      writeFileSync(join(w.repo, 'Cargo.toml'), '[package]\nname = "notes"\nversion = "0.1.0"\nedition = "2021"\n');
      git(w.repo, w.env, 'add', '-A');
      git(w.repo, w.env, 'commit', '-q', '-m', 'Start the notes crate');
      await w.startHub();
      await w.setUp();
      w.claude = ClaudeCode.start(w.repo, w.env);
      return w;
    } catch (error) {
      await w.close();
      throw error;
    }
  }

  private async startHub(): Promise<void> {
    const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: this.tmp, env: this.env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let stderr = '';
    child.stderr!.setEncoding('utf8').on('data', (text: string) => { stderr = (stderr + text).slice(-20_000); });
    this.hub = { child, socket: '', stderr: () => stderr };
    const ready = await new Promise<Json | undefined>((done) => {
      let out = '';
      child.stdout!.setEncoding('utf8').on('data', (text: string) => {
        if (out.includes('\n')) return;
        out += text;
        const at = out.indexOf('\n');
        if (at < 0) return;
        try { done(JSON.parse(out.slice(0, at)) as Json); } catch { done(undefined); }
      });
      child.once('exit', () => done(undefined));
    });
    if (!ready || ready.ready !== true || typeof ready.socket !== 'string') blocked(`deep hub run didn't say it was ready: ${stderr.slice(-2000)}`);
    this.hub.socket = ready.socket;
  }

  private async setUp(): Promise<void> {
    const r = await ran(process.execPath, [CLI, 'setup'], { cwd: this.repo, env: this.env, timeout: 300_000 });
    if (r.code !== 0) blocked(`deep setup exited ${r.code}: ${r.stdout.slice(-1500)} ${r.stderr.slice(-1500)}`);
    const hooks = this.settingsHooks();
    for (const [event, groups] of Object.entries(hooks)) if (entriesOf(groups).some((e) => isOurs(e) && e.asyncRewake !== true && e.async !== true)) this.installed.add(event);
    const missing = ISSUE_HOOKS.filter((event) => !this.installed.has(event));
    if (missing.length) blocked(`deep setup wrote no DeepBuild entry for ${missing.join(', ')} into ${join(this.home, '.claude', 'settings.json')}`);
    const listed = Object.keys(facts().events.versions[this.version] ?? {});
    const unsendable = [...this.installed].filter((event) => !listed.includes(event));
    if (unsendable.length) blocked(`deep setup installs DeepBuild entries for ${unsendable.join(', ')}, which the facts for Claude Code ${this.version} name no payload for, so this session can't send them and their replies would go unread`);
  }

  private settingsHooks(): Json {
    const file = join(this.home, '.claude', 'settings.json');
    if (!existsSync(file)) blocked(`deep setup wrote no ${file}`);
    const settings: unknown = JSON.parse(readFileSync(file, 'utf8'));
    return isObj(settings) && isObj(settings.hooks) ? settings.hooks : {};
  }

  private entry(body: Json): void {
    const uuid = randomUUID();
    const line = { parentUuid: this.parent, isSidechain: false, ...body, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.repo, sessionId: this.session, version: this.version, gitBranch: 'main' };
    appendFileSync(this.transcript, `${JSON.stringify(line)}\n`);
    this.parent = uuid;
  }

  private said(content: Json[], stop: string): void {
    this.entry({ type: 'assistant', message: { model: MODEL, id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 12, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 20 } } });
  }

  async hook(event: string, fields: Json, call?: { tool: string; input: Json; heavy?: boolean }): Promise<Hooked> {
    if (!this.claude) blocked('the Claude Code stand-in never started');
    const timeouts = facts().hookTimeouts;
    const payload: Json = {
      session_id: this.session, transcript_path: this.transcript, cwd: this.repo,
      ...(this.prompt ? { prompt_id: this.prompt, permission_mode: 'default' } : {}),
      hook_event_name: event, ...fields,
    };
    const runs = await this.claude.send(event, payload, timeouts.perHook[event] ?? timeouts.defaultMs);
    const hooked: Hooked = { event, phase: this.phase, ...(call ? { tool: call.tool, input: call.input } : {}), heavy: call?.heavy === true, runs: runs.filter((r) => r.command.includes('deep-hook')) };
    this.hooked.push(hooked);
    return hooked;
  }

  async start(source = 'startup'): Promise<Hooked> {
    const start = await this.hook('SessionStart', { source, model: MODEL });
    await this.hook('InstructionsLoaded', { file_path: join(this.repo, 'CLAUDE.md'), memory_type: 'Project', load_reason: 'session_start' });
    return start;
  }

  async typed(prompt: string): Promise<void> {
    this.prompt = randomUUID();
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: prompt }, permissionMode: 'default', origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
    await this.hook('UserPromptSubmit', { prompt });
  }

  async call(tool: string, input: Json, o: { heavy?: boolean; asks?: boolean; during?: () => Promise<void>; fails?: string; response?: unknown } = {}): Promise<void> {
    const id = `toolu_${randomBytes(12).toString('hex')}`;
    this.said([{ type: 'tool_use', id, name: tool, input }], 'tool_use');
    const pre = await this.hook('PreToolUse', { tool_name: tool, tool_input: input, tool_use_id: id }, { tool, input, ...(o.heavy ? { heavy: true } : {}) });
    const result = (content: string, error: boolean) => this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content, is_error: error }] } });
    if (pre.runs.some((r) => r.exit === 2)) return result(pre.runs.map((r) => r.stderr).join('\n'), true);
    const rewritten = pre.runs.map(updatedInputOf).find((u) => u !== undefined);
    const runs = rewritten ?? input;
    if (o.asks) {
      const asked = await this.hook('PermissionRequest', { tool_name: tool, tool_input: runs, permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] }, { tool, input: runs });
      if (asked.runs.some((r) => r.exit === 2 || /"behavior"\s*:\s*"deny"/.test(r.stdout))) return result('The user denied this.', true);
      await this.hook('Notification', { message: 'Claude needs your permission to use Write', notification_type: 'permission_prompt' });
    }
    await o.during?.();
    if (o.fails !== undefined) {
      await this.hook('PostToolUseFailure', { tool_name: tool, tool_input: runs, tool_use_id: id, error: o.fails, duration_ms: 40 });
      return result(o.fails, true);
    }
    await this.hook('PostToolUse', { tool_name: tool, tool_input: runs, tool_response: o.response ?? { stdout: '', stderr: '', interrupted: false, isImage: false, noOutputExpected: false }, tool_use_id: id, duration_ms: 40 });
    result(typeof o.response === 'string' ? o.response : JSON.stringify(o.response ?? ''), false);
  }

  async stop(message: string): Promise<Hooked> {
    this.said([{ type: 'text', text: message }], 'end_turn');
    return this.hook('Stop', { stop_hook_active: false, last_assistant_message: message, background_tasks: [], session_crons: [] });
  }

  async end(reason: string): Promise<void> {
    await this.hook('SessionEnd', { reason });
    this.prompt = undefined;
  }

  async subagentStopped(message: string): Promise<void> {
    const agent = randomBytes(9).toString('hex').slice(0, 17);
    const path = join(dirname(this.transcript), this.session, 'subagents', `agent-${agent}.jsonl`);
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, `${JSON.stringify({ parentUuid: null, isSidechain: true, agentId: agent, type: 'assistant', message: { model: MODEL, id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content: [{ type: 'text', text: message }], stop_reason: 'end_turn', usage: { input_tokens: 8, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 6 } }, uuid: randomUUID(), timestamp: new Date().toISOString(), cwd: this.repo, sessionId: this.session, version: this.version })}\n`);
    await this.hook('SubagentStop', { stop_hook_active: false, agent_id: agent, agent_type: 'general-purpose', agent_transcript_path: path, last_assistant_message: message });
  }

  async recorded(): Promise<void> {
    if (!this.hub) blocked('no hub was started');
    let missing: string[] = Object.keys(RECORDED);
    for (const end = Date.now() + 60_000; Date.now() < end;) {
      const kinds = (await this.events()).filter((e) => e.session === this.first).map((e) => e.kind);
      missing = Object.entries(RECORDED).filter(([kind, least]) => kinds.filter((k) => k === kind).length < least).map(([kind, least]) => `${least} ${kind}`);
      if (!missing.length) return;
      sleep(250); // deadline: paces a poll of the record bounded at 60 s
    }
    blocked(`the record holds fewer than ${missing.join(', ')} events for session ${this.first}, its first part and its resume together, so these replies may be deep-hook's own with the hub away, not the hub's; hub stderr: ${this.hub.stderr().slice(-1500)}`);
  }

  private async events(): Promise<Ev[]> {
    const token = readFileSync(join(this.home, '.deepbuild', 'control.token'), 'utf8').trim();
    const out: Ev[] = [];
    let after = 0;
    for (;;) {
      const result = await this.control('events.read', { after, limit: 1000 }, token);
      const events = Array.isArray(result.events) ? result.events as Ev[] : typeof result.events === 'string' ? JSON.parse(result.events) as Ev[] : [];
      if (!events.length) return out;
      out.push(...events);
      after = events[events.length - 1]!.log_pos;
    }
  }

  private control(method: string, params: Json, token: string): Promise<Json> {
    const socket = this.hub!.socket;
    return new Promise((done, fail) => {
      const sock = connect(socket);
      let buffer = '';
      let step = 0;
      sock.setEncoding('utf8');
      sock.on('error', (error) => fail(Error(`BLOCKED: the hub's socket ${socket} refused ${method}: ${error.message}`)));
      sock.on('close', () => fail(Error(`BLOCKED: the hub closed its socket before it answered ${method}`)));
      sock.on('data', (text: string) => {
        buffer += text;
        for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
          const line = parsed(buffer.slice(0, at)) ?? {};
          buffer = buffer.slice(at + 1);
          if (step === 0) {
            step = 1;
            sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
          } else if (step === 1 && ('role' in line || 'error' in line)) {
            if (line.role !== 'cli') return fail(Error(`BLOCKED: the hub refused the cli hello: ${JSON.stringify(line)}`));
            step = 2;
            sock.write(`${JSON.stringify({ v: 1, id: method, method, params })}\n`);
          } else if (step === 2 && line.id === method) {
            sock.destroy();
            if (!isObj(line.result)) return fail(Error(`BLOCKED: ${method} refused: ${JSON.stringify(line.error ?? line)}`));
            return done(line.result);
          }
        }
      });
    });
  }

  async stopHub(): Promise<void> {
    const hub = this.hub?.child;
    if (!hub) blocked('no hub was started');
    const exited = async (): Promise<void> => {
      if (alive(hub)) await Promise.race([new Promise((done) => hub.once('exit', done)), new Promise((done) => setTimeout(done, 15_000).unref())]); // deadline: a hub that outlives a signal this long is signalled again or BLOCKED
    };
    stop(hub, true, 'SIGTERM');
    await exited();
    stop(hub, true, 'SIGKILL');
    await exited();
    if (alive(hub)) blocked('the hub was still running after SIGKILL, so the hub-away replies could be its own');
    this.phase = 'away';
  }

  async close(): Promise<void> {
    const claude = this.claude?.child;
    const hub = this.hub?.child;
    claude?.stdin?.end();
    if (claude) stop(claude, false, 'SIGTERM');
    if (hub) stop(hub, true, 'SIGTERM');
    const running = [claude, hub].filter((c): c is ChildProcess => c !== undefined && alive(c));
    await Promise.race([Promise.all(running.map((c) => new Promise((done) => c.once('exit', done)))), new Promise((done) => setTimeout(done, 15_000).unref())]); // deadline: a process that outlives SIGTERM this long gets SIGKILL
    if (claude && alive(claude)) stop(claude, false, 'SIGKILL');
    if (hub) stop(hub, true, 'SIGKILL');
    rmSync(this.tmp, { recursive: true, force: true });
  }
}

const entriesOf = (groups: unknown): Json[] => (Array.isArray(groups) ? groups : []).flatMap((g) => (isObj(g) && Array.isArray(g.hooks) ? g.hooks.filter(isObj) : []));
const isOurs = (entry: Json): boolean => `${String(entry.command ?? '')} ${Array.isArray(entry.args) ? entry.args.join(' ') : ''}`.includes('deep-hook');

const alive = (child: ChildProcess): boolean => child.exitCode === null && child.signalCode === null;

function stop(child: ChildProcess, group: boolean, name: NodeJS.Signals): void {
  if (child.pid === undefined) return;
  try {
    if (!alive(child)) return;
    if (group) process.kill(-child.pid, name);
    else child.kill(name);
  } catch {
    if (alive(child)) child.kill(name);
  }
}
