import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { countTokens } from 'gpt-tokenizer/encoding/o200k_base';
import { onTestFinished } from 'vitest';

export type Obj = Record<string, unknown>;
export interface Tool { name: string; description?: string; inputSchema?: Obj; [key: string]: unknown }

export const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const CLI = join(root, 'packages/cli/dist/main.js');
export const SKILL = join(root, 'skills/deepbuild/SKILL.md');

export const BUDGET = 2000;
export const CORE = ['deep_status', 'deep_search', 'deep_ask', 'deep_wait', 'deep_open_item', 'deep_claim', 'deep_evidence', 'deep_run', 'deep_propose', 'deep_env'] as const;
export const CANVAS = ['deep_show', 'deep_kinds', 'deep_query', 'deep_job'] as const;
export const DRIVE = ['deep_drive'] as const;
export const HOSTS = ['deep_root_plan'] as const;
export const EVERY_TOOL = [...CORE, ...CANVAS, ...DRIVE, ...HOSTS];
export const SHIPPED_AGENTS = ['claude-code', 'codex', 'cursor', 'pi', 'opencode'] as const;
export const LIST_CHANGED = 'notifications/tools/list_changed';
export const UNLISTED_CLIENT = { name: 'acceptance-5284-unlisted-client', version: '1.0.0' };

export const tokens = (value: unknown): number => countTokens(typeof value === 'string' ? value : JSON.stringify(value));

export const sortedNames = (tools: readonly Tool[]): string[] => tools.map((tool) => tool.name).sort();

export function readFacts(agent: string): Obj {
  return JSON.parse(readFileSync(join(root, `adapters/${agent}.facts.json`), 'utf8')) as Obj;
}

export function recordedClientName(agent: string, version: string): string | undefined {
  const file = join(root, `adapters/corpus/${agent}/${version}/mcp-initialize.json`);
  if (!existsSync(file)) return undefined;
  const recorded = JSON.parse(readFileSync(file, 'utf8')) as Obj;
  const params = (recorded.params ?? (recorded.request as Obj | undefined)?.params ?? recorded) as Obj;
  const info = (params.clientInfo ?? recorded.clientInfo) as Obj | undefined;
  return typeof info?.name === 'string' ? info.name : undefined;
}

export function clientNameOf(block: Obj): unknown {
  return block.client ?? block.clientName ?? (block.clientInfo as Obj | undefined)?.name ?? block.name;
}

export interface Reading { agent: string; client: string; version: string; rereads: boolean | null; loading: unknown }

export function toolLoadingWay(facts: Obj, version: string): unknown {
  const entries = Array.isArray((facts.toolLoading as Obj | undefined)?.entries) ? ((facts.toolLoading as Obj).entries as Obj[]) : [];
  return entries.find((entry) => Array.isArray(entry.versions) && (entry.versions as unknown[]).includes(version))?.way;
}

export const getsLeanList = (reading: Reading): boolean => reading.rereads === true && reading.loading !== 'search';

export function rereadReadings(): Reading[] {
  return SHIPPED_AGENTS.flatMap((agent) => {
    const facts = readFacts(agent);
    const block = facts.toolListChanged as Obj | undefined;
    const client = block ? clientNameOf(block) : undefined;
    const entries = Array.isArray(block?.entries) ? (block.entries as Obj[]) : [];
    if (typeof client !== 'string') return [];
    return entries.flatMap((entry) => (Array.isArray(entry.versions) ? (entry.versions as string[]) : []).map((version) => ({ agent, client, version, rereads: entry.rereads as boolean | null, loading: toolLoadingWay(facts, version) })));
  });
}

export function factsFailures(agent: string, facts: Obj): string[] {
  const failures: string[] = [];
  const versions = Array.isArray(facts.versions) ? (facts.versions as string[]) : [];
  const block = facts.toolListChanged as Obj | undefined;
  if (!block || typeof block !== 'object') return [`${agent}: its facts hold no toolListChanged`];
  const client = clientNameOf(block);
  if (typeof client !== 'string' || client.length === 0) failures.push(`${agent}: toolListChanged names no client name as given at initialize`);
  const entries = Array.isArray(block.entries) ? (block.entries as Obj[]) : [];
  for (const version of versions) {
    const covering = entries.filter((entry) => Array.isArray(entry.versions) && (entry.versions as unknown[]).includes(version));
    if (covering.length !== 1) { failures.push(`${agent} ${version}: ${covering.length} toolListChanged entries name this version, not 1`); continue; }
    const entry = covering[0]!;
    if (!(entry.rereads === true || entry.rereads === false || entry.rereads === null)) failures.push(`${agent} ${version}: rereads is ${JSON.stringify(entry.rereads)}, not true, false or null`);
    if (typeof entry.source !== 'string' || entry.source.trim().length === 0) failures.push(`${agent} ${version}: the entry says nowhere it was read (no source)`);
  }
  return failures;
}

export function scratchHome(): string {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'deep-5284-')));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

export class McpSession {
  readonly replies = new Map<string, Obj>();
  readonly notifications: Obj[] = [];
  private readonly wakers = new Set<() => void>();
  private err = '';
  private ids = 0;
  private constructor(readonly child: ChildProcess) {
    createInterface({ input: child.stdout! }).on('line', (raw) => {
      let message: Obj | undefined;
      try { message = JSON.parse(raw) as Obj; } catch { message = undefined; }
      if (message && message.id !== undefined && message.method === undefined) this.replies.set(JSON.stringify(message.id), message);
      else if (message && typeof message.method === 'string') this.notifications.push(message);
      for (const wake of [...this.wakers]) wake();
    });
    child.stderr!.setEncoding('utf8').on('data', (text: string) => { this.err = (this.err + text).slice(-4000); });
  }

  static start(): McpSession {
    if (!existsSync(CLI)) throw Error(`BLOCKED: deep mcp isn't built at packages/cli/dist/main.js: npm run build --workspaces`);
    const home = scratchHome();
    const child = spawn(process.execPath, [CLI, 'mcp'], { cwd: home, env: { ...process.env, HOME: home }, stdio: ['pipe', 'pipe', 'pipe'] });
    const session = new McpSession(child);
    onTestFinished(() => session.stop());
    return session;
  }

  get stderr(): string { return this.err; }

  notify(method: string, params: Obj = {}): void {
    this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  }

  send(method: string, params: Obj = {}): string {
    const id = ++this.ids;
    this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return JSON.stringify(id);
  }

  async until(done: () => boolean, what: string, timeoutMs: number): Promise<void> {
    const due = Date.now() + timeoutMs;
    while (!done()) {
      if (Date.now() > due) throw Error(`${what} did not come in ${timeoutMs} ms (exit ${this.child.exitCode}); stderr: ${this.err}`);
      await new Promise<void>((resolve) => {
        const wake = (): void => { clearTimeout(timer); this.wakers.delete(wake); resolve(); };
        const timer = setTimeout(wake, 200); // deadline: bounds one wait for the next line, which wakes it sooner
        this.wakers.add(wake);
      });
    }
  }

  async request(method: string, params: Obj = {}, timeoutMs = 30_000): Promise<Obj> {
    const key = this.send(method, params);
    await this.until(() => this.replies.has(key), `a reply to ${method}`, timeoutMs);
    return this.replies.get(key)!;
  }

  async initialize(clientInfo: { name: string; version: string }): Promise<Obj> {
    const reply = await this.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo });
    if (!reply.result) throw Error(`BLOCKED: deep mcp refused initialize as ${clientInfo.name} ${clientInfo.version}: ${JSON.stringify(reply)}`);
    this.notify('notifications/initialized');
    return reply.result as Obj;
  }

  async listTools(): Promise<Tool[]> {
    const reply = await this.request('tools/list');
    const tools = (reply.result as Obj | undefined)?.tools;
    if (!Array.isArray(tools)) throw Error(`tools/list gave no tools: ${JSON.stringify(reply).slice(0, 1000)}`);
    return tools as Tool[];
  }

  listChangedCount(): number {
    return this.notifications.filter((message) => message.method === LIST_CHANGED).length;
  }

  stop(): void {
    if (this.child.exitCode !== null || this.child.signalCode !== null) return;
    this.child.stdin!.end();
    const pid = this.child.pid;
    // deadline: bounds the wait for a server to exit after its stdin closes, then stops it by its PID
    setTimeout(() => { if (this.child.exitCode === null && this.child.signalCode === null && pid) try { process.kill(pid, 'SIGKILL'); } catch { return; } }, 1000).unref();
  }
}

export function rereadingClient(): Reading {
  const found = rereadReadings().find(getsLeanList);
  if (!found) throw Error('BLOCKED: no shipped agent\'s facts say, at any version, that its client re-reads tools/list and does not load tools by search, so no client gets the lean start list');
  return found;
}

export async function leanSession(): Promise<{ session: McpSession; initialize: Obj; tools: Tool[]; client: Reading }> {
  const client = rereadingClient();
  const session = McpSession.start();
  const initialize = await session.initialize({ name: client.client, version: client.version });
  const tools = await session.listTools();
  return { session, initialize, tools, client };
}

export async function fullList(clientInfo: { name: string; version: string }): Promise<Tool[]> {
  const session = McpSession.start();
  await session.initialize(clientInfo);
  return session.listTools();
}

export function startTokens(tools: readonly Tool[]): { list: number; skill: number; total: number } {
  const list = tools.reduce((sum, tool) => sum + tokens(tool), 0);
  const skill = tokens(readFileSync(SKILL, 'utf8'));
  return { list, skill, total: list + skill };
}

export async function grownAfter(session: McpSession, act: () => Promise<unknown>): Promise<Tool[]> {
  const before = session.listChangedCount();
  await act();
  await session.until(() => session.listChangedCount() > before, LIST_CHANGED, 20_000);
  return session.listTools();
}
