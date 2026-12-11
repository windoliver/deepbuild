import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { countTokens } from 'gpt-tokenizer/encoding/o200k_base';
import { openTrust } from '../../../packages/record/src/index.ts';
import { CLI, NODE, REPO, childEnv, makeHome, makeWorktree, outcomeOf, own, seed, startHub, ulid, word, type Hub, type Line, type Outcome } from '../26/helpers.ts';

export const LLMS_BUDGET = 500;
export const LLMS = 'deep://llms.txt';
export const EXAMPLES = 'deep://examples/';

export const tokens = (text: string): number => countTokens(text);

export interface BackendSession { home: string; worktree: string; hub: Hub; checks: string[] }

const HOOK_CLIENT = fileURLToPath(new URL('../26/fixtures/agent.mjs', import.meta.url));
let seq = BigInt(Date.now()) * 1_000_000n;

function hookFromThisProcess(world: Omit<BackendSession, 'checks'>, session: string, transcript: string, event: string, extra: Line): void {
  const payload: Line = { session_id: session, transcript_path: transcript, cwd: world.worktree, hook_event_name: event, permission_mode: 'default', ...extra };
  const request = { v: 1, agent: 'claude-code', event, seq: String(seq += 1000n), id: ulid(), matched: [], payload };
  const r = spawnSync(NODE, [HOOK_CLIENT, 'hook', world.hub.socket, JSON.stringify(request)], { cwd: world.worktree, encoding: 'utf8', timeout: 30_000 });
  let lines: unknown = [];
  try { lines = (JSON.parse(r.stdout ?? '') as { lines?: unknown }).lines; } catch { lines = []; }
  if (!(Array.isArray(lines) && lines.some((l) => typeof l === 'string' && /"ack"/.test(l)))) throw Error(`BLOCKED: the hub didn't acknowledge ${event} from this test process: ${r.stdout}${r.stderr}`);
}

function startSessionOfThisProcess(world: Omit<BackendSession, 'checks'>): void {
  const session = randomUUID();
  const transcript = join(world.home, '.claude/projects', world.worktree.replace(/[^A-Za-z0-9]/g, '-'), `${session}.jsonl`);
  const prompt = 'add a retry to the payments API client';
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, `${JSON.stringify({ type: 'user', sessionId: session, cwd: world.worktree, message: { role: 'user', content: prompt } })}\n`);
  hookFromThisProcess(world, session, transcript, 'SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
  hookFromThisProcess(world, session, transcript, 'UserPromptSubmit', { prompt, prompt_id: randomUUID() });
  hookFromThisProcess(world, session, transcript, 'PreToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' }, tool_use_id: `toolu_${randomUUID()}` });
}

export async function backendSession(): Promise<BackendSession> {
  const { tmp, home } = makeHome();
  const repoChecks = [`migrations_${word(6)}`, `api_contract_${word(6)}`];
  const wt = makeWorktree(join(tmp, 'work'), { checks: repoChecks.map((name) => `${name}: { type: command, run: "false" }`), files: { 'src/payments.mjs': 'export const pay = () => 1;\n' } });
  await seed(home, async (s) => { await (await openTrust({ record: s.record, now: s.now })).answer({ writer: 'app', actor: 'you', scope: 'you' }, wt.path, true); });
  const hub = await startHub(home);
  const world = { home, worktree: wt.path, hub };
  startSessionOfThisProcess(world);
  return { ...world, checks: ['unit', 'lint', ...repoChecks] };
}

function claudeCode(): { name: string; version: string } {
  const facts = JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] };
  return { name: 'claude-code', version: facts.versions.at(-1)! };
}

export class DeepMcp {
  private readonly lines: Line[] = [];
  private readonly wakers = new Set<() => void>();
  private err = '';
  private ids = 0;

  private constructor(private readonly child: ChildProcess) {
    createInterface({ input: child.stdout! }).on('line', (raw) => {
      try { this.lines.push(JSON.parse(raw) as Line); } catch { this.lines.push({ unparsed: raw }); }
      for (const wake of [...this.wakers]) wake();
    });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.err = (this.err + d).slice(-4000); });
    child.on('close', () => { for (const wake of [...this.wakers]) wake(); });
  }

  static async open(world: BackendSession): Promise<DeepMcp> {
    const child = spawn(NODE, [CLI, 'mcp'], { cwd: world.worktree, env: childEnv(world.home), stdio: ['pipe', 'pipe', 'pipe'] });
    own(child.pid);
    const mcp = new DeepMcp(child);
    const reply = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: claudeCode() });
    if (!reply.result) throw Error(`BLOCKED: deep mcp refused initialize: ${JSON.stringify(reply)}`);
    mcp.notify('notifications/initialized');
    return mcp;
  }

  private until<T>(found: () => T | undefined, timeoutMs: number, what: string): Promise<T> {
    return new Promise((resolve, reject) => {
      const finish = () => { clearTimeout(timer); this.wakers.delete(check); };
      const timer = setTimeout(() => { finish(); reject(Error(`${what}: nothing within ${timeoutMs} ms; deep mcp said: ${this.err}`)); }, timeoutMs);
      const check = () => {
        const value = found();
        if (value !== undefined) { finish(); resolve(value); return; }
        if (this.child.exitCode !== null) { finish(); reject(Error(`${what}: deep mcp exited ${this.child.exitCode}: ${this.err}`)); }
      };
      this.wakers.add(check);
      check();
    });
  }

  request(method: string, params: Line = {}, timeoutMs = 180_000): Promise<Line> {
    const id = `ac4445#${++this.ids}`;
    this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return this.until(() => this.lines.find((l) => l.id === id && ('result' in l || 'error' in l)), timeoutMs, `${method} (${id})`);
  }

  notify(method: string, params: Line = {}): void {
    this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  }

  async call(name: string, args: Line): Promise<Outcome> {
    return outcomeOf(await this.request('tools/call', { name, arguments: args }), 0);
  }

  async read(uri: string): Promise<{ text: string | undefined; reply: Line }> {
    const reply = await this.request('resources/read', { uri });
    const text = reply.result?.contents?.[0]?.text;
    return { text: typeof text === 'string' ? text : undefined, reply };
  }

  async resources(): Promise<Line[]> {
    const reply = await this.request('resources/list');
    if (!Array.isArray(reply.result?.resources)) throw Error(`resources/list gave no resources: ${JSON.stringify(reply).slice(0, 2000)}`);
    return reply.result.resources as Line[];
  }

  close(): void {
    this.child.stdin!.end();
  }
}

export function dot(extra: Line = {}, r = 60): Line {
  return {
    format: 1,
    profile: 'figure',
    title: 'Dot',
    description: 'One accent dot.',
    size: [640, 360],
    requires: { modules: { marks2d: '^1' } },
    items: { dot: { id: 'dot', kind: 'circle@1', name: 'Dot', order: 'a0', params: { center: [320, 180], r, paint: { fill: { role: 'accent' } } }, ...extra } },
  };
}
