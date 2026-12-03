import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';

export const AC = {
  blank: '#4407.f552e55d',
  malformed: '#4407.c5582e0a',
  planted: '#4407.8784e06b',
};

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const NODE = process.execPath;
const CLI = join(REPO, 'packages/cli/dist/main.js');
export const TEST_MS = 120_000;
export const SETUP_MS = 30_000;
export const REPLY_MS = 10_000;
export const FAST_FAIL_MS = 500;
const TOOL = 'deep_wait';

export type Line = { [key: string]: any };
export type HubCall = { connection: number; id: string; arguments: unknown };

const made: string[] = [];
const children = new Set<ChildProcessWithoutNullStreams>();
const sockets = new Set<net.Socket>();
const servers: net.Server[] = [];
afterAll(() => {
  for (const child of children) child.kill('SIGKILL');
  for (const sock of sockets) sock.destroy();
  for (const server of servers.splice(0)) server.close();
  for (const path of made.splice(0).reverse()) rmSync(path, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}, 60_000);

function changedWithin(events: EventEmitter, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); events.off('change', done); resolve(); };
    // deadline: bounds one wait for the next line, call or exit, so a process that never answers fails its assertion instead of hanging.
    const timer = setTimeout(done, ms);
    events.on('change', done);
  });
}

async function seenBy<T>(events: EventEmitter, look: () => T | undefined, stopped: () => boolean, ms: number): Promise<T | undefined> {
  const until = Date.now() + ms;
  for (;;) {
    const found = look();
    const left = until - Date.now();
    if (found !== undefined || stopped() || left <= 0) return found;
    await changedWithin(events, left);
  }
}

export class StubHub {
  readonly calls: HubCall[] = [];
  connections = 0;
  private readonly events = new EventEmitter();
  private readonly byConnection = new Map<number, net.Socket>();
  private readonly server: net.Server;

  constructor(home: string) {
    mkdirSync(join(home, '.deepbuild'), { recursive: true });
    this.server = net.createServer((sock) => {
      const connection = ++this.connections;
      sockets.add(sock);
      this.byConnection.set(connection, sock);
      let buffer = '';
      let greeted = false;
      sock.on('error', () => undefined);
      sock.write('{"v":1,"hello":"hub"}\n');
      sock.setEncoding('utf8').on('data', (text: string) => {
        buffer += text;
        for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
          const message = JSON.parse(buffer.slice(0, end)) as Line;
          buffer = buffer.slice(end + 1);
          if (!greeted) {
            greeted = true;
            sock.write('{"v":1,"role":"mcp"}\n');
          } else if (message.method === 'mcp.call') {
            this.calls.push({ connection, id: String(message.id), arguments: message.params?.arguments });
            this.events.emit('change');
          }
        }
      });
    });
    servers.push(this.server);
    this.server.listen(join(home, '.deepbuild', 'hub.sock'));
  }

  async listening(): Promise<void> {
    if (this.server.listening) return;
    await new Promise<void>((resolve, reject) => { this.server.once('listening', resolve); this.server.once('error', reject); });
  }

  async callsBy(count: number, mcp: DeepMcp): Promise<HubCall[]> {
    const calls = await seenBy(this.events, () => (this.calls.length >= count ? this.calls.slice(0, count) : undefined), () => mcp.exited !== undefined, SETUP_MS);
    if (!calls) throw Error(`BLOCKED: the stub hub saw ${this.calls.length} of ${count} mcp.call lines within ${SETUP_MS / 1000} s; ${mcp.shown()}`);
    return calls;
  }

  callOn(connection: number, mcp: DeepMcp): Promise<HubCall | undefined> {
    return seenBy(this.events, () => this.calls.find((call) => call.connection === connection), () => mcp.exited !== undefined, REPLY_MS);
  }

  dropConnections(): void {
    for (const sock of this.byConnection.values()) sock.destroy();
  }

  send(connection: number, bytes: string): Promise<void> {
    return new Promise((resolve, reject) => this.byConnection.get(connection)!.write(bytes, (error) => (error ? reject(error) : resolve())));
  }
}

export const replyLine = (call: HubCall, result: unknown): string => `${JSON.stringify({ v: 1, id: call.id, result })}\n`;

export class DeepMcp {
  readonly lines: Line[] = [];
  stderr = '';
  exited: number | null | undefined = undefined;
  private readonly events = new EventEmitter();
  private readonly child: ChildProcessWithoutNullStreams;

  constructor(home: string, cwd: string) {
    if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is not built; run npm ci and npm run build --workspaces first`);
    const env: NodeJS.ProcessEnv = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT|TMUX)/.test(key) || key === 'NODE_OPTIONS') continue;
      env[key] = value;
    }
    this.child = spawn(NODE, [CLI, 'mcp'], { cwd, env: { ...env, HOME: home, TMPDIR: cwd, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`, LC_ALL: 'C' }, stdio: ['pipe', 'pipe', 'pipe'] });
    children.add(this.child);
    let out = '';
    this.child.stdout.setEncoding('utf8').on('data', (text: string) => {
      out += text;
      for (let end = out.indexOf('\n'); end >= 0; end = out.indexOf('\n')) {
        const line = out.slice(0, end);
        out = out.slice(end + 1);
        try { this.lines.push(JSON.parse(line) as Line); } catch { this.lines.push({ unparsed: line.slice(0, 1500) }); }
      }
      this.events.emit('change');
    });
    this.child.stderr.setEncoding('utf8').on('data', (text: string) => { this.stderr = (this.stderr + text).slice(-6000); });
    this.child.stdin.on('error', () => undefined);
    this.child.on('close', (code) => {
      this.exited = code;
      children.delete(this.child);
      this.events.emit('change');
    });
  }

  write(text: string): void {
    this.child.stdin.write(text);
  }

  answerTo(id: number, ms: number): Promise<Line | undefined> {
    return seenBy(this.events, () => this.lines.find((line) => line.id === id), () => this.exited !== undefined, ms);
  }

  answersTo(ids: number[], ms: number): Promise<Line[] | undefined> {
    return seenBy(this.events, () => {
      const answers = ids.map((id) => this.lines.find((line) => line.id === id));
      return answers.every((answer) => answer !== undefined) ? (answers as Line[]) : undefined;
    }, () => this.exited !== undefined, ms);
  }

  async endOfInput(hub: StubHub): Promise<{ exit: number | null | 'still running'; stderr: string }> {
    this.child.stdin.end();
    hub.dropConnections();
    await seenBy(this.events, () => (this.exited !== undefined ? true : undefined), () => false, REPLY_MS);
    if (this.exited === undefined) {
      this.child.kill('SIGKILL');
      return { exit: 'still running', stderr: this.stderr };
    }
    return { exit: this.exited, stderr: this.stderr };
  }

  shown(): string {
    const state = this.exited === undefined ? 'deep mcp is still running' : `deep mcp exited with ${this.exited}`;
    return `${state}; it wrote ${JSON.stringify(this.lines).slice(0, 1500)}; its stderr: ${this.stderr.trim().slice(0, 1500) || '(empty)'}`;
  }
}

export const toolCall = (id: number, args: unknown): string => `${JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: TOOL, arguments: args } })}\n`;

export const failedCall = (answer: Line | undefined): boolean => answer?.result?.isError === true;

export const cleanExit = { exit: 0, stderr: '' };

export async function deepMcpOnAStubHub(): Promise<{ hub: StubHub; mcp: DeepMcp }> {
  const dir = realpathSync(mkdtempSync('/tmp/dm4407-'));
  made.push(dir);
  const home = join(dir, 'h');
  mkdirSync(home);
  const hub = new StubHub(home);
  await hub.listening();
  const mcp = new DeepMcp(home, dir);
  mcp.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-4407', version: '0' } } })}\n`);
  const opened = await mcp.answerTo(1, SETUP_MS);
  if (!opened?.result) throw Error(`BLOCKED: deep mcp didn't answer initialize within ${SETUP_MS / 1000} s; ${mcp.shown()}`);
  return { hub, mcp };
}
