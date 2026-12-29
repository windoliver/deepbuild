import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { childEnv, DEEP_HOOK, settle, type Ev } from '../29/h-d.ts';
import { NODE, type Line, type World } from '../1331/helpers.ts';

export const CRITERION = '#3915.d5894817';
export const AGENT_PROGRAM = fileURLToPath(new URL('../342/fixtures/agent.mjs', import.meta.url));
export const CALL = fileURLToPath(new URL('./fixtures/call.mjs', import.meta.url));

export const GUARDED_METHODS = ['land.judge', 'land.round', 'work.once', 'workspace.revert', 'record.backup', 'acceptance.start'] as const;
export type GuardedMethod = (typeof GUARDED_METHODS)[number];

export function paramsFor(w: World, method: GuardedMethod, issue: number): Line {
  switch (method) {
    case 'land.judge': return { repo: w.checkout };
    case 'land.round': return { repo: w.checkout };
    case 'work.once': return { repo: w.checkout, issues: [issue] };
    case 'workspace.revert': return { id: 'ws-from-the-agent-tree' };
    case 'record.backup': return { folder: join(w.tmp, 'backup-from-the-agent-tree') };
    case 'acceptance.start': return { repo: w.checkout, issue };
  }
}

export interface Called { method: string; pid?: number; ppid?: number; reply: Line | null; code: number | null; stdout: string; stderr: string }

const parseCalled = (method: string, code: number | null, stdout: string, stderr: string): Called => {
  const line = stdout.split('\n').reverse().find((l) => l.trim().startsWith('{'));
  let parsed: Line | null = null;
  try { parsed = line ? (JSON.parse(line) as Line) : null; } catch { parsed = null; }
  return { method, pid: parsed?.pid, ppid: parsed?.ppid, reply: (parsed?.reply as Line | undefined) ?? null, code, stdout, stderr };
};

export const callArgs = (w: World, method: string, params: Line): string[] => [CALL, w.hub.socket, join(w.root, 'control.token'), method, JSON.stringify(params)];

export function envOfYourTerminal(w: World): NodeJS.ProcessEnv {
  return childEnv(w.home, {
    PATH: `${join(w.tmp, 'bin')}:${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0',
    DEEP_HUB_TEST_FORGE: w.forge.url, GH_TOKEN: w.token,
  });
}

export function callFromYourTerminal(w: World, method: string, params: Line): Promise<Called> {
  return new Promise((resolve) => {
    const child = spawn(NODE, callArgs(w, method, params), { cwd: w.checkout, env: envOfYourTerminal(w), stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    child.on('close', (code) => resolve(parseCalled(method, code, stdout, stderr)));
  });
}

const sessions: AgentSession[] = [];
afterAll(() => {
  for (const s of sessions.splice(0)) s.stop();
});

export const quoteForShell = (...words: string[]): string => words.map((word) => `'${word.replace(/'/g, `'\\''`)}'`).join(' ');

export class AgentSession {
  readonly id = randomUUID();
  readonly child: ChildProcess;
  readonly transcript: string;
  private n = 0;
  private buffer = '';
  private readonly pending = new Map<number, (r: Line) => void>();
  constructor(readonly w: World) {
    if (!existsSync(DEEP_HOOK)) throw Error(`BLOCKED: deep-hook (cargo build --locked -p deep-hook) is not built at ${DEEP_HOOK}`);
    this.child = spawn(NODE, [AGENT_PROGRAM, DEEP_HOOK], { cwd: w.checkout, env: { ...envOfYourTerminal(w), CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli' }, stdio: ['pipe', 'pipe', 'ignore'] });
    sessions.push(this);
    this.child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = JSON.parse(this.buffer.slice(0, i)) as Line;
        this.buffer = this.buffer.slice(i + 1);
        this.pending.get(line.n as number)?.(line);
        this.pending.delete(line.n as number);
      }
    });
    this.child.stdin!.on('error', () => undefined);
    this.transcript = join(w.home, '.claude/projects', w.checkout.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, `${JSON.stringify({ type: 'user', message: { role: 'user', content: 'look after the shop' }, uuid: randomUUID(), timestamp: new Date().toISOString(), cwd: w.checkout, sessionId: this.id, userType: 'external', entrypoint: 'cli' })}\n`);
  }
  private send(command: Line): Promise<Line> {
    const n = ++this.n;
    return new Promise((resolve) => { this.pending.set(n, resolve); this.child.stdin!.write(`${JSON.stringify({ n, ...command })}\n`); });
  }
  hook(event: string, fields: Line = {}): Promise<Line> {
    const body = { session_id: this.id, transcript_path: this.transcript, cwd: this.w.checkout, hook_event_name: event, permission_mode: 'default', ...fields };
    return this.send({ op: 'hook', args: ['claude-code', event], cwd: this.w.checkout, input: JSON.stringify(body) });
  }
  async start(): Promise<void> {
    const r = await this.hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    if (r.code !== 0) throw Error(`BLOCKED: deep-hook's SessionStart ended with ${r.code}: ${String(r.stderr).slice(-400)}`);
    await this.hook('UserPromptSubmit', { prompt: 'look after the shop' });
    const started = (events: Ev[]): boolean => events.some((e) => e.kind === 'session.start' && e.session === this.id);
    if (started(await settle(this.w.hub, started, 60_000))) return;
    throw Error(`BLOCKED: the hub recorded no session.start for session ${this.id} within 60 s`);
  }
  async call(method: string, params: Line): Promise<Called> {
    const r = await this.send({ op: 'bash', command: quoteForShell(NODE, ...callArgs(this.w, method, params)), cwd: this.w.checkout });
    return parseCalled(method, r.code as number | null, String(r.stdout), String(r.stderr));
  }
  stop(): void {
    if (this.child.pid && this.child.exitCode === null) try { process.kill(this.child.pid, 'SIGKILL'); } catch { return; }
  }
}

export const describeCalled = (c: Called): string => `${c.method} (pid ${c.pid}, parent ${c.ppid}, exit ${c.code}): ${JSON.stringify(c.reply).slice(0, 600)} ${c.stderr.slice(-300)}`;
