import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hubWorld, REPO, type HubWorld } from '../../../tests/acceptance/363/hub.ts';
import { toolList } from '../src/tools.js';

type Line = { [key: string]: any };
const HOOK = join(REPO, 'target/debug/deep-hook');
const CLI = join(REPO, 'packages/cli/dist/main.js');
const SIDES = { node: [process.execPath, CLI, 'mcp'], rust: [HOOK, 'mcp'] } as const;
type Side = keyof typeof SIDES;
const TOOLS = toolList().map((t) => t.name);

const made: string[] = [];
const children = new Set<ChildProcessWithoutNullStreams>();
const hubs: net.Server[] = [];
afterAll(() => {
  for (const child of children) try { process.kill(-child.pid!, 'SIGKILL'); } catch { return; }
  for (const hub of hubs) hub.close();
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});
function home(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh3504-'));
  made.push(dir);
  mkdirSync(join(dir, '.deepbuild'), { recursive: true });
  return dir;
}

class Server {
  readonly raw: string[] = [];
  private readonly events = new EventEmitter();
  private readonly child: ChildProcessWithoutNullStreams;
  constructor(readonly side: Side, dir: string) {
    const env: NodeJS.ProcessEnv = {};
    for (const [key, value] of Object.entries(process.env)) if (!/^(DEEP_|XDG_|CLAUDE|CODEX|NODE_OPTIONS)/.test(key)) env[key] = value;
    const [command, ...args] = SIDES[side];
    this.child = spawn(command, args, { cwd: dir, env: { ...env, HOME: dir, LC_ALL: 'C' }, stdio: ['pipe', 'pipe', 'pipe'], detached: true });
    children.add(this.child);
    let out = '';
    this.child.stdout.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      for (let i = out.indexOf('\n'); i >= 0; i = out.indexOf('\n')) { this.raw.push(out.slice(0, i)); out = out.slice(i + 1); }
      this.events.emit('line');
    });
    this.child.stdin.on('error', () => undefined);
    this.child.on('close', () => this.events.emit('line'));
  }
  write(text: string): Promise<void> {
    return new Promise((resolve) => this.child.stdin.write(text, () => resolve()));
  }
  send(id: unknown, method: string, params?: unknown): Promise<void> {
    return this.write(`${JSON.stringify({ jsonrpc: '2.0', ...(id === undefined ? {} : { id }), method, ...(params === undefined ? {} : { params }) })}\n`);
  }
  reply(id: unknown, ms = 30_000): Promise<string | undefined> {
    const find = () => this.raw.find((l) => { try { return JSON.parse(l).id === id; } catch { return false; } });
    return new Promise((resolve) => {
      const check = () => { if (find() !== undefined || this.child.exitCode !== null) done(); };
      const done = () => { clearTimeout(timer); this.events.off('line', check); resolve(find()); };
      // deadline: how long a reply may take; a server that writes none fails the test instead of hanging it.
      const timer = setTimeout(done, ms);
      this.events.on('line', check);
      check();
    });
  }
  async ask(id: unknown, method: string, params?: unknown, ms?: number): Promise<string | undefined> {
    await this.send(id, method, params);
    return this.reply(id, ms);
  }
  async open(client = 'deep-server-test'): Promise<void> {
    const init = await this.ask('init', 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: client, version: '1.2' } });
    if (!init || !JSON.parse(init).result) throw Error(`the ${this.side} server (${SIDES[this.side].join(' ')}) refused initialize: ${init}`);
    await this.send(undefined, 'notifications/initialized', {});
  }
}
const bytes = (line: string | undefined): string | undefined => line?.replace(/^\{"jsonrpc":"2\.0","id":("[^"]*"|\d+),/, '{"jsonrpc":"2.0",');

const REFUSALS: Record<string, Line> = {
  deep_claim: { code: 'not_found', retryable: false, remediation: 'Commit your work, or give commit as its full SHA.', path: '/params/arguments/commit', actual: '', evidence: [], next: { tool: 'deep_claim', example_args: { commit: '<the full 40-character SHA>' } } },
  deep_search: { code: 'type', retryable: false, remediation: 'Give query as a string.', path: '/params/arguments/query', actual: '7', evidence: [] },
};

class FixtureHub {
  readonly calls: Line[] = [];
  readonly cancels: Line[] = [];
  private readonly held = new Map<string, net.Socket>();
  private readonly events = new EventEmitter();
  constructor(dir: string, private readonly holding: string[] = [], private readonly refusing = false) {
    const server = net.createServer((sock) => {
      let buffer = '';
      let greeted = false;
      sock.on('error', () => undefined);
      sock.write('{"v":1,"hello":"hub"}\n');
      sock.setEncoding('utf8').on('data', (d: string) => {
        buffer += d;
        for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
          const message = JSON.parse(buffer.slice(0, i)) as Line;
          buffer = buffer.slice(i + 1);
          if (!greeted) { greeted = true; sock.write('{"v":1,"role":"mcp"}\n'); continue; }
          if (message.method === 'mcp.cancel') this.cancels.push(message);
          if (message.method === 'mcp.tools') sock.write(`${JSON.stringify({ v: 1, id: message.id, result: { tools: [{ name: 'deep_hub_listed', inputSchema: { type: 'object' } }] } })}\n`);
          if (message.method === 'mcp.call') {
            this.calls.push(message);
            const { tool, arguments: args, client } = message.params as Line;
            const refusal = this.refusing ? REFUSALS[tool] : undefined;
            const { next, ...error } = refusal ?? {};
            if (refusal) sock.write(`${JSON.stringify({ v: 1, id: message.id, error, ...(next ? { next } : {}) })}\n`);
            else if (this.holding.includes(tool)) this.held.set(message.id, sock);
            else sock.write(`${JSON.stringify({ v: 1, id: message.id, result: { tool, arguments: args, client, status: tool === 'deep_env' ? 'BLOCKED' : 'ok' } })}\n`);
          }
          this.events.emit('message');
        }
      });
    });
    hubs.push(server);
    server.listen(join(dir, '.deepbuild', 'hub.sock'));
  }
  answer(id: string, result: Line): void {
    this.held.get(id)?.write(`${JSON.stringify({ v: 1, id, result })}\n`);
  }
  until(pred: () => boolean, ms = 10_000): Promise<boolean> {
    return new Promise((resolve) => {
      const check = () => { if (pred()) done(); };
      const done = () => { clearTimeout(timer); this.events.off('message', check); resolve(pred()); };
      // deadline: how long the hub waits for what a server sends it.
      const timer = setTimeout(done, ms);
      this.events.on('message', check);
      check();
    });
  }
}

beforeAll(() => {
  if (!existsSync(HOOK)) throw Error(`BLOCKED: build deep-hook first (cargo build -p deep-hook): ${HOOK}`);
  if (!existsSync(CLI)) throw Error(`BLOCKED: build the CLI first (npm run build --workspaces): ${CLI}`);
});

describe('tools/list is deep mcp\'s, byte for byte', () => {
  let w: HubWorld;
  beforeAll(async () => { w = await hubWorld([]); }, 240_000);

  it('with the hub up and with it away', async () => {
    const away = home();
    for (const [where, dir] of [['up', w.hub.home], ['away', away]] as const) {
      const [node, rust] = [new Server('node', dir), new Server('rust', dir)];
      await Promise.all([node.open(), rust.open()]);
      const [n, r] = await Promise.all([node.ask(2, 'tools/list', {}), rust.ask(2, 'tools/list', {})]);
      const names = (line: string | undefined): string[] => { try { return JSON.parse(line!).result.tools.map((t: Line) => t.name); } catch { return []; } };
      const missing = names(n).filter((name) => !names(r).includes(name));
      expect(missing, `with the hub ${where}, deep-hook mcp lists no ${missing.join(', ')}; it wrote ${r?.slice(0, 300)}`).toEqual([]);
      expect(names(n), `with the hub ${where}, deep mcp lists the tools`).toEqual(expect.arrayContaining(['deep_status']));
      expect(bytes(r), `with the hub ${where}`).toBe(bytes(n));
    }
  }, 120_000);
});

it('deep-hook returns the verified preview once and omits missing, corrupt and non-PNG snapshots', async () => {
  const dir = home();
  const hub = new FixtureHub(dir, ['deep_show']);
  const server = new Server('rust', dir);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  const hold = (bytes: Buffer, sha = createHash('sha256').update(bytes).digest('hex')) => {
    const root = join(dir, '.deepbuild', 'evidence', sha.slice(0, 2));
    mkdirSync(root, { recursive: true });
    writeFileSync(join(root, sha.slice(2)), bytes);
    return sha;
  };
  const shot = hold(png);
  const snapshots = [shot, shot, 'f'.repeat(64), hold(png, 'a'.repeat(64)), hold(Buffer.from('{}'))].map(sha256 => ({ sha256 }));
  await server.open();
  await server.send(2, 'tools/call', { name: 'deep_show', arguments: { doc: null, include: ['pixels'] } });
  expect(await hub.until(() => hub.calls.length === 1)).toBe(true);
  hub.answer(hub.calls[0]!.id, { outcome: 'presented', snapshots });
  const { result } = JSON.parse((await server.reply(2))!);
  expect(result.structuredContent.snapshots).toEqual(snapshots);
  expect(result.content.slice(1)).toEqual([{ type: 'image', mimeType: 'image/png', data: png.toString('base64') }]);
}, 60_000);

describe('each deep_* tool called once through both servers against one fixture hub', () => {
  it('returns equal results, the call\'s arguments and client reaching the hub', async () => {
    const dir = home();
    const hub = new FixtureHub(dir);
    const servers = (['node', 'rust'] as const).map((side) => new Server(side, dir));
    await Promise.all(servers.map((s) => s.open()));
    for (const [i, tool] of TOOLS.entries()) {
      const args = { request: `r-${tool}`, n: i, nested: { b: [1, 'x', null], a: { '2': true, z: 0.5 } } };
      const [n, r] = await Promise.all(servers.map((s) => s.ask(100 + i, 'tools/call', { name: tool, arguments: args })));
      expect(JSON.parse(n!).result.structuredContent, `setup: deep mcp sent ${tool}'s arguments to the fixture hub`).toMatchObject({ tool, arguments: args });
      expect(bytes(r), `${tool}: deep-hook mcp's result is deep mcp's`).toBe(bytes(n));
    }
    expect(hub.calls.length, 'every call reached the fixture hub, once from each server').toBe(2 * TOOLS.length);
    const [n, r] = await Promise.all(servers.map((s) => s.ask(99, 'tools/list', {})));
    expect(JSON.parse(r!).result.tools, 'while the hub answers, the list is the hub\'s').toEqual([{ name: 'deep_hub_listed', inputSchema: { type: 'object' } }]);
    expect(bytes(r)).toBe(bytes(n));
  }, 120_000);

  it('a tool that isn\'t listed, and other methods, are answered alike', async () => {
    const dir = home();
    new FixtureHub(dir);
    const servers = (['node', 'rust'] as const).map((side) => new Server(side, dir));
    await Promise.all(servers.map((s) => s.open()));
    const asks: [string, Line][] = [['tools/call', { name: 'deep_stauts', arguments: {} }], ['tools/call', { name: 'nothing_like_it', arguments: {} }], ['tools/call', { name: 'deep_start', arguments: {} }], ['ping', {}], ['resources/read', { uri: 'deep://codes/required' }], ['no/such', {}]];
    for (const [i, [method, params]] of asks.entries()) {
      const [n, r] = await Promise.all(servers.map((s) => s.ask(200 + i, method, params)));
      expect(bytes(r), `${method} ${JSON.stringify(params)}`).toBe(bytes(n));
    }
  }, 60_000);
});

describe('a refusal with a next hint', () => {
  it('reaches the agent from both servers alike, the refusal its one text block and its next hint a resource beside it, never inside', async () => {
    const dir = home();
    new FixtureHub(dir, [], true);
    const servers = (['node', 'rust'] as const).map((side) => new Server(side, dir));
    await Promise.all(servers.map((s) => s.open()));
    for (const [i, tool] of ['deep_claim', 'deep_search'].entries()) {
      const [n, r] = await Promise.all(servers.map((s) => s.ask(300 + i, 'tools/call', { name: tool, arguments: {} })));
      expect(bytes(r), `${tool}: deep-hook mcp's refusal is deep mcp's`).toBe(bytes(n));
      const { next, ...error } = REFUSALS[tool]!;
      const content = JSON.parse(r!).result.content as Line[];
      expect(content.filter((c) => c.type === 'text').map((c) => JSON.parse(c.text)), `${tool}: the refusal's one text block is error@2`).toEqual([error]);
      expect(content.filter((c) => c.type === 'resource').map((c) => JSON.parse(c.resource.text)), `${tool}: its hint is a resource beside it`).toEqual(next ? [{ next }] : []);
    }
  }, 60_000);
});

describe('a cancel, the line cap and a held call under Codex', () => {
  it('a cancelled call reaches the hub as cancelled and gets no reply', async () => {
    const dir = home();
    const hub = new FixtureHub(dir, ['deep_wait']);
    const server = new Server('rust', dir);
    await server.open();
    await server.send(7, 'tools/call', { name: 'deep_wait', arguments: { timeout_s: 30 } });
    expect(await hub.until(() => hub.calls.length === 1), 'setup: the call reached the fixture hub').toBe(true);
    const call = hub.calls[0]!.id as string;
    await server.send(undefined, 'notifications/cancelled', { requestId: 7, reason: 'the person pressed Esc' });
    expect(await hub.until(() => hub.cancels.length > 0), `the hub is told call 7 (${call}) was cancelled`).toBe(true);
    expect(hub.cancels[0]!.params, 'the cancel names the hub\'s call').toEqual({ call });
    hub.answer(call, { status: 'still_waiting' });
    expect(await server.ask(8, 'tools/call', { name: 'deep_status', arguments: {} }), 'setup: the next call is answered').toBeDefined();
    expect(server.raw.filter((l) => JSON.parse(l).id === 7), 'call 7, cancelled, gets no reply').toEqual([]);
  }, 60_000);

  it('a 17 MiB line is refused with deep mcp\'s words, and the next line is served', async () => {
    const dir = home();
    const servers = (['node', 'rust'] as const).map((side) => new Server(side, dir));
    await Promise.all(servers.map((s) => s.open()));
    const long = `{"jsonrpc":"2.0","id":1,"method":"ping","params":{"pad":"${'a'.repeat(17 * 1024 * 1024)}"}}\n`;
    await Promise.all(servers.map((s) => s.write(long)));
    const [n, r] = await Promise.all(servers.map((s) => s.ask(2, 'ping', {})));
    expect(r, 'the line after it is served').toBe(n);
    const refusal = (s: Server) => s.raw.find((l) => l.includes('-32600'));
    expect(refusal(servers[1]!), 'refused with deep mcp\'s words').toBe(refusal(servers[0]!));
    expect(refusal(servers[0]!), 'setup: deep mcp refused it').toMatch(/16 MiB/);
  }, 120_000);

  it('a held deep_ask under a Codex client waits as long as Codex\'s tool timeout', async () => {
    const dir = home();
    mkdirSync(join(dir, '.codex'));
    writeFileSync(join(dir, '.codex', 'config.toml'), '[mcp_servers.deep]\ncommand = "deep-hook"\ntool_timeout_sec = 64\n');
    new FixtureHub(dir, ['deep_ask']);
    const servers = (['node', 'rust'] as const).map((side) => new Server(side, dir));
    await Promise.all(servers.map((s) => s.open('codex-mcp-client')));
    await Promise.all(servers.map((s) => s.send(3, 'tools/call', { name: 'deep_ask', arguments: { question: 'which?' } })));
    const early = await Promise.all(servers.map((s) => s.reply(3, 61_000)));
    expect(early, 'neither server has answered 61 s in').toEqual([undefined, undefined]);
    const [n, r] = await Promise.all(servers.map((s) => s.reply(3, 8_000)));
    expect(n, 'setup: deep mcp answers at Codex\'s tool timeout').toMatch(/did not answer in time/);
    expect(bytes(r), 'deep-hook mcp answers as deep mcp does, at the same time').toBe(bytes(n));
  }, 120_000);
});

describe('with the hub away', () => {
  it('each call is answered within a second that the hub is unreachable, and the list is still served', async () => {
    const dir = home();
    const servers = (['node', 'rust'] as const).map((side) => new Server(side, dir));
    await Promise.all(servers.map((s) => s.open()));
    for (const [i, tool] of TOOLS.entries()) {
      const [n, r] = await Promise.all(servers.map((s) => s.ask(300 + i, 'tools/call', { name: tool, arguments: {} }, 1000)));
      expect(r, `${tool}: deep-hook mcp answers within a second`).toBeDefined();
      expect(JSON.parse(r!).result, tool).toMatchObject({ isError: true, content: [{ text: expect.stringContaining('"code":"unavailable"') }] });
      expect(JSON.parse(r!).result.structuredContent, `${tool}: never a success`).toBeUndefined();
      expect(bytes(r), tool).toBe(bytes(n));
    }
    const list = await servers[1]!.ask(9, 'tools/list', {}, 2000);
    expect(JSON.parse(list ?? '{}').result?.tools?.length, 'the list is still served').toBe(TOOLS.length);
  }, 120_000);
});
