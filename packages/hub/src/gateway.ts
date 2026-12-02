import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { getSchema } from '@deepbuild/contracts/runtime';
import { gatewayIn } from './root-config.js';
import { GatewayTokens, SCOPE_TOOLS, type GatewayScope, type GatewayToken } from './gateway-tokens.js';
import { toolList } from './tools.js';
import type { Refusal } from './wire.js';

type Obj = Record<string, unknown>;
type Code = 'mcp.unauthorized' | 'mcp.scope_denied' | 'mcp.origin_refused' | 'mcp.token_revoked';
export interface GatewayAudit { token_id: string; scope: GatewayScope; method: string; tool: string | null; outcome: 'accepted' | 'refused'; code: string | null }
interface GatewayOptions {
  dir: string;
  now: () => number;
  skipsScope: boolean;
  forward(tool: string, args: unknown, tokenId: string): Promise<{ ok: true; value: unknown } | { ok: false; value: Refusal }>;
  audit(entry: GatewayAudit): Promise<void>;
}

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
  private server: Server | undefined;
  private readonly at: ReturnType<typeof gatewayIn>;
  constructor(private readonly o: GatewayOptions) {
    this.tokens = new GatewayTokens(o.dir, o.now);
    this.at = gatewayIn(o.dir);
  }

  get on(): boolean { return this.at !== undefined; }

  async open(): Promise<void> {
    const at = this.at;
    if (!at) return;
    const server = process.getBuiltinModule('node:http').createServer((req, res) => void this.serve(req, res).catch(() => send(res, 500, { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'The gateway failed on this request; nothing was recorded.' } })));
    server.on('error', (error) => process.stderr.write(`deep hub: the MCP gateway: ${error.message}\n`));
    this.server = server;
    await new Promise<void>((resolve) => server.listen(at.port, at.host, () => resolve()).once('error', () => resolve()));
  }

  close(): void { this.server?.close(); this.server?.closeAllConnections(); }

  private async serve(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const path = (req.url ?? '').split('?')[0];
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
      case 'tools/list': return { outcome: 'accepted', code: null, message: { result: { tools: toolList().filter((t) => scope.has(t.name)) } } };
      case 'tools/call': {
        if (!tool || (!scope.has(tool) && !(this.o.skipsScope && toolList().some((t) => t.name === tool)))) return { denied: true };
        const done = await this.o.forward(tool, params.arguments ?? {}, token.token_id);
        return { outcome: done.ok ? 'accepted' : 'refused', code: done.ok ? null : done.value.code, message: { result: { content: [{ type: 'text', text: JSON.stringify(done.value) }], isError: !done.ok, ...(done.ok ? { structuredContent: done.value } : {}) } } };
      }
      default: return { outcome: 'refused', code: 'unknown_method', message: { error: { code: -32601, message: `Method ${method} not found: the gateway serves initialize, ping, tools/list and tools/call.` } } };
    }
  }

  private refuse(res: ServerResponse, id: unknown, code: Code, why: string, data: Obj = {}): void {
    send(res, STATUS[code], { jsonrpc: '2.0', id, error: { code: code === 'mcp.scope_denied' ? -32003 : -32001, message: `${code}: ${why}`, data: { code, ...data } } }, code === 'mcp.unauthorized' || code === 'mcp.token_revoked' ? { 'www-authenticate': 'Bearer' } : {});
  }
}

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
