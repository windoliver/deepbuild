import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  allEvents, childEnv, cleanup as cleanup16, CLI, control, DEEP_HOOK, makeHome, NODE, own, REPO, result, sleep, startHub, stopHub, tempDir,
  type Conn, type Ev, type Hub, type Line,
} from '../16/helpers.ts';

export { allEvents, control, makeHome, sleep, startHub, stopHub, tempDir, type Conn, type Ev, type Hub, type Line };

export const HERE = fileURLToPath(new URL('./', import.meta.url));
export const CORPUS = join(REPO, 'adapters/corpus/claude-code/2.1.332');
export const SETTINGS_EVENTS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUse', 'PostToolUseFailure', 'Stop', 'StopFailure', 'SessionEnd', 'Notification'] as const;

export const CALLER_VARIABLES_CLEARED: Record<string, undefined> = { CURSOR_VERSION: undefined, CURSOR_PROJECT_DIR: undefined, GROK_HOOK_EVENT: undefined, GROK_SESSION_ID: undefined };

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const cleanup = async (): Promise<void> => { await cleanup16(); };

export function needBuilds(): void {
  if (!existsSync(CLI)) blocked('no built CLI at packages/cli/dist/main.js, so no hub can start; run npm run build --workspaces first');
  if (!existsSync(DEEP_HOOK)) blocked('no deep-hook at target/debug/deep-hook; run cargo build --locked -p deep-hook first');
  if (!existsSync(join(CORPUS, 'tools/events.jsonl')) || !existsSync(join(CORPUS, 'subagent/events.jsonl'))) blocked(`the corpus sets tools and subagent are missing under ${CORPUS}`);
}

export function writeUserSettings(home: string): string {
  const file = join(home, '.claude', 'settings.json');
  mkdirSync(join(home, '.claude'), { recursive: true });
  const hooks = Object.fromEntries(SETTINGS_EVENTS.map((event) => [event, [{ hooks: [{ type: 'command', command: `exec '${DEEP_HOOK}' claude-code ${event}` }] }]]));
  writeFileSync(file, `${JSON.stringify({ hooks }, null, 2)}\n`);
  return file;
}

export interface Ran { command: string; code: number | null; signal: string | null; stdout: string; stderr: string }
export interface Fired { pid: number; commands: number; ran: Ran[] }

export class StandIn {
  private n = 0;
  private buffer = '';
  private readonly pending = new Map<number, { resolve: (line: Line) => void; reject: (error: Error) => void }>();
  private gone: string | undefined;
  private constructor(readonly child: ChildProcess, readonly cwd: string, readonly name: string) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let at = this.buffer.indexOf('\n'); at >= 0; at = this.buffer.indexOf('\n')) {
        const raw = this.buffer.slice(0, at);
        this.buffer = this.buffer.slice(at + 1);
        let line: Line | undefined;
        try { line = JSON.parse(raw) as Line; } catch { line = undefined; }
        const waiting = line && typeof line.n === 'number' ? this.pending.get(line.n) : undefined;
        if (!line || !waiting) continue;
        this.pending.delete(line.n as number);
        if (typeof line.failed === 'string') waiting.reject(Error(`the ${name} stand-in failed: ${line.failed}`));
        else waiting.resolve(line);
      }
    });
    child.on('exit', (code, signal) => {
      this.gone = `the ${name} stand-in exited (${String(code ?? signal)})`;
      for (const w of this.pending.values()) w.reject(Error(this.gone));
      this.pending.clear();
    });
  }
  get pid(): number { return this.child.pid!; }
  get alive(): boolean { return this.gone === undefined; }
  static start(home: string, cwd: string, name: string, env: Record<string, string | undefined> = {}): StandIn {
    const child = spawn(NODE, [join(HERE, 'fixtures/agent.mjs')], { cwd, env: childEnv(home, { ...CALLER_VARIABLES_CLEARED, ...env }), stdio: ['pipe', 'pipe', 'inherit'] });
    own(child.pid);
    return new StandIn(child, cwd, name);
  }
  private send(order: Line): Promise<Line> {
    if (this.gone) return Promise.reject(Error(this.gone));
    const n = ++this.n;
    return new Promise((resolve, reject) => {
      this.pending.set(n, { resolve, reject });
      this.child.stdin!.write(`${JSON.stringify({ n, ...order })}\n`);
    });
  }
  async hook(event: string, payload: Line, env: Record<string, string> = {}): Promise<Fired> {
    const line = await this.send({ op: 'hook', event, payload, env, cwd: this.cwd });
    const fired = { pid: line.pid as number, commands: line.commands as number, ran: line.ran as Ran[] };
    if (fired.commands < 1) blocked(`the user settings file names no hook for ${event}, so the ${this.name} stand-in ran none`);
    const failed = fired.ran.find((r) => r.code !== 0 && r.code !== 2);
    if (failed) blocked(`deep-hook did not run for ${this.name}'s ${event}: exit ${String(failed.code ?? failed.signal)}, stderr ${JSON.stringify(failed.stderr.slice(0, 800))}`);
    return fired;
  }
  async append(file: string, lines: readonly string[]): Promise<void> {
    await this.send({ op: 'append', file, lines });
  }
  async stop(): Promise<void> {
    if (this.gone) return;
    await this.send({ op: 'exit' }).catch(() => undefined);
  }
}

export const slugOf = (cwd: string): string => cwd.replace(/[^A-Za-z0-9]/g, '-');
export const claudeTranscript = (home: string, cwd: string, id: string): string => join(home, '.claude', 'projects', slugOf(cwd), `${id}.jsonl`);

export interface CorpusSet { payloads: Line[]; transcript: string[] }
export interface Rebased { id: string; cwd: string; transcript: string; payloads: Line[]; lines: string[] }

export function corpusSet(name: string): CorpusSet {
  const events = join(CORPUS, name, 'events.jsonl');
  const transcript = join(CORPUS, name, 'transcript.jsonl');
  if (!existsSync(events) || !existsSync(transcript)) blocked(`no corpus set ${name} under ${CORPUS}`);
  const payloads = readFileSync(events, 'utf8').split('\n').filter(Boolean).map((l) => (JSON.parse(l) as Line).payload as Line);
  return { payloads, transcript: readFileSync(transcript, 'utf8').split('\n').filter(Boolean) };
}

export function rebase(set: CorpusSet, home: string, cwd: string): Rebased {
  const first = set.payloads[0] ?? blocked('a corpus set with no events');
  const oldCwd = String(first.cwd);
  const ids = new Map<string, string>();
  const swap = (text: string): string => text
    .split(oldCwd).join(cwd)
    .split(slugOf(oldCwd)).join(slugOf(cwd))
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, (uuid) => ids.get(uuid) ?? (ids.set(uuid, randomUUID()), ids.get(uuid)!))
    .replace(/toolu_[A-Za-z0-9]+/g, (tool) => ids.get(tool) ?? (ids.set(tool, `toolu_${randomBytes(12).toString('hex')}`), ids.get(tool)!));
  const payloads = set.payloads.map((p) => {
    const moved = JSON.parse(swap(JSON.stringify(p))) as Line;
    if (typeof moved.transcript_path === 'string' && moved.transcript_path.startsWith('~/')) moved.transcript_path = join(home, moved.transcript_path.slice(2));
    if (typeof moved.agent_transcript_path === 'string' && moved.agent_transcript_path.startsWith('~/')) moved.agent_transcript_path = join(home, moved.agent_transcript_path.slice(2));
    return moved;
  });
  const id = String(payloads[0]!.session_id);
  return { id, cwd, transcript: claudeTranscript(home, cwd, id), payloads, lines: set.transcript.map(swap) };
}

export const lettersOf = (id: string): string => id.replace(/[^0-9A-Za-z]/g, '');

export function eventsOf(events: readonly Ev[], id: string): Ev[] {
  const letters = lettersOf(id);
  return events.filter((e) => e.session === id || (typeof e.subject === 'string' && e.subject.includes(letters)) || JSON.stringify(e.data ?? {}).includes(id));
}

export async function sessionRows(conn: Conn): Promise<Line[]> {
  const rows: Line[] = [];
  let page: unknown;
  for (let reads = 0; reads < 100; reads++) {
    const read = result(await conn.call('sessions.read', page === undefined ? {} : { page }, 30_000));
    rows.push(...((read.sessions as Line[] | undefined) ?? []));
    if (read.next === null || read.next === undefined) return rows;
    page = read.next;
  }
  return rows;
}

export const agentOf = (e: Ev): unknown => (e as unknown as Line).agent;
export const shown = (events: readonly Ev[]): string => JSON.stringify(events.map((e) => ({ kind: e.kind, writer: e.writer, agent: agentOf(e), data: e.data })).slice(0, 40)).slice(0, 4000);

export async function hubWithClock(home: string, clock: number): Promise<Hub> {
  return startHub({ home, clock, env: { DEEP_HUB_TEST_CLOCK_STEPS: '1' } }, 60_000);
}

export const freshCwd = (name: string): string => {
  const cwd = join(tempDir(), name);
  mkdirSync(cwd, { recursive: true });
  return cwd;
};
