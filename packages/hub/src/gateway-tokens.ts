import { createHash, createPrivateKey, randomBytes, sign, timingSafeEqual, verify, X509Certificate } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { identityAt } from './identity.js';
import { ulid } from './wire.js';

export type GatewayScope = 'read_only' | 'propose' | 'work_run';
const GATEWAY_SCOPES: readonly string[] = ['read_only', 'propose', 'work_run'];
export const isGatewayScope = (v: unknown): v is GatewayScope => typeof v === 'string' && GATEWAY_SCOPES.includes(v);

const READ_ONLY = ['deep_status', 'deep_search', 'deep_kinds', 'deep_evidence'];
const PROPOSE = [...READ_ONLY, 'deep_propose', 'deep_open_item'];
export const SCOPE_TOOLS: Record<GatewayScope, ReadonlySet<string>> = {
  read_only: new Set(READ_ONLY),
  propose: new Set(PROPOSE),
  work_run: new Set([...PROPOSE, 'deep_work_show', 'deep_work_start']),
};

export interface GatewayToken { token_id: string; scope: GatewayScope; issuer_sig: string; expires_at: number; revoked_at?: number; token_sha256: string }
interface PairingCode { code_sha256: string; scope: GatewayScope; expires_at: number }

const TOKEN_MS = 7 * 86_400_000;
const CODE_MS = 10 * 60_000;
const digest = (secret: string): string => createHash('sha256').update(secret).digest('hex');
const signed = (t: Pick<GatewayToken, 'token_id' | 'scope' | 'expires_at' | 'token_sha256'>): Buffer => Buffer.from(JSON.stringify([t.token_id, t.scope, t.expires_at, t.token_sha256]));
const same = (hex: string, given: string): boolean => hex.length === given.length && timingSafeEqual(Buffer.from(hex, 'hex'), Buffer.from(given, 'hex'));

export class GatewayTokens {
  private tokens: GatewayToken[] = [];
  private codes: PairingCode[] = [];
  private readonly file: string;
  private readonly key: { key: string; cert: string };
  constructor(dir: string, private readonly now: () => number) {
    this.file = join(dir, 'gateway-tokens.json');
    this.key = identityAt(join(dir, 'hub.key'), 'deep-hub');
    let read: { tokens?: unknown; codes?: unknown } = {};
    try { read = JSON.parse(readFileSync(this.file, 'utf8')) as typeof read; } catch { read = {}; }
    const pub = new X509Certificate(this.key.cert).publicKey;
    const kept = now() - TOKEN_MS;
    this.tokens = Array.isArray(read.tokens) ? (read.tokens as GatewayToken[]).filter((t) => typeof t?.token_id === 'string' && GATEWAY_SCOPES.includes(t.scope) && typeof t.token_sha256 === 'string' && /^[0-9a-f]{64}$/.test(t.token_sha256) && Number.isSafeInteger(t.expires_at) && t.expires_at > kept && typeof t.issuer_sig === 'string' && verify(null, signed(t), pub, Buffer.from(t.issuer_sig, 'base64'))) : [];
    this.codes = Array.isArray(read.codes) ? (read.codes as PairingCode[]).filter((c) => typeof c?.code_sha256 === 'string' && GATEWAY_SCOPES.includes(c.scope) && c.expires_at > now()) : [];
  }

  private save(): void {
    const tmp = `${this.file}.${process.pid}`;
    writeFileSync(tmp, `${JSON.stringify({ v: 1, tokens: this.tokens, codes: this.codes }, null, 2)}\n`, { mode: 0o600 });
    renameSync(tmp, this.file);
  }

  pair(scope: GatewayScope): { code: string; scope: GatewayScope; expires_at: number } {
    const code = randomBytes(24).toString('base64url');
    const expires_at = this.now() + CODE_MS;
    this.codes = [...this.codes.filter((c) => c.expires_at > this.now()), { code_sha256: digest(code), scope, expires_at }];
    this.save();
    return { code, scope, expires_at };
  }

  redeem(code: unknown): { token: string; token_id: string; scope: GatewayScope; expires_at: number } | undefined {
    if (typeof code !== 'string' || !code) return undefined;
    const given = digest(code);
    const found = this.codes.find((c) => c.expires_at > this.now() && same(c.code_sha256, given));
    if (!found) return undefined;
    this.codes = this.codes.filter((c) => c !== found);
    const token = `deepmcp_${randomBytes(32).toString('base64url')}`;
    const entry = { token_id: ulid(this.now()), scope: found.scope, expires_at: this.now() + TOKEN_MS, token_sha256: digest(token) };
    this.tokens.push({ ...entry, issuer_sig: sign(null, signed(entry), createPrivateKey(this.key.key)).toString('base64') });
    this.save();
    return { token, token_id: entry.token_id, scope: entry.scope, expires_at: entry.expires_at };
  }

  live(): { token_id: string; scope: GatewayScope; expires_at: number }[] {
    return this.tokens.filter((t) => t.revoked_at === undefined && t.expires_at > this.now()).map(({ token_id, scope, expires_at }) => ({ token_id, scope, expires_at }));
  }

  holderOf(tokenId: unknown): GatewayToken | undefined {
    return this.tokens.find((t) => t.token_id === tokenId);
  }

  revoke(tokenId: unknown): GatewayToken | undefined {
    const found = this.tokens.find((t) => t.token_id === tokenId);
    if (!found) return undefined;
    found.revoked_at ??= this.now();
    this.save();
    return found;
  }

  holder(token: unknown): GatewayToken | undefined {
    if (typeof token !== 'string' || !token) return undefined;
    const given = digest(token);
    return this.tokens.find((t) => same(t.token_sha256, given));
  }
}
