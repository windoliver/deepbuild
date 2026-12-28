import { mkdirSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { allEvents, cleanup as cleanup16, control, sleep, startHub, tempDir, type Ev, type Hub, type Line } from '../16/helpers.ts';
import { askData, seed, sha256 } from '../26/helpers.ts';
import { definitionLocked, taskCreated } from '../14/helpers.ts';

export { sleep, type Ev, type Line };

export const SURFACE = {
  config: (port: number, origins: string[]): Line => ({ mcp: { gateway: { listen: `127.0.0.1:${port}`, origins } } }),
  path: '/mcp',
  pairMethod: 'mcp.pair',
  pairParams: (scope: Scope): Line => ({ scope }),
  pairCode: (result: Line): unknown => result.code,
  exchangePath: '/pair',
  exchangeBody: (code: string): Line => ({ code }),
  token: (body: Line): unknown => body.token,
  tokenId: (body: Line): unknown => body.token_id,
  revokeMethod: 'mcp.revoke',
  revokeParams: (tokenId: string): Line => ({ token_id: tokenId }),
  allowedOrigin: 'https://allowed.example',
  refusedOrigin: 'https://evil.example',
  plantSkipsScope: 'gateway-skips-scope',
  protocolVersion: '2025-06-18',
} as const;

export type Scope = 'read_only' | 'propose' | 'work_run';
export const SCOPES: readonly Scope[] = ['read_only', 'propose', 'work_run'];

export const cleanup = cleanup16;

export interface Gateway { hub: Hub; home: string; url: string; base: string; ask: string; task: string }

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(port));
    });
  });
}
function accepts(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = net.connect(port, '127.0.0.1');
    const timer = setTimeout(() => { sock.destroy(); resolve(false); }, 500);
    sock.once('connect', () => { clearTimeout(timer); sock.destroy(); resolve(true); });
    sock.once('error', () => { clearTimeout(timer); resolve(false); });
  });
}

export const SESSION = 'S4027A';
export const TASK = 'task:01J4027TASKREF00000000000';

export async function gateway(o: { plant?: string } = {}): Promise<Gateway> {
  const dir = tempDir();
  const home = join(dir, 'h');
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  let ask = '';
  await seed(home, async (s) => {
    await s.start(SESSION);
    const conn = { writer: 'core', actor: 'you', scope: 'you', session: SESSION, project: 'shop' };
    const question = 'Push the release branch to the shop remote?';
    ask = await s.asks.raise(conn, 'effect.push', askData('authority', question, s.now()), { steps: [{ does: 'Push release to origin', changes: ['origin'], undo: 'Revert it with a new commit', public: false, cost: 0 }], diff: sha256(question) });
    await s.record.append(conn, taskCreated(s.now(), TASK, SESSION, 'Ship the cart'));
    await s.record.append(conn, definitionLocked(s.now() + 1, TASK, 'a'.repeat(64)));
  });
  const port = await freePort();
  writeFileSync(join(home, '.deepbuild', 'config.json'), `${JSON.stringify(SURFACE.config(port, [SURFACE.allowedOrigin]))}\n`);
  writeFileSync(join(dir, 'confirm'), 'confirmed\n');
  const hub = await startHub({ home, ...(o.plant !== undefined && { plant: o.plant }), env: { DEEP_HUB_TEST_CONFIRM: join(dir, 'confirm') } }, 60_000);
  const deadline = Date.now() + 15_000;
  while (!(await accepts(port))) {
    if (Date.now() > deadline) throw Error(`BLOCKED: the hub serves no MCP gateway at mcp.gateway.listen 127.0.0.1:${port} (nothing accepts a connection there 15 s after its ready line)`);
    await sleep(200);
  }
  const base = `http://127.0.0.1:${port}`;
  return { hub, home, base, url: `${base}${SURFACE.path}`, ask, task: TASK };
}

async function ownerCall(g: Gateway, method: string, params: Line): Promise<Line> {
  const conn = await control(g.hub);
  try { return await conn.call(method, params, 30_000); } finally { conn.close(); }
}

export interface Token { token: string; tokenId: string; scope: Scope }
export async function pairToken(g: Gateway, scope: Scope): Promise<Token> {
  const reply = await ownerCall(g, SURFACE.pairMethod, SURFACE.pairParams(scope));
  if ('error' in reply) throw Error(`BLOCKED: the hub mints no pairing code (${SURFACE.pairMethod} {scope: ${scope}} on the owner's cli connection): ${JSON.stringify(reply.error)}`);
  const code = SURFACE.pairCode(reply.result as Line);
  if (typeof code !== 'string' || !code) throw Error(`BLOCKED: ${SURFACE.pairMethod} answered no pairing code: ${JSON.stringify(reply.result)}`);
  const res = await fetch(`${g.base}${SURFACE.exchangePath}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(SURFACE.exchangeBody(code)) });
  const text = await res.text();
  const body = jsonOrUndefined(text) ?? {};
  const token = SURFACE.token(body);
  const tokenId = SURFACE.tokenId(body);
  if (!res.ok || typeof token !== 'string' || typeof tokenId !== 'string') throw Error(`BLOCKED: POST ${SURFACE.exchangePath} {code} gave no {token, token_id}: HTTP ${res.status} ${text.slice(0, 800)}`);
  return { token, tokenId, scope };
}

export async function revokeToken(g: Gateway, tokenId: string): Promise<void> {
  const reply = await ownerCall(g, SURFACE.revokeMethod, SURFACE.revokeParams(tokenId));
  if ('error' in reply) throw Error(`BLOCKED: the hub revokes no gateway token (${SURFACE.revokeMethod} {token_id} on the owner's cli connection): ${JSON.stringify(reply.error)}`);
}

export interface Reply { status: number; text: string; json: Line | undefined }
function parseBody(text: string, id: number): Line | undefined {
  const lines = text.trim().startsWith('{') ? [text] : text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5));
  for (const l of lines) {
    const v = jsonOrUndefined(l);
    if (v && (v.id === id || lines.length === 1)) return v;
  }
  return undefined;
}
function jsonOrUndefined(text: string): Line | undefined {
  try { return JSON.parse(text) as Line; } catch { return undefined; }
}

export class Client {
  private session: string | undefined;
  private ids = 0;
  constructor(private readonly g: Gateway, private readonly headers: Record<string, string> = {}) {}
  static forToken(g: Gateway, t: Token, origin?: string): Client {
    return new Client(g, { authorization: `Bearer ${t.token}`, ...(origin !== undefined && { origin }) });
  }
  async post(method: string, params: Line | undefined, notification = false): Promise<Reply> {
    const id = ++this.ids;
    const message = notification ? { jsonrpc: '2.0', method, ...(params && { params }) } : { jsonrpc: '2.0', id, method, ...(params && { params }) };
    const res = await fetch(this.g.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': SURFACE.protocolVersion, ...(this.session && { 'mcp-session-id': this.session }), ...this.headers },
      body: JSON.stringify(message),
    });
    const sid = res.headers.get('mcp-session-id');
    if (sid) this.session = sid;
    const text = await res.text();
    return { status: res.status, text, json: parseBody(text, id) };
  }
  async initialize(): Promise<Reply> {
    const r = await this.post('initialize', { protocolVersion: SURFACE.protocolVersion, capabilities: {}, clientInfo: { name: 'acceptance-4027', version: '0' } });
    if (succeeded(r)) await this.post('notifications/initialized', undefined, true);
    return r;
  }
  call(tool: string, args: Line): Promise<Reply> {
    return this.post('tools/call', { name: tool, arguments: args });
  }
}

export function succeeded(r: Reply): boolean {
  return r.status >= 200 && r.status < 300 && r.json !== undefined && 'result' in r.json && r.json.result?.isError !== true;
}
export function refusedWith(r: Reply, code: string): boolean {
  return !succeeded(r) && r.text.includes(code);
}
export const shown = (r: Reply): string => `HTTP ${r.status}: ${r.text.slice(0, 1200)}`;

export const ARGS: Record<string, Line> = {
  deep_status: {},
  deep_search: { query: 'shop', file: null, cursor: null },
  deep_propose: { target: 'rule', change: 'Stop running the unit lane on every claim.', evidence: null },
  deep_claim: { task_ref: TASK, attempt: 1, commit: '4f6dec54f6dec54f6dec54f6dec54f6dec54f6de', scope: 'session', predictions: null },
  deep_run: { check: 'unit', claim: null },
};

export async function readOnlyHoldsItsScope(g: Gateway, t: Token): Promise<void> {
  const client = Client.forToken(g, t);
  const init = await client.initialize();
  if (!succeeded(init)) throw Error(`a read_only token must open an MCP session on the gateway: ${shown(init)}`);
  for (const tool of ['deep_status', 'deep_search']) {
    const r = await client.call(tool, ARGS[tool]!);
    if (!succeeded(r)) throw Error(`a read_only token must succeed on ${tool}: ${shown(r)}`);
  }
  for (const tool of ['deep_propose', 'deep_claim', 'deep_run']) {
    const r = await client.call(tool, ARGS[tool]!);
    if (!refusedWith(r, 'mcp.scope_denied')) throw Error(`a read_only token on ${tool} must be refused with mcp.scope_denied: ${shown(r)}`);
    if (!r.text.includes(tool) || !r.text.includes('read_only')) throw Error(`the mcp.scope_denied refusal must name the tool ${tool} and the scope read_only: ${shown(r)}`);
  }
}

export async function strangersAreRefused(g: Gateway, t: Token): Promise<void> {
  const bare = new Client(g);
  const init = await bare.initialize();
  if (!refusedWith(init, 'mcp.unauthorized')) throw Error(`an initialize with no credential must fail with mcp.unauthorized: ${shown(init)}`);
  const call = await bare.call('deep_status', {});
  if (!refusedWith(call, 'mcp.unauthorized')) throw Error(`a deep_status call with no credential must fail with mcp.unauthorized: ${shown(call)}`);
  const allowed = Client.forToken(g, t, SURFACE.allowedOrigin);
  const okInit = await allowed.initialize();
  const ok = await allowed.call('deep_status', {});
  if (!succeeded(okInit) || !succeeded(ok)) throw Error(`a read_only token from the allowlisted Origin ${SURFACE.allowedOrigin} must succeed on deep_status: ${shown(okInit)} / ${shown(ok)}`);
  const page = Client.forToken(g, t, SURFACE.refusedOrigin);
  const pInit = await page.initialize();
  const pCall = await page.call('deep_status', {});
  for (const r of [pInit, pCall]) if (!refusedWith(r, 'mcp.origin_refused')) throw Error(`a request carrying the Origin ${SURFACE.refusedOrigin}, not on the allowlist, must fail with mcp.origin_refused: ${shown(r)}`);
}

export async function record(g: Gateway): Promise<Ev[]> {
  const conn = await control(g.hub);
  try { return await allEvents(conn); } finally { conn.close(); }
}
export const lastPos = (events: Ev[]): number => events.reduce((m, e) => Math.max(m, e.log_pos), 0);
export async function eventsNaming(g: Gateway, after: number, needle: string, timeoutMs = 5000): Promise<Ev[]> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = (await record(g)).filter((e) => e.log_pos > after && JSON.stringify(e).includes(needle));
    if (found.length || Date.now() > deadline) return found;
    await sleep(200);
  }
}
