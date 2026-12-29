import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NODE, childEnv, makeHome, makeWorktree, own, rootOf, startHub, ulid, type Hub, type Line } from '../26/helpers.ts';

const AGENT = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));

export type PeerClaim =
  | { mode: 'omitted' }
  | { mode: 'own' }
  | { mode: 'own-pid-bogus-start' }
  | { mode: 'named'; pid: number; start: string };

export interface Probed { pid: number; ppid: number; hello: Line; answer: Line | null; reply: Line | null; end: string }

export interface Session { id: string; cwd: string; transcript: string }

export const startOf = (pid: number): string =>
  execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim();

export function outcomeOf(probed: Probed): string {
  if (probed.reply && 'result' in probed.reply) return 'served';
  const refusal = probed.reply?.error ?? probed.answer?.error;
  if (refusal) return `refused:${String(refusal.code)}`;
  return `no reply (${probed.end})`;
}

export class SessionAgent {
  private n = 0;
  private readonly waiting = new Map<number, (line: Line) => void>();
  private seq = BigInt(Date.now()) * 1_000_000n;
  private constructor(private readonly child: ChildProcess, readonly home: string, readonly cwd: string) {
    child.on('exit', () => { for (const [n, done] of [...this.waiting]) done({ n, failed: 'the agent stand-in exited' }); });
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

  static start(home: string, cwd: string): SessionAgent {
    const child = spawn(NODE, [AGENT], { cwd, env: childEnv(home), stdio: ['pipe', 'pipe', 'inherit'] });
    own(child.pid);
    return new SessionAgent(child, home, cwd);
  }

  get pid(): number { return this.child.pid!; }

  session(): Session {
    const id = randomUUID();
    const transcript = join(this.home, '.claude/projects', this.cwd.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);
    mkdirSync(dirname(transcript), { recursive: true });
    writeFileSync(transcript, `${JSON.stringify({ type: 'user', sessionId: id, cwd: this.cwd, message: { role: 'user', content: 'start' } })}\n`);
    return { id, cwd: this.cwd, transcript };
  }

  private send(command: Line, timeoutMs = 120_000): Promise<Line> {
    const n = ++this.n;
    return new Promise((resolve, reject) => {
      // deadline: an agent stand-in that never answers fails the test instead of hanging it
      const timer = setTimeout(() => { this.waiting.delete(n); reject(Error(`the agent stand-in gave no answer to ${command.op} in ${timeoutMs} ms`)); }, timeoutMs);
      this.waiting.set(n, (line) => {
        clearTimeout(timer);
        this.waiting.delete(n);
        if (line.failed) reject(Error(`the agent stand-in failed ${command.op}: ${line.failed}`));
        else resolve(line);
      });
      this.child.stdin!.write(`${JSON.stringify({ n, ...command })}\n`);
    });
  }

  async hook(hub: Hub, s: Session, event: string): Promise<void> {
    const payload: Line = { session_id: s.id, transcript_path: s.transcript, cwd: s.cwd, hook_event_name: event, permission_mode: 'default' };
    if (event === 'SessionStart') Object.assign(payload, { source: 'startup', model: 'claude-haiku-5-5' });
    if (event === 'UserPromptSubmit') Object.assign(payload, { prompt: 'fix the login page', prompt_id: randomUUID() });
    if (event === 'PreToolUse') Object.assign(payload, { tool_name: 'Bash', tool_input: { command: 'ls' }, tool_use_id: `toolu_${randomUUID()}` });
    const request = { v: 1, agent: 'claude-code', event, seq: String(this.seq += 1000n), id: ulid(), matched: [], payload };
    const r = await this.send({ op: 'hook', socket: hub.socket, request, cwd: s.cwd });
    if (!((r.lines as string[] | undefined) ?? []).some((l) => /"ack"/.test(l))) throw Error(`BLOCKED: the hub didn't acknowledge ${event} for ${s.id}: ${JSON.stringify(r)}`);
  }

  async establish(hub: Hub, s: Session): Promise<void> {
    await this.hook(hub, s, 'SessionStart');
    await this.hook(hub, s, 'UserPromptSubmit');
    await this.hook(hub, s, 'PreToolUse');
  }

  async refreshFromChild(hub: Hub, claim: PeerClaim): Promise<Probed> {
    return (await this.send({ op: 'probe', socket: hub.socket, tokenFile: join(rootOf(hub.home), 'control.token'), claim, cwd: this.cwd })) as unknown as Probed;
  }
}

export interface LiveSession { hub: Hub; agent: SessionAgent; session: Session }

export async function liveSession(): Promise<LiveSession> {
  const { tmp, home } = makeHome();
  const wt = makeWorktree(join(tmp, 'work'));
  const agent = SessionAgent.start(home, wt.path);
  const session = agent.session();
  const hub = await startHub(home);
  await agent.establish(hub, session);
  return { hub, agent, session };
}

export const shown = (probed: Probed): string => JSON.stringify({ pid: probed.pid, ppid: probed.ppid, hello: probed.hello, answer: probed.answer, reply: probed.reply, end: probed.end }).slice(0, 2000);
