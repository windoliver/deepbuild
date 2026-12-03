import { createHmac } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import type { LookupFunction } from 'node:net';
import { join } from 'node:path';
import { scrubText } from '@deepbuild/evidence';
import { reachOf } from './gateway-targets.js';
import { ulid } from './wire.js';

type Obj = Record<string, unknown>;

const STREAM_KINDS: Readonly<Record<string, readonly string[]>> = {
  verdict: ['verdict.made'],
  'ask.opened': ['ask.created'],
  'session.state': ['session.state'],
  'work_run.milestone': ['work.run', 'work.state'],
};
const STREAM_OF: Record<string, string> = Object.fromEntries(Object.entries(STREAM_KINDS).flatMap(([name, kinds]) => kinds.map((k) => [k, name])));
const EVERY = Object.keys(STREAM_KINDS);
const LEASE_CAP_S = 3600;
const PER_TOKEN = 4;
const IDLE_MS = 250;
const RING = 100;
const RETRY_MS = [1000, 2000, 5000, 15_000, 30_000];
const DELIVERY_MS = 10_000;
const SECRET_MIN = 32;
const PING_MS = 15_000;
const BEHIND_MS = 30_000;

interface Milestone { seq: number; kind: string; json: string }
interface Webhook { sub_id: string; token_id: string; kinds: string[]; after_seq: number; target: string; lease_s: number; expires_at: number; secret: string }
interface StreamRefusal { code: 'webhook.ssrf_refused' | 'webhook.lease_over_cap' | 'webhook.bad_subscription' | 'stream.too_many'; why: string }
interface Vetted { href: string; address: string; family: number }

interface StreamOptions {
  dir: string;
  now: () => number;
  held: readonly string[];
  ring: boolean;
  allowsLoopback: boolean;
  allowlist: () => readonly string[];
  read(after: number, kinds: readonly string[]): Promise<{ events: Obj[]; log_pos: number }>;
  live(tokenId: string): boolean;
}

function scrubbed(value: unknown, held: string[]): unknown {
  if (typeof value === 'string') return scrubText(value, { held });
  if (Array.isArray(value)) return value.map((v) => scrubbed(v, held));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [scrubText(k, { held }), scrubbed(v, held)]));
  return value;
}

export function scrubbedEvent(e: Obj, held: string[]): unknown {
  const leaves = scrubbed(e, held);
  try { return JSON.parse(scrubText(JSON.stringify(leaves), { held })) as unknown; } catch { return leaves; }
}

export function kindsOf(given: unknown): string[] | string {
  if (given === undefined || given === null || given === '') return [...EVERY];
  const list = typeof given === 'string' ? given.split(',') : given;
  if (!Array.isArray(list) || !list.length || !list.every((k) => typeof k === 'string' && EVERY.includes(k))) return `Name kinds from ${EVERY.join(', ')}.`;
  return [...new Set(list as string[])];
}

export function seqOf(given: unknown): number | undefined {
  const n = typeof given === 'string' && /^\d{1,16}$/.test(given) ? Number(given) : given;
  return Number.isSafeInteger(n) && (n as number) >= 0 ? n as number : undefined;
}

const ledgerKinds = (kinds: readonly string[]): string[] => kinds.flatMap((k) => STREAM_KINDS[k] ?? []);
const allowed = (entry: string, url: URL): boolean => {
  try {
    const at = new URL(entry);
    const under = at.pathname.endsWith('/') ? at.pathname : `${at.pathname}/`;
    return at.origin === url.origin && (url.pathname === at.pathname || url.pathname.startsWith(under)) && !at.username && !at.password;
  } catch { return false; }
};
const idle = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms).unref());
const drained = (res: ServerResponse, ms: number): Promise<boolean> => new Promise((resolve) => {
  const done = (taken: boolean) => (): void => { clearTimeout(timer); res.off('drain', took); res.off('close', lost); resolve(taken); };
  const took = done(true);
  const lost = done(false);
  const timer = setTimeout(lost, ms);
  res.on('drain', took);
  res.on('close', lost);
});

export class GatewayStreams {
  private webhooks: Webhook[] = [];
  private readonly file: string;
  private readonly running = new Set<string>();
  private readonly open = new Map<string, number>();
  private ring: Milestone[] = [];
  private ringAt = 0;
  private closed = false;
  constructor(private readonly o: StreamOptions) {
    this.file = join(o.dir, 'gateway-webhooks.json');
    let read: { webhooks?: unknown } = {};
    try { read = JSON.parse(readFileSync(this.file, 'utf8')) as typeof read; } catch { read = {}; }
    this.webhooks = Array.isArray(read.webhooks) ? (read.webhooks as Webhook[]).filter((w) => typeof w?.sub_id === 'string' && typeof w.secret === 'string' && Array.isArray(w.kinds) && Number.isSafeInteger(w.after_seq) && Number.isSafeInteger(w.expires_at) && w.expires_at > o.now()) : [];
  }

  start(): void {
    if (this.o.ring) void this.fillRing();
    for (const w of this.webhooks) this.deliver(w);
  }

  close(): void { this.closed = true; }

  private async after(after: number, kinds: readonly string[]): Promise<{ milestones: Milestone[]; log_pos: number }> {
    if (this.o.ring) return { milestones: this.ring.filter((m) => m.seq > after && kinds.includes(m.kind)), log_pos: Math.max(after, this.ringAt) };
    const page = await this.o.read(after, ledgerKinds(kinds));
    return { milestones: page.events.map((e) => this.milestone(e)), log_pos: page.log_pos };
  }

  private milestone(e: Obj): Milestone {
    const seq = Number(e.log_pos);
    const kind = STREAM_OF[String(e.kind)] ?? String(e.kind);
    return { seq, kind, json: JSON.stringify({ seq, kind, event: scrubbedEvent(e, [...this.o.held]) }) };
  }

  private async fillRing(): Promise<void> {
    while (!this.closed) {
      const page = await this.o.read(this.ringAt, ledgerKinds(EVERY)).catch(() => undefined);
      if (page) {
        this.ring = [...this.ring, ...page.events.map((e) => this.milestone(e))].slice(-RING);
        this.ringAt = Math.max(this.ringAt, page.log_pos);
      }
      if (!page?.events.length) await idle(IDLE_MS);
    }
  }

  claim(tokenId: string, res: ServerResponse): StreamRefusal | undefined {
    const held = this.open.get(tokenId) ?? 0;
    if (held >= PER_TOKEN) return { code: 'stream.too_many', why: `A token holds at most ${PER_TOKEN} open streams; close one first.` };
    this.open.set(tokenId, held + 1);
    res.once('close', () => {
      const left = (this.open.get(tokenId) ?? 1) - 1;
      if (left) this.open.set(tokenId, left); else this.open.delete(tokenId);
    });
    return undefined;
  }

  async sse(res: ServerResponse, tokenId: string, after: number, kinds: readonly string[]): Promise<void> {
    try { await this.serve(res, tokenId, after, kinds); } catch { res.destroy(); }
  }

  private async serve(res: ServerResponse, tokenId: string, after: number, kinds: readonly string[]): Promise<void> {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
    res.write(': deep-gateway milestones\n\n');
    let gone = res.destroyed;
    res.on('close', () => { gone = true; });
    let at = after;
    let wrote = Date.now();
    while (!gone && !this.closed && this.o.live(tokenId)) {
      const { milestones, log_pos } = await this.after(at, kinds);
      for (const m of milestones) {
        if (gone) return;
        if (!res.write(`id: ${m.seq}\nevent: ${m.kind}\ndata: ${m.json}\n\n`) && !(await drained(res, BEHIND_MS))) { res.destroy(); return; }
        at = m.seq;
        wrote = Date.now();
      }
      if (milestones.length) continue;
      at = Math.max(at, log_pos);
      if (Date.now() - wrote >= PING_MS) { res.write(': ping\n\n'); wrote = Date.now(); }
      await idle(IDLE_MS);
    }
    res.end();
  }

  async subscribe(tokenId: string, params: Obj): Promise<Omit<Webhook, 'secret'> | StreamRefusal> {
    const lease = params.lease_s;
    if (typeof lease === 'number' && lease > LEASE_CAP_S) return { code: 'webhook.lease_over_cap', why: `A webhook's lease is at most ${LEASE_CAP_S} s; subscribe again before it lapses.` };
    if (typeof lease !== 'number' || !Number.isInteger(lease) || lease < 1) return { code: 'webhook.bad_subscription', why: `Give lease_s, whole seconds from 1 to ${LEASE_CAP_S}.` };
    const kinds = kindsOf(params.kinds);
    if (!Array.isArray(kinds)) return { code: 'webhook.bad_subscription', why: kinds };
    const after = params.after_seq === undefined ? 0 : seqOf(params.after_seq);
    if (after === undefined) return { code: 'webhook.bad_subscription', why: 'after_seq is a log position, a whole number from 0.' };
    if (this.webhooks.filter((w) => w.token_id === tokenId).length >= PER_TOKEN) return { code: 'stream.too_many', why: `A token holds at most ${PER_TOKEN} webhook subscriptions; let one lapse first.` };
    if (typeof params.secret !== 'string' || params.secret.length < SECRET_MIN) return { code: 'webhook.bad_subscription', why: `Give secret, the shared HMAC-SHA256 key, at least ${SECRET_MIN} characters.` };
    const target = await this.vetted(params.target);
    if ('code' in target) return target;
    if (this.webhooks.filter((w) => w.token_id === tokenId).length >= PER_TOKEN) return { code: 'stream.too_many', why: `A token holds at most ${PER_TOKEN} webhook subscriptions; let one lapse first.` };
    const w: Webhook = { sub_id: ulid(this.o.now()), token_id: tokenId, kinds, after_seq: after, target: target.href, lease_s: lease, expires_at: this.o.now() + lease * 1000, secret: params.secret };
    this.webhooks.push(w);
    this.save();
    this.deliver(w);
    const { secret: _, ...shown } = w;
    return shown;
  }

  private async vetted(given: unknown): Promise<Vetted | StreamRefusal> {
    let url: URL;
    try { url = new URL(String(given)); } catch { return { code: 'webhook.ssrf_refused', why: 'target must be an https URL.' }; }
    if (url.username || url.password) return { code: 'webhook.ssrf_refused', why: 'target carries no credentials.' };
    if (url.protocol !== 'https:' && !(this.o.allowsLoopback && url.protocol === 'http:')) return { code: 'webhook.ssrf_refused', why: 'target must be an https URL.' };
    if (!this.o.allowlist().some((entry) => allowed(entry, url))) return { code: 'webhook.ssrf_refused', why: `${url.origin}${url.pathname} is not on mcp.gateway.webhooks.allow, the hub's webhook allowlist.` };
    const addresses = await lookup(url.hostname.replace(/^\[|\]$/g, ''), { all: true, verbatim: true }).catch(() => []);
    const reaches = addresses.map((a) => reachOf(a.address));
    if (!addresses.length || reaches.includes('never')) return { code: 'webhook.ssrf_refused', why: `${url.hostname} is a link-local, cloud metadata or unresolvable address; a webhook never targets one.` };
    const loopback = reaches.every((r) => r === 'loopback');
    if (reaches.some((r) => r !== 'public') && !(loopback && this.o.allowsLoopback)) return { code: 'webhook.ssrf_refused', why: `${url.hostname} is a loopback or private address; a webhook targets a public one.` };
    if (url.protocol !== 'https:' && !loopback) return { code: 'webhook.ssrf_refused', why: 'target must be an https URL.' };
    return { href: url.href, address: addresses[0]!.address, family: addresses[0]!.family };
  }

  private save(): void {
    const tmp = `${this.file}.${process.pid}`;
    writeFileSync(tmp, `${JSON.stringify({ v: 1, webhooks: this.webhooks }, null, 2)}\n`, { mode: 0o600 });
    renameSync(tmp, this.file);
  }

  private lapsed(w: Webhook): boolean {
    return this.closed || !this.webhooks.includes(w) || w.expires_at <= this.o.now() || !this.o.live(w.token_id);
  }

  private deliver(w: Webhook): void {
    if (this.running.has(w.sub_id)) return;
    this.running.add(w.sub_id);
    void (async () => {
      let tries = 0;
      while (!this.lapsed(w)) {
        const { milestones } = await this.after(w.after_seq, w.kinds).catch(() => ({ milestones: [] as Milestone[] }));
        if (!milestones.length) { await idle(Math.min(IDLE_MS, Math.max(0, w.expires_at - this.o.now()))); continue; }
        for (const m of milestones) {
          if (this.lapsed(w)) break;
          if (!(await this.post(w, m))) { await idle(RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)]!); break; }
          tries = 0;
          w.after_seq = m.seq;
          this.save();
        }
      }
      this.running.delete(w.sub_id);
      if (!this.closed && this.webhooks.includes(w)) {
        this.webhooks = this.webhooks.filter((x) => x !== w);
        this.save();
      }
    })();
  }

  private async post(w: Webhook, m: Milestone): Promise<boolean> {
    const target = await this.vetted(w.target);
    if ('code' in target || this.lapsed(w)) return false;
    const url = new URL(target.href);
    const body = `{"sub_id":${JSON.stringify(w.sub_id)},${m.json.slice(1)}`;
    const signature = `sha256=${createHmac('sha256', w.secret).update(body).digest('hex')}`;
    const pinned = ((_host: string, options: { all?: boolean }, done: (...args: unknown[]) => void) => options.all ? done(null, [{ address: target.address, family: target.family }]) : done(null, target.address, target.family)) as unknown as LookupFunction;
    const mod = process.getBuiltinModule(url.protocol === 'https:' ? 'node:https' : 'node:http') as typeof import('node:https');
    return new Promise<boolean>((resolve) => {
      const req = mod.request(url, {
        method: 'POST', timeout: DELIVERY_MS, lookup: pinned,
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'x-deep-signature': signature, 'x-deep-sub': w.sub_id, 'x-deep-seq': String(m.seq), 'x-deep-kind': m.kind },
      }, (res) => { res.resume(); res.on('end', () => resolve((res.statusCode ?? 500) < 300)); res.on('error', () => resolve(false)); res.on('close', () => resolve(false)); });
      const deadline = setTimeout(() => req.destroy(), DELIVERY_MS);
      req.on('timeout', () => req.destroy());
      req.on('error', () => resolve(false));
      req.on('close', () => clearTimeout(deadline));
      req.end(body);
    });
  }
}
