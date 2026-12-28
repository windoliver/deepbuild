import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ACCOUNT, controlRequest, converse, heardFrom, hubClock, isObj, objOf, REPO, shown, standIns, type Conversation, type Json, type Obj, type World } from './world.ts';

const COVERED_VERSION = String((JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions.at(-1));
const MODEL = 'claude-haiku-5-5';
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function ulidStamped(at: number): string {
  let time = '';
  for (let left = at, digit = 0; digit < 10; digit++, left = Math.floor(left / 32)) time = CROCKFORD[left % 32]! + time;
  return time + [...randomBytes(16)].map((byte) => CROCKFORD[byte % 32]).join('');
}

const assistantEntry = (content: Json[], stop: string): Obj => ({
  type: 'assistant',
  message: { model: MODEL, id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } },
});

export interface Windows { five_hour?: { used: number; resets: number }; seven_day?: { used: number; resets: number } }
export interface Wake { text: string; at: number }
export interface Waiter { wake: () => Wake | undefined }

export class Session {
  readonly id = randomUUID();
  readonly cwd: string;
  private readonly transcript: string;
  private readonly agentPid: number;
  private prompt: string | undefined;
  private parent: string | null = null;

  constructor(private readonly w: World, folder: string) {
    this.cwd = join(w.home, folder);
    mkdirSync(this.cwd, { recursive: true });
    const project = join(w.home, '.claude', 'projects', this.cwd.replace(/[^A-Za-z0-9]/g, '-'));
    mkdirSync(project, { recursive: true });
    this.transcript = join(project, `${this.id}.jsonl`);
    writeFileSync(this.transcript, '');
    const agent = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)'], { stdio: 'ignore' });
    standIns.add(agent);
    this.agentPid = agent.pid!;
  }

  private transcriptEntry(value: Obj): void {
    const uuid = randomUUID();
    appendFileSync(this.transcript, `${JSON.stringify({ parentUuid: this.parent, isSidechain: false, ...value, uuid, timestamp: new Date(hubClock(this.w)).toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.cwd, sessionId: this.id, version: COVERED_VERSION, gitBranch: 'main' })}\n`);
    this.parent = uuid;
  }

  private async hook(event: string, fields: Obj = {}): Promise<string> {
    const at = hubClock(this.w);
    const id = ulidStamped(at);
    const payload = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, permission_mode: 'default', ...(this.prompt && event !== 'SessionStart' ? { prompt_id: this.prompt } : {}), ...fields };
    const line = { v: 1, agent: 'claude-code', event, seq: String(BigInt(at) * 1_000_000n), id, pid: process.pid, ppid: this.agentPid, matched: [], payload };
    await heardFrom(this.w, [line], (heard) => 'exit' in heard, `the ${event} hook of session ${this.id}`);
    return id;
  }

  async starts(): Promise<void> {
    this.prompt = undefined;
    await this.hook('SessionStart', { source: 'startup', model: MODEL });
  }

  async typed(text: string): Promise<void> {
    this.prompt = randomUUID();
    this.transcriptEntry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: text }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
    await this.hook('UserPromptSubmit', { prompt: text });
  }

  async wokenWith(text: string): Promise<void> {
    this.prompt = randomUUID();
    this.transcriptEntry({ promptId: this.prompt, type: 'user', isMeta: true, message: { role: 'user', content: text } });
    await this.hook('UserPromptSubmit', { prompt: text });
  }

  async edits(file: string, bytes: string): Promise<void> {
    const path = join(this.cwd, file);
    const call = `toolu_${randomBytes(12).toString('hex')}`;
    const input = { file_path: path, old_string: '', new_string: bytes, replace_all: false };
    this.transcriptEntry(assistantEntry([{ type: 'tool_use', id: call, name: 'Edit', input }], 'tool_use'));
    await this.hook('PreToolUse', { tool_name: 'Edit', tool_input: input, tool_use_id: call });
    writeFileSync(path, bytes);
    const response = { filePath: path, oldString: '', newString: bytes, structuredPatch: [], userModified: false };
    this.transcriptEntry({ promptId: this.prompt ?? null, type: 'user', message: { role: 'user', content: [{ tool_use_id: call, type: 'tool_result', content: JSON.stringify(response) }] }, toolUseResult: response });
    await this.hook('PostToolUse', { tool_name: 'Edit', tool_input: input, tool_use_id: call, tool_response: response, duration_ms: 40 });
  }

  async endsTurnSaying(text: string): Promise<void> {
    this.transcriptEntry(assistantEntry([{ type: 'text', text }], 'end_turn'));
    await this.hook('Stop', { stop_hook_active: false, last_assistant_message: text });
  }

  stopsOn(error: 'rate_limit' | 'overloaded'): Promise<string> {
    return this.hook('StopFailure', { error });
  }

  async statusLineReports(windows: Windows): Promise<void> {
    const limits: Obj = {};
    for (const [name, read] of Object.entries(windows)) limits[name] = { used_percentage: read.used, resets_at: read.resets / 1000 };
    const report = { v: 1, id: ulidStamped(hubClock(this.w)), method: 'windows.report', params: { agent: 'claude-code', account: ACCOUNT, rate_limits: limits, session: this.id } };
    const reply = await heardFrom(this.w, [report], (heard) => heard.id === report.id, `the status line's windows.report of session ${this.id}`);
    if (objOf(reply.result).reported !== true) throw Error(`BLOCKED: the hub didn't take the status line's reading (windows.report): ${shown(reply)}`);
  }

  startsWaiter(): Waiter {
    const talk: Conversation = converse(this.w, controlRequest(this.w, 'session.wait', { session: this.id, since: hubClock(this.w), cwd: this.cwd }));
    return { wake: () => {
      const at = talk.heard.findIndex((heard) => heard.id === 'c1');
      const reply = talk.heard[at];
      return reply ? { text: isObj(reply.result) && typeof reply.result.text === 'string' ? reply.result.text : shown(reply), at: talk.heardAt[at]! } : undefined;
    } };
  }
}
