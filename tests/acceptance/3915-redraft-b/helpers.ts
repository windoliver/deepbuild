import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { NODE, type Line, type World } from '../1331/helpers.ts';

export const CRITERION = '#3915.d5894817';
const SESSION_PROCESS = fileURLToPath(new URL('./fixtures/session.mjs', import.meta.url));

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let minted = 0;
function ulid(ms = Date.now()): string {
  let time = '';
  for (let t = ms, i = 0; i < 10; i++, t = Math.floor(t / 32)) time = CROCKFORD[t % 32] + time;
  let tail = '';
  for (let n = ++minted + Math.floor(Math.random() * 2 ** 40), i = 0; i < 16; i++, n = Math.floor(n / 32)) tail = CROCKFORD[n % 32] + tail;
  return time + tail;
}

const started: ChildProcess[] = [];
const stopByPid = (child: ChildProcess): void => {
  if (!child.pid || child.exitCode !== null) return;
  try { process.kill(child.pid, 'SIGTERM'); } catch { child.unref(); }
};
afterAll(() => { for (const child of started.splice(0)) stopByPid(child); });

export interface CallFromSession { hello: Line | null; reply: Line | null; end: string; pid: number; ppid: number }

export class LiveSession {
  private n = 0;
  private seq = BigInt(Date.now()) * 1_000_000n;
  private readonly waiting = new Map<number, (line: Line) => void>();
  readonly id = randomUUID();
  readonly transcript: string;
  private constructor(private readonly child: ChildProcess, private readonly world: World, readonly cwd: string) {
    this.transcript = join(world.home, '.claude/projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, `${JSON.stringify({ type: 'user', sessionId: this.id, cwd, message: { role: 'user', content: 'land my change' } })}\n`);
    child.on('exit', () => { for (const [n, done] of [...this.waiting]) done({ n, failed: 'the session process exited' }); });
    let buffer = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      buffer += d;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        let line: Line | undefined;
        try { line = JSON.parse(buffer.slice(0, i)) as Line; } catch { line = undefined; }
        buffer = buffer.slice(i + 1);
        if (line && typeof line.n === 'number') this.waiting.get(line.n)?.(line);
      }
    });
  }
  get pid(): number { return this.child.pid!; }

  static async startIn(world: World, cwd: string): Promise<LiveSession> {
    const child = spawn(NODE, [SESSION_PROCESS], { cwd, env: { HOME: world.home, PATH: `${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`, LC_ALL: 'C' }, stdio: ['pipe', 'pipe', 'inherit'] });
    started.push(child);
    const session = new LiveSession(child, world, cwd);
    await session.hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    await session.hook('UserPromptSubmit', { prompt: 'land my change', prompt_id: randomUUID() });
    await session.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'deep land' }, tool_use_id: `toolu_${randomUUID()}` });
    const seen = (await world.events()).some((e) => (e as Line).session === session.id);
    if (!seen) throw Error(`BLOCKED: the hub recorded nothing of session ${session.id} from its hooks, so no live session's process tree exists to test`);
    return session;
  }

  private send(command: Line, timeoutMs = 180_000): Promise<Line> {
    const n = ++this.n;
    return new Promise((resolve, reject) => {
      // deadline: a session process that never answers fails the test instead of hanging it
      const timer = setTimeout(() => { this.waiting.delete(n); reject(Error(`the session process gave no answer to ${command.op} in ${timeoutMs} ms`)); }, timeoutMs);
      this.waiting.set(n, (line) => {
        clearTimeout(timer);
        this.waiting.delete(n);
        if (line.failed) reject(Error(`the session process failed ${command.op}: ${line.failed}`));
        else resolve(line);
      });
      this.child.stdin!.write(`${JSON.stringify({ n, ...command })}\n`);
    });
  }

  private async hook(event: string, extra: Line): Promise<void> {
    const payload: Line = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, permission_mode: 'default', ...extra };
    const request = { v: 1, agent: 'claude-code', event, seq: String(this.seq += 1000n), id: ulid(), matched: [], payload };
    const r = await this.send({ op: 'hook', socket: this.world.hub.socket, request, cwd: this.cwd });
    if (!((r.lines as string[] | undefined) ?? []).some((l) => /"ack"/.test(l))) throw Error(`BLOCKED: the hub didn't acknowledge ${event} for session ${this.id}: ${JSON.stringify(r)}`);
  }

  async callAsCli(method: string, params: Line): Promise<CallFromSession> {
    const token = readFileSync(join(this.world.root, 'control.token'), 'utf8').trim();
    const r = await this.send({ op: 'call', socket: this.world.hub.socket, token, method, params, cwd: this.cwd });
    if (r.ppid !== this.pid) throw Error(`BLOCKED: the caller of ${method} (pid ${r.pid}) is not a child of the session process ${this.pid}`);
    if (r.hello?.role !== 'cli') throw Error(`BLOCKED: the hub refused the control token's cli hello: ${JSON.stringify(r.hello)}`);
    return r as unknown as CallFromSession;
  }
}

export const shownReply = (method: string, call: CallFromSession): string => `${method} from pid ${call.pid}, a child of the session process ${call.ppid}: ${JSON.stringify(call.reply ?? { end: call.end }).slice(0, 800)}`;
