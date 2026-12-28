// Hub-side tools for the claims group (README, The surface under test). The world, the hub process and the record read
// back through its socket come from tests/acceptance/29/h-d.ts (harness, imported). The session here is this folder's
// own, after h-d.ts's Session (same repo, same license), because a claim through `deep_claim` needs the session's own
// Claude Code process to be the parent of its `deep mcp` too, and h-d.ts's agent fixture starts only deep-hook. Nothing
// here stands in for DeepBuild: every reading comes from the real hub, deep-hook and `deep mcp`.

import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  allEvents, childEnv, CLI, COVERED, decision, DEEP_HOOK, lockedFor, NODE, own, parseObject, said, shown, sleep,
  type Ev, type Hub, type Line, type Ran, type World,
} from '../29/h-d.ts';

const AGENT = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));

class Agent {
  private n = 0;
  private buffer = '';
  private readonly pending = new Map<number, (r: Ran) => void>();
  constructor(private readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = parseObject(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
        if (!line || typeof line.n !== 'number') continue;
        if ('pid' in line && !('code' in line)) { own(Number(line.pid)); continue; }
        const done = this.pending.get(line.n);
        this.pending.delete(line.n);
        done?.(line as unknown as Ran);
      }
    });
    child.on('exit', () => {
      for (const [n, done] of [...this.pending]) {
        this.pending.delete(n);
        done({ code: null, signal: null, stdout: '', stderr: "the session's agent process exited", ms: 0, timedOut: false, ended: Date.now() });
      }
    });
  }
  run(cmd: string | undefined, args: readonly string[], cwd: string, input: string, timeoutMs: number): Promise<Ran> {
    const n = ++this.n;
    return new Promise((resolve) => {
      this.pending.set(n, resolve);
      this.child.stdin!.write(`${JSON.stringify({ n, ...(cmd ? { cmd } : {}), args, cwd, input, timeoutMs })}\n`);
    });
  }
}

let calls = 0;
const assistant = (content: Line[], stop: string): Line => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });

export function git(w: World, args: readonly string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd: w.repo, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: w.tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}
export const headOf = (w: World): string => git(w, ['rev-parse', 'HEAD']);

/** A Claude Code session: its transcript, its own Claude Code process, its hooks through deep-hook and its `deep mcp`. */
export class Session {
  readonly id = randomUUID();
  readonly cwd: string;
  readonly transcript: string;
  private prompt: string | undefined;
  private parent: string | null = null;
  private turn = 0;
  private readonly agent: Agent;
  constructor(readonly w: World) {
    this.cwd = w.repo;
    this.transcript = join(w.home, '.claude/projects', w.repo.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
    const child = spawn(NODE, [AGENT, DEEP_HOOK], { cwd: w.tmp, env: childEnv(w.home, { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: w.repo }), stdio: ['pipe', 'pipe', 'ignore'] });
    own(child.pid);
    child.stdin!.on('error', () => undefined);
    this.agent = new Agent(child);
  }
  entry(value: Line): void {
    const uuid = randomUUID();
    const line = { parentUuid: this.parent, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.cwd, sessionId: this.id, version: COVERED, gitBranch: 'main' };
    this.parent = uuid;
    writeFileSync(this.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
  }
  async hook(event: string, fields: Line = {}, timeoutMs = 150_000): Promise<Ran> {
    const body: Line = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, permission_mode: 'default', ...(this.prompt && event !== 'SessionStart' ? { prompt_id: this.prompt } : {}), ...fields };
    return this.agent.run(undefined, ['claude-code', event], this.cwd, JSON.stringify(body), timeoutMs);
  }
  async start(): Promise<void> {
    this.prompt = undefined;
    const r = await this.hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    if (r.code !== 0) throw Error(`BLOCKED: the SessionStart hook must end with exit 0: ${shown(r)}`);
  }
  private async submit(text: string, entry: Line): Promise<void> {
    this.prompt = randomUUID();
    this.turn += 1;
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: text }, turnPosition: { promptIndex: 0, turnIndex: this.turn }, ...entry });
    const r = await this.hook('UserPromptSubmit', { prompt: text });
    if (r.code !== 0 && r.code !== 2) throw Error(`BLOCKED: the UserPromptSubmit hook must end with exit 0: ${shown(r)}`);
  }
  /** A prompt you typed. */
  typed(text: string): Promise<void> {
    return this.submit(text, { origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
  }
  /** A message from another Claude Code session (turnOrigin peer, hostInjected): a turn no person began. */
  peer(text: string, from = 'local_8f6f9e9a-898e-4858-aefe-44dfc1b77684'): Promise<void> {
    return this.submit(text, { isMeta: true, promptSource: 'system', queueSkipSlashCommands: true, queueSkipAttachments: true, turnOrigin: 'peer', origin: { kind: 'peer', from, hostInjected: true } });
  }
  /** One tool call: tool_use entry, PreToolUse; when allowed, `effect` (it may answer the tool's response), tool_result entry, PostToolUse. */
  async call(tool_name: string, tool_input: Line, o: { response?: unknown; effect?: () => unknown } = {}): Promise<{ allowed: boolean; before: Ran; response?: unknown }> {
    const id = `toolu_${randomBytes(10).toString('hex')}${++calls}`;
    this.entry(assistant([{ type: 'tool_use', id, name: tool_name, input: tool_input }], 'tool_use'));
    const before = await this.hook('PreToolUse', { tool_name, tool_input, tool_use_id: id });
    if (decision(before) !== 'allow') return { allowed: false, before };
    const effected = await o.effect?.();
    const response = effected ?? o.response ?? { stdout: '', stderr: '', interrupted: false, isImage: false };
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: JSON.stringify(response) }] }, toolUseResult: response });
    await this.hook('PostToolUse', { tool_name, tool_input, tool_use_id: id, tool_response: response, duration_ms: 40 });
    return { allowed: true, before, response };
  }
  async read(file: string): Promise<void> {
    const path = join(this.cwd, file);
    const content = readFileSync(path, 'utf8');
    const lines = content.split('\n').length;
    const r = await this.call('Read', { file_path: path }, { response: { type: 'text', file: { filePath: path, content, numLines: lines, startLine: 1, totalLines: lines } } });
    if (!r.allowed) throw Error(`BLOCKED: the Read of ${file} must be allowed: ${shown(r.before)}`);
  }
  async edit(file: string, from: string, to: string): Promise<void> {
    const path = join(this.cwd, file);
    const r = await this.call('Edit', { file_path: path, old_string: from, new_string: to, replace_all: false }, {
      response: { filePath: path, oldString: from, newString: to, replaceAll: false, structuredPatch: [], userModified: false },
      effect: () => { writeFileSync(path, readFileSync(path, 'utf8').replace(from, to)); return undefined; },
    });
    if (!r.allowed) throw Error(`BLOCKED: the Edit of ${file} must be allowed: ${shown(r.before)}`);
  }
  /** A Bash call; `effect` does what the command does here (the test plays the shell). */
  async bash(command: string, effect: () => string = () => ''): Promise<void> {
    const r = await this.call('Bash', { command, description: command }, { effect: () => ({ stdout: effect(), stderr: '', interrupted: false, isImage: false }) });
    if (!r.allowed) throw Error(`BLOCKED: the Bash call ${JSON.stringify(command)} must be allowed: ${shown(r.before)}`);
  }
  /** `git add -A && git commit`, made for real in the repository; answers the new HEAD. */
  async commit(message: string): Promise<string> {
    await this.bash(`git add -A && git commit -m '${message}'`, () => { git(this.w, ['add', '-A']); git(this.w, ['commit', '-q', '-m', message]); return `[main ${headOf(this.w).slice(0, 7)}] ${message}\n`; });
    return headOf(this.w);
  }
  /**
   * `deep_claim` as Claude Code calls it: the PreToolUse of `mcp__deep__deep_claim`, the call through this session's own
   * `deep mcp` (a child of its Claude Code process), then PostToolUse with the tool's answer. Answers the tool's result.
   */
  async deepClaim(args: Line): Promise<Line> {
    const tool_input = { task_ref: null, attempt: null, commit: null, scope: 'session', predictions: null, ...args };
    let result: Line | undefined;
    let raw = '';
    const r = await this.call('mcp__deep__deep_claim', tool_input, {
      effect: async () => {
        const input = [
          { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: COVERED } } },
          { jsonrpc: '2.0', method: 'notifications/initialized' },
          { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'deep_claim', arguments: tool_input } },
        ].map((m) => JSON.stringify(m)).join('\n') + '\n';
        const ran = await this.agent.run(NODE, [CLI, 'mcp'], this.cwd, input, 60_000);
        raw = shown(ran);
        const reply = ran.stdout.split('\n').map(parseObject).find((m) => m?.id === 2);
        result = reply?.result as Line | undefined;
        return result?.content ?? [{ type: 'text', text: ran.stdout }];
      },
    });
    if (!r.allowed) throw Error(`BLOCKED: the deep_claim call must be allowed: ${shown(r.before)}`);
    if (!result || result.isError) throw Error(`BLOCKED: deep_claim must be answered with a claim: ${raw}`);
    return (result.structuredContent ?? parseObject(String(result.content?.[0]?.text ?? ''))) as Line;
  }
  /** The agent's last words of the turn, then Stop. */
  async stop(words = 'Done.'): Promise<Ran> {
    this.entry(assistant([{ type: 'text', text: words }], 'end_turn'));
    return this.hook('Stop', { stop_hook_active: false, last_assistant_message: words });
  }
}

/** The prompt `text` the session typed, and the task it opened, once that task's handed definition locked (BLOCKED if it never does). */
export async function lockedTask(hub: Hub, s: Session, text: string): Promise<{ ref: string; at: number }> {
  const deadline = Date.now() + 90_000;
  for (;;) {
    const events = await allEvents(hub);
    const ask = events.find((e) => e.kind === 'user.ask' && e.session === s.id && e.data.text === text);
    const ref = Array.isArray(ask?.data.tasks) && ask!.data.tasks.length === 1 ? String(ask!.data.tasks[0]) : undefined;
    if (ask && ref && lockedFor(events, ref).length) return { ref, at: ask.log_pos };
    if (Date.now() > deadline) throw Error(`BLOCKED: the prompt "${text}" must open one task whose handed definition locks: ${ask ? said(ask) : 'no user.ask'}; definitions ${events.filter((e) => e.kind.startsWith('definition.')).map(said).join('; ') || 'none'}`);
    await sleep(250);
  }
}

/** The log position the record holds now: a turn's claims are those after it. */
export async function mark(hub: Hub): Promise<number> {
  const events = await allEvents(hub);
  return events.length ? events[events.length - 1]!.log_pos : 0;
}

/**
 * The claims recorded after `after` (and before `before`, when given) for the session, grouped by task, read once the
 * record has been quiet of new claims for 3 s (a second claim the hub makes late still counts).
 */
export async function claimsSince(hub: Hub, s: Session, after: number, before = Infinity): Promise<{ events: Ev[]; byTask: Map<string, Ev[]> }> {
  let last = -1;
  let quietSince = Date.now();
  let events: Ev[] = [];
  const deadline = Date.now() + 30_000;
  for (;;) {
    events = await allEvents(hub);
    const n = events.filter((e) => e.kind === 'claim.made').length;
    if (n !== last) { last = n; quietSince = Date.now(); }
    if (Date.now() - quietSince >= 3000 || Date.now() > deadline) break;
    await sleep(250);
  }
  const byTask = new Map<string, Ev[]>();
  for (const e of events) {
    if (e.kind !== 'claim.made' || e.session !== s.id || e.log_pos <= after || e.log_pos >= before) continue;
    const ref = String(e.data.task_ref);
    byTask.set(ref, [...(byTask.get(ref) ?? []), e]);
  }
  return { events, byTask };
}
export const listed = (byTask: Map<string, Ev[]>): string => [...byTask].map(([ref, es]) => `${ref}: ${es.length} (${es.map(said).join('; ')})`).join(' | ') || 'no claim.made';
