import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { getSchema } from '@deepbuild/contracts/runtime';
import { gatewayIn } from './root-config.js';
import { GatewayStreams, kindsOf, seqOf } from './gateway-streams.js';
import { GatewayTokens, SCOPE_TOOLS, type GatewayScope, type GatewayToken } from './gateway-tokens.js';
import { toolList } from './tools.js';
import { nextBlock, refusal, type Refusal } from './wire.js';

type Obj = Record<string, unknown>;
type Code = 'mcp.unauthorized' | 'mcp.scope_denied' | 'mcp.origin_refused' | 'mcp.token_revoked';
interface GatewayAudit { token_id: string; scope: GatewayScope; method: string; tool: string | null; outcome: 'accepted' | 'refused'; code: string | null }
interface GatewayOptions {
  dir: string;
  now: () => number;
  skipsScope: boolean;
  held: readonly string[];
  memoryBuffer: boolean;
  allowsLoopback: boolean;
  read(after: number, kinds: readonly string[]): Promise<{ events: Obj[]; log_pos: number }>;
  forward(method: string, params: Obj): Promise<{ ok: true; value: unknown } | { ok: false; value: Refusal }>;
  audit(entry: GatewayAudit): Promise<void>;
}

const text = (description: string, pattern?: string): Obj => ({ type: 'string', description, ...(pattern ? { pattern } : {}) });
const read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const OWN: Record<string, { method: string; description: string; properties: Record<string, Obj>; annotations: Obj }> = {
  deep_evidence: {
    method: 'evidence.read', annotations: { title: 'Read what the record holds of one evidence file', ...read },
    description: 'Read what the record holds of one evidence file by its SHA-256: its kind, origin, source and labels, never its bytes. Attaching a file is not served here.',
    properties: { sha: text('The evidence file\'s SHA-256, in lower-case hex.', '^[0-9a-f]{64}$') },
  },
  deep_propose: {
    method: 'gateway.propose', annotations: { title: 'Propose a change to the owner', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description: 'Propose a change you may not make yourself, such as to a wiki page, a rule, a check or a spec. It waits in the owner\'s inbox as one ask, for them to make, so go on with the rest meanwhile. A proposal is never applied by you or any agent, and never answers another ask or changes a locked definition of done.',
    properties: {
      repo: { type: ['string', 'null'], description: 'The repo checkout it is about, as an absolute path; null for every repo.' },
      target: text('What the change is to, such as wiki:<page>#<claim>, a rule, a check or a spec.'),
      change: text('The change, in your own words.'),
      evidence: { type: ['array', 'null'], items: { type: 'object', properties: { at: text('A record handle.'), quote: text('The exact words there.') }, required: ['at', 'quote'], additionalProperties: false }, description: 'What the change rests on; null for none.' },
    },
  },
  deep_open_item: {
    method: 'gateway.open_item', annotations: { title: 'Record what is still open on a task', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description: 'Record what is still open on a task the record holds, such as a kind or a field a piece needs that does not exist. Only evidence closes it, never you.',
    properties: { task: text('The task, as task:<id>.', '^task:[0-9A-Za-z]+$'), text: text('What is still open, in a sentence.') },
  },
  deep_work_show: {
    method: 'work.show', annotations: { title: 'Read the work runs', ...read },
    description: 'Each work run the owner approved or was asked to approve: its issues, the state word of each and what it waits for, and whether it is paused.',
    properties: { repo: { type: ['string', 'null'], description: 'Only the runs on this checkout, by absolute path; null for every run.' } },
  },
  deep_work_start: {
    method: 'work.approve', annotations: { title: 'Ask the owner to approve a work run', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description: 'Ask the owner for a work run: its scope words become the run\'s bounds and one authority ask in the owner\'s inbox. Nothing starts until the owner answers it yes from their own terminal.',
    properties: { repo: text('The repo\'s checkout, as an absolute path.'), scope: text('The run in words, such as "work through #12 and #14 with Claude Code, one at a time".') },
  },
};
const ownList = (scope: ReadonlySet<string>): Obj[] => Object.entries(OWN).filter(([name]) => scope.has(name))
  .map(([name, t]) => ({ name, description: t.description, inputSchema: { type: 'object', properties: t.properties, required: Object.keys(t.properties), additionalProperties: false }, annotations: t.annotations }));

const BODY_CAP = 1024 * 1024;
const STATUS: Record<Code, number> = { 'mcp.unauthorized': 401, 'mcp.token_revoked': 401, 'mcp.origin_refused': 403, 'mcp.scope_denied': 200 };
const versions = (): string[] => (getSchema('mcp.handshake@1') as { properties: { protocolVersion: { enum: string[] } } }).properties.protocolVersion.enum;

function body(req: IncomingMessage): Promise<string | undefined> {
  return new Promise((resolve) => {
    const parts: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > BODY_CAP) { resolve(undefined); req.destroy(); return; }
      parts.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', () => resolve(undefined));
  });
}
function send(res: ServerResponse, status: number, value: unknown, headers: Obj = {}): void {
  if (res.headersSent) return;
  res.writeHead(status, { 'content-type': 'application/json', ...headers } as Record<string, string>);
  res.end(value === undefined ? '' : JSON.stringify(value));
}
const parsed = (text: string): Obj | undefined => {
  try { const v = JSON.parse(text) as unknown; return v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : undefined; } catch { return undefined; }
};

export class McpGateway {
  readonly tokens: GatewayTokens;
  private readonly streams: GatewayStreams;
  private server: Server | undefined;
  private readonly at: ReturnType<typeof gatewayIn>;
  constructor(private readonly o: GatewayOptions) {
    this.tokens = new GatewayTokens(o.dir, o.now);
    this.at = gatewayIn(o.dir);
    this.streams = new GatewayStreams({
      dir: o.dir, now: o.now, held: o.held, ring: o.memoryBuffer, allowsLoopback: o.allowsLoopback, read: o.read,
      allowlist: () => this.at?.webhooks ?? [],
      live: (tokenId) => { const t = this.tokens.holderOf(tokenId); return t !== undefined && t.revoked_at === undefined && t.expires_at > o.now(); },
    });
  }

  get on(): boolean { return this.at !== undefined; }

  async open(): Promise<void> {
    const at = this.at;
    if (!at) return;
    if (!meshOnly(at.host)) {
      process.stderr.write(`deep hub: the MCP gateway stays off: mcp.gateway.listen ${at.host} is not loopback (127.0.0.0/8, ::1) or a private mesh address (100.64.0.0/10, fd00::/8); put a TLS proxy such as tailscale serve in front of a loopback listen.\n`);
      return;
    }
    const server = process.getBuiltinModule('node:http').createServer((req, res) => void this.serve(req, res).catch(() => send(res, 500, { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'The gateway failed on this request; nothing was recorded.' } })));
    server.on('error', (error) => process.stderr.write(`deep hub: the MCP gateway: ${error.message}\n`));
    this.server = server;
    const listening = await new Promise<boolean>((resolve) => server.listen(at.port, at.host, () => resolve(true)).once('error', () => resolve(false)));
    if (listening) this.streams.start();
  }

  close(): void { this.streams.close(); this.server?.close(); this.server?.closeAllConnections(); }

  private async serve(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const path = (req.url ?? '').split('?')[0];
    if (path === '/events' || path === '/subscriptions') return this.streamed(req, res, path);
    if (path !== '/mcp' && path !== '/pair') return send(res, 404, { error: 'not found' });
    if (req.method !== 'POST') return send(res, 405, { error: 'POST only' }, { allow: 'POST' });
    const origin = req.headers.origin;
    const originRefused = origin !== undefined && !this.at!.origins.includes(origin);
    const text = await body(req);
    const message = text === undefined ? undefined : parsed(text);
    if (path === '/pair') {
      if (originRefused) return this.refuse(res, null, 'mcp.origin_refused', `The Origin ${origin} is not on mcp.gateway.origins.`);
      const redeemed = this.tokens.redeem(message?.code);
      if (!redeemed) return this.refuse(res, null, 'mcp.unauthorized', 'This pairing code is spent, lapsed or not one this hub issued.');
      return send(res, 200, redeemed);
    }
    const id = message?.id ?? null;
    const method = typeof message?.method === 'string' ? message.method : '';
    const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    const token = this.tokens.holder(bearer);
    const tool = method === 'tools/call' && message?.params && typeof (message.params as Obj).name === 'string' ? String((message.params as Obj).name) : null;
    const audit = (outcome: GatewayAudit['outcome'], code: string | null) => token ? this.o.audit({ token_id: token.token_id, scope: token.scope, method: method.slice(0, 200) || '(none)', tool: tool?.slice(0, 200) ?? null, outcome, code }).catch(() => undefined) : Promise.resolve();
    const refused = async (code: Code, why: string, data: Obj = {}) => { await audit('refused', code); this.refuse(res, id, code, why, data); };
    if (originRefused) return refused('mcp.origin_refused', `The Origin ${origin} is not on mcp.gateway.origins.`);
    if (!token) return refused('mcp.unauthorized', bearer ? 'This bearer token is not one this hub issued.' : 'Send a bearer token the hub\'s owner paired: Authorization: Bearer <token>.');
    if (token.revoked_at !== undefined) return refused('mcp.token_revoked', `Token ${token.token_id} was revoked; pair a new one.`, { token_id: token.token_id });
    if (token.expires_at <= this.o.now()) return refused('mcp.unauthorized', `Token ${token.token_id} expired; pair a new one.`, { token_id: token.token_id });
    if (!message) return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Send one JSON-RPC message as the body, at most 1 MiB.' } });
    if (message.id === undefined) return send(res, 202, undefined);
    const reply = await this.answer(token, method, tool, isObj(message.params) ? message.params : {});
    if ('denied' in reply) return refused('mcp.scope_denied', `A ${token.scope} token can't call ${tool}.`, { tool, scope: token.scope });
    await audit(reply.outcome, reply.code);
    send(res, 200, { jsonrpc: '2.0', id, ...reply.message });
  }

  private async answer(token: GatewayToken, method: string, tool: string | null, params: Obj): Promise<{ denied: true } | { outcome: GatewayAudit['outcome']; code: string | null; message: Obj }> {
    const scope = SCOPE_TOOLS[token.scope];
    switch (method) {
      case 'initialize': {
        const held = versions();
        const asked = params.protocolVersion;
        return { outcome: 'accepted', code: null, message: { result: { protocolVersion: typeof asked === 'string' && held.includes(asked) ? asked : held.at(-1), capabilities: { tools: {} }, serverInfo: { name: 'deep-gateway', version: '0.0.0' } } } };
      }
      case 'ping': return { outcome: 'accepted', code: null, message: { result: {} } };
      case 'tools/list': return { outcome: 'accepted', code: null, message: { result: { tools: [...toolList().filter((t) => scope.has(t.name) && !OWN[t.name]), ...ownList(scope)] } } };
      case 'tools/call': {
        if (!tool || (!scope.has(tool) && !(this.o.skipsScope && (OWN[tool] || toolList().some((t) => t.name === tool))))) return { denied: true };
        const call = called(tool, params.arguments ?? {});
        const done = 'stray' in call ? { ok: false as const, value: refusal('unlisted_field', `/params/arguments/${call.stray}`, `Leave out ${call.stray}: ${tool} takes ${Object.keys(OWN[tool]!.properties).join(', ')}.`, call.stray, false, { code_page: 'deep://codes/unlisted_field' }) } : await this.o.forward(call.method, call.params);
        if (done.ok) return { outcome: 'accepted', code: null, message: { result: { content: [{ type: 'text', text: JSON.stringify(done.value) }], isError: false, structuredContent: done.value } } };
        const { next, ...error } = done.value;
        return { outcome: 'refused', code: error.code, message: { result: { content: [{ type: 'text', text: JSON.stringify(error) }, ...(next ? [nextBlock(next)] : [])], isError: true } } };
      }
      default: return { outcome: 'refused', code: 'unknown_method', message: { error: { code: -32601, message: `Method ${method} not found: the gateway serves initialize, ping, tools/list and tools/call.` } } };
    }
  }

  private async streamed(req: IncomingMessage, res: ServerResponse, path: '/events' | '/subscriptions'): Promise<void> {
    const wants = path === '/events' ? 'GET' : 'POST';
    if (req.method !== wants) return send(res, 405, { error: `${wants} only` }, { allow: wants });
    const method = path === '/events' ? 'events/stream' : 'events/subscribe';
    const origin = req.headers.origin;
    const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    const token = this.tokens.holder(bearer);
    const deny = async (status: number, code: string, why: string): Promise<void> => {
      if (token) await this.o.audit({ token_id: token.token_id, scope: token.scope, method, tool: null, outcome: 'refused', code }).catch(() => undefined);
      send(res, status, { error: { code, message: `${code}: ${why}` } }, status === 401 ? { 'www-authenticate': 'Bearer' } : {});
    };
    if (origin !== undefined && !this.at!.origins.includes(origin)) return deny(403, 'mcp.origin_refused', `The Origin ${origin} is not on mcp.gateway.origins.`);
    if (!token) return deny(401, 'mcp.unauthorized', 'Send a bearer token the hub\'s owner paired: Authorization: Bearer <token>.');
    if (token.revoked_at !== undefined) return deny(401, 'mcp.token_revoked', `Token ${token.token_id} was revoked; pair a new one.`);
    if (token.expires_at <= this.o.now()) return deny(401, 'mcp.unauthorized', `Token ${token.token_id} expired; pair a new one.`);
    const accepted = () => this.o.audit({ token_id: token.token_id, scope: token.scope, method, tool: null, outcome: 'accepted', code: null }).catch(() => undefined);
    if (path === '/events') {
      const query = new URL(req.url ?? '', 'http://gateway').searchParams;
      const kinds = kindsOf(query.get('kinds') ?? undefined);
      if (!Array.isArray(kinds)) return deny(400, 'stream.bad_request', kinds);
      const given = seqOf(query.get('after_seq') ?? '0');
      const resumed = req.headers['last-event-id'] === undefined ? 0 : seqOf(req.headers['last-event-id']);
      if (given === undefined || resumed === undefined) return deny(400, 'stream.bad_request', 'after_seq and Last-Event-ID are log positions, whole numbers from 0.');
      const after = Math.max(given, resumed);
      const crowded = this.streams.claim(token.token_id, res);
      if (crowded) return deny(429, crowded.code, crowded.why);
      await accepted();
      return this.streams.sse(res, token.token_id, after, kinds);
    }
    const text = await body(req);
    const got = await this.streams.subscribe(token.token_id, (text === undefined ? undefined : parsed(text)) ?? {});
    if ('code' in got) return deny(got.code === 'stream.too_many' ? 429 : 400, got.code, got.why);
    await accepted();
    send(res, 201, got);
  }

  private refuse(res: ServerResponse, id: unknown, code: Code, why: string, data: Obj = {}): void {
    send(res, STATUS[code], { jsonrpc: '2.0', id, error: { code: code === 'mcp.scope_denied' ? -32003 : -32001, message: `${code}: ${why}`, data: { code, ...data } } }, code === 'mcp.unauthorized' || code === 'mcp.token_revoked' ? { 'www-authenticate': 'Bearer' } : {});
  }
}

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
function meshOnly(host: string): boolean {
  const net = process.getBuiltinModule('node:net');
  if (net.isIPv4(host)) {
    const [a, b] = host.split('.').map(Number) as [number, number];
    return a === 127 || (a === 100 && b >= 64 && b <= 127);
  }
  return net.isIPv6(host) && (host === '::1' || /^fd[0-9a-f]{2}:/i.test(host));
}
function called(tool: string, args: unknown): { method: string; params: Obj } | { stray: string } {
  const own = OWN[tool];
  if (!own) return { method: 'mcp.call', params: { tool, arguments: args } };
  const given = isObj(args) ? args : {};
  const stray = Object.keys(given).find((k) => !(k in own.properties));
  return stray ? { stray } : { method: own.method, params: Object.fromEntries(Object.keys(own.properties).filter((k) => given[k] !== null && given[k] !== undefined).map((k) => [k, given[k]])) };
}
