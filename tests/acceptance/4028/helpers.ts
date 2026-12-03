import { createHmac, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { join } from 'node:path';
import { cleanup as cleanup16, mulberry32, startHub, stopHub, tempDir, word, type Hub, type Line } from '../16/helpers.ts';
import { seed, type Seeding } from '../26/helpers.ts';
import { Client, pairToken, shown, succeeded, type Gateway, type Reply, type Token } from '../4027/helpers.ts';

export { pairToken, shown, type Line, type Token };

export const SURFACE = {
  config: (port: number, webhookTargets: readonly string[]): Line => ({ mcp: { gateway: { listen: `127.0.0.1:${port}`, origins: ['https://allowed.example'], webhooks: { allow: webhookTargets } } } }),
  localTargetsEnv: { DEEP_HUB_TEST_WEBHOOK_LOOPBACK: '1' },
  streamPath: '/events',
  streamQuery: (afterSeq: number, kinds: readonly string[]): string => `after_seq=${afterSeq}&kinds=${kinds.map(encodeURIComponent).join(',')}`,
  seqOf: (event: Line): unknown => event.seq,
  subscribePath: '/subscriptions',
  subscribeBody: (s: Subscription): Line => ({ kinds: s.kinds, after_seq: s.afterSeq, target: s.target, lease_s: s.leaseS, secret: s.secret }),
  subId: (body: Line): unknown => body.sub_id,
  signatureHeader: 'x-deep-signature',
  signature: (secret: string, body: string): string => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`,
  kinds: { verdict: 'verdict', askOpened: 'ask.opened', sessionState: 'session.state', workRun: 'work_run.milestone' },
  metadataTarget: 'http://169.254.169.254/latest/meta-data/',
  metadataAllowEntry: 'http://169.254.169.254',
  plantMemoryBuffer: 'stream-memory-buffer',
} as const;

export interface Subscription { kinds: readonly string[]; afterSeq: number; target: string; leaseS: number; secret: string }

export const SESSION = 'S4028A';
export const mark = (n: number): string => `[m4028:${n}]`;
export const markersIn = (text: string): number[] => [...text.matchAll(/\[m4028:(\d+)\]/g)].map((m) => Number(m[1]));
export const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);
export const plantedKey = (): string => `ghp_${word(mulberry32(randomBytes(4).readUInt32LE(0)), 36)}`;
export const sharedSecret = (): string => randomBytes(24).toString('hex');

export function asksMarked(from: number, to: number, o: { start?: boolean; text?: (n: number) => string } = {}): (s: Seeding) => Promise<void> {
  return async (s) => {
    if (o.start) await s.start(SESSION);
    for (const n of range(from, to)) await s.raise(SESSION, 'choice', o.text ? o.text(n) : `Keep the cart store ${mark(n)} on SQLite or plain files?`);
  };
}

const receivers: http.Server[] = [];
export async function cleanup(): Promise<void> {
  for (const server of receivers.splice(0)) { server.closeAllConnections(); server.close(); }
  await cleanup16();
}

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
    // deadline: a connect that neither succeeds nor fails in 500 ms reads as no gateway; the connect or its error ends the wait first
    const timer = setTimeout(() => { sock.destroy(); resolve(false); }, 500);
    sock.once('connect', () => { clearTimeout(timer); sock.destroy(); resolve(true); });
    sock.once('error', () => { clearTimeout(timer); resolve(false); });
  });
}

export interface Streams { gw: Gateway; dir: string; port: number; plant: string | undefined }

async function launch(st: { dir: string; home: string; port: number; plant: string | undefined }): Promise<Hub> {
  const hub = await startHub({ home: st.home, ...(st.plant !== undefined && { plant: st.plant }), env: { DEEP_HUB_TEST_CONFIRM: join(st.dir, 'confirm'), ...SURFACE.localTargetsEnv } }, 60_000);
  if (!(await accepts(st.port))) throw Error(`BLOCKED: the hub serves no MCP gateway at mcp.gateway.listen 127.0.0.1:${st.port} (nothing accepts a connection there after its ready line)`);
  return hub;
}

export async function hubWith(fill: (s: Seeding) => Promise<void>, o: { plant?: string; targets?: readonly string[] } = {}): Promise<Streams> {
  const dir = tempDir();
  const home = join(dir, 'h');
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  await seed(home, fill);
  const port = await freePort();
  writeFileSync(join(home, '.deepbuild', 'config.json'), `${JSON.stringify(SURFACE.config(port, o.targets ?? []))}\n`);
  writeFileSync(join(dir, 'confirm'), 'confirmed\n');
  const hub = await launch({ dir, home, port, plant: o.plant });
  const base = `http://127.0.0.1:${port}`;
  return { gw: { hub, home, base, url: `${base}/mcp`, ask: '', task: '' }, dir, port, plant: o.plant };
}

export async function restartWith(st: Streams, fill: (s: Seeding) => Promise<void>): Promise<void> {
  await stopHub(st.gw.hub);
  await seed(st.gw.home, fill);
  st.gw.hub = await launch({ dir: st.dir, home: st.gw.home, port: st.port, plant: st.plant });
}

export interface Frame { id: string | undefined; data: string; json: Line | undefined }
export class Stream {
  frames: Frame[] = [];
  raw = '';
  status = 0;
  contentType = '';
  private ended = false;
  private woken: (() => void) | undefined;
  private readonly abort = new AbortController();
  get ok(): boolean { return this.status >= 200 && this.status < 300 && this.contentType.includes('text/event-stream'); }
  shown(): string { return `HTTP ${this.status} ${this.contentType}: ${this.raw.slice(0, 1200)}`; }
  static async open(st: Streams, t: Token, afterSeq: number, kinds: readonly string[]): Promise<Stream> {
    const s = new Stream();
    const res = await fetch(`${st.gw.base}${SURFACE.streamPath}?${SURFACE.streamQuery(afterSeq, kinds)}`, { headers: { authorization: `Bearer ${t.token}`, accept: 'text/event-stream' }, signal: s.abort.signal });
    s.status = res.status;
    s.contentType = res.headers.get('content-type') ?? '';
    if (!s.ok || !res.body) { s.raw = await res.text(); return s; }
    void s.pump(res.body).catch(() => undefined);
    return s;
  }
  private async pump(body: ReadableStream<Uint8Array>): Promise<void> {
    const decoder = new TextDecoder();
    let pending = '';
    const reader = body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        this.raw += text;
        pending += text;
        const blocks = pending.split(/\r?\n\r?\n/);
        pending = blocks.pop() ?? '';
        for (const block of blocks) this.take(block);
      }
    } finally {
      this.ended = true;
      this.wake();
    }
  }
  private wake(): void {
    const woken = this.woken;
    this.woken = undefined;
    woken?.();
  }
  private take(block: string): void {
    const lines = block.split(/\r?\n/);
    const data = lines.filter((l) => l.startsWith('data:')).map((l) => l.slice(5).replace(/^ /, '')).join('\n');
    if (!data) return;
    const id = lines.find((l) => l.startsWith('id:'))?.slice(3).trim();
    let json: Line | undefined;
    try { json = JSON.parse(data) as Line; } catch { json = undefined; }
    this.frames.push({ id, data, json });
    this.wake();
  }
  async until(done: (frames: Frame[]) => boolean, idleMs: number, maxMs: number): Promise<void> {
    let over = false;
    // deadline: a stream that never delivers what it must is judged on its frames after maxMs instead of hanging; each frame or the stream's end ends the wait first
    const whole = setTimeout(() => { over = true; this.wake(); }, maxMs);
    try {
      while (!done(this.frames) && !this.ended && !over) {
        const idle = await new Promise<boolean>((resolve) => {
          // deadline: a stream silent for idleMs has nothing more to give; its next frame ends this wait first
          const timer = setTimeout(() => resolve(true), idleMs);
          this.woken = () => { clearTimeout(timer); resolve(false); };
        });
        if (idle) break;
      }
    } finally {
      clearTimeout(whole);
      this.woken = undefined;
    }
  }
  close(): void { this.abort.abort(); }
}

export const markersOf = (frames: Frame[]): number[] => frames.flatMap((f) => markersIn(f.data));
const seqOfFrame = (f: Frame): number => Number(SURFACE.seqOf(f.json ?? {}));

export async function resumesAcrossRestart(plant?: string): Promise<void> {
  const kinds = [SURFACE.kinds.askOpened];
  const st = await hubWith(asksMarked(1, 50, { start: true }), { ...(plant !== undefined && { plant }) });
  const t = await pairToken(st.gw, 'read_only');
  const first = await Stream.open(st, t, 0, kinds);
  if (!first.ok) throw Error(`BLOCKED: the gateway serves no SSE stream at GET ${SURFACE.streamPath}?${SURFACE.streamQuery(0, kinds)}: ${first.shown()}`);
  await first.until((f) => markersOf(f).includes(50), 15_000, 120_000);
  first.close();
  const cut = first.frames.find((f) => markersIn(f.data).includes(50));
  if (!cut) throw Error(`a stream from after_seq 0 must deliver the 50 seeded asks; it delivered the markers ${JSON.stringify(markersOf(first.frames))}`);
  const at = seqOfFrame(cut);
  if (!Number.isSafeInteger(at) || at < 1) throw Error(`BLOCKED: the event carrying the 50th ask names no seq: ${cut.data.slice(0, 800)}`);
  await restartWith(st, asksMarked(51, 250));
  const again = await Stream.open(st, t, at, kinds);
  if (!again.ok) throw Error(`a stream resumed at after_seq ${at} after a hub restart must open: ${again.shown()}`);
  await again.until((f) => markersOf(f).includes(250), 15_000, 240_000);
  again.close();
  const got = markersOf(again.frames);
  const want = range(51, 250);
  const dropped = want.filter((n) => !got.includes(n));
  const duplicated = got.filter((n, i) => n <= 50 || got.indexOf(n) !== i);
  if (dropped.length) throw Error(`resuming at after_seq ${at} dropped ${dropped.length} of events 51..250: ${JSON.stringify(dropped.slice(0, 40))}`);
  if (duplicated.length) throw Error(`resuming at after_seq ${at} duplicated ${duplicated.length} events: ${JSON.stringify(duplicated.slice(0, 40))}`);
  if (JSON.stringify(got) !== JSON.stringify(want)) throw Error(`resuming at after_seq ${at} must deliver events 51..250 in exact order: ${JSON.stringify(got.slice(0, 60))}`);
  const seqs = again.frames.filter((f) => markersIn(f.data).length).map(seqOfFrame);
  if (seqs.some((s, i) => !(s > at) || (i > 0 && !(s > seqs[i - 1]!)))) throw Error(`each resumed event's seq must rise strictly past after_seq ${at}: ${JSON.stringify(seqs.slice(0, 60))}`);
}

export interface Delivery { headers: http.IncomingHttpHeaders; body: string; at: number }
export interface Receiver { url: string; deliveries: Delivery[]; arrived: Set<() => void> }
export function receiver(): Promise<Receiver> {
  const deliveries: Delivery[] = [];
  const arrived = new Set<() => void>();
  const server = http.createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (c: Buffer) => parts.push(c));
    req.on('end', () => {
      deliveries.push({ headers: req.headers, body: Buffer.concat(parts).toString('utf8'), at: Date.now() });
      res.writeHead(200).end();
      for (const told of [...arrived]) told();
    });
  });
  receivers.push(server);
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${(server.address() as net.AddressInfo).port}/hook`, deliveries, arrived })));
}

export const signedWith = (d: Delivery, secret: string): boolean => d.headers[SURFACE.signatureHeader] === SURFACE.signature(secret, d.body);

export function deliveryWith(r: Receiver, needle: string, timeoutMs: number): Promise<Delivery | undefined> {
  const holding = (): Delivery | undefined => r.deliveries.find((d) => d.body.includes(needle));
  const found = holding();
  if (found || timeoutMs <= 0) return Promise.resolve(found);
  return new Promise((resolve) => {
    const told = (): void => {
      const d = holding();
      if (d) { clearTimeout(timer); r.arrived.delete(told); resolve(d); }
    };
    // deadline: a delivery that hasn't come in timeoutMs reads as not delivered; the delivery itself ends the wait first
    const timer = setTimeout(() => { r.arrived.delete(told); resolve(undefined); }, timeoutMs);
    r.arrived.add(told);
  });
}

export function leaseLapsed(subscribedAt: number, leaseS: number, graceMs: number): Promise<void> {
  // deadline: lease_s is the criterion's own clock and no event marks a lapse, so this waits until subscribedAt + lease_s + graceMs, the time by which the subscription must have expired
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, subscribedAt + leaseS * 1000 + graceMs - Date.now())));
}

export async function subscribe(st: Streams, t: Token, s: Subscription): Promise<Reply> {
  const res = await fetch(`${st.gw.base}${SURFACE.subscribePath}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${t.token}` }, body: JSON.stringify(SURFACE.subscribeBody(s)) });
  const text = await res.text();
  let json: Line | undefined;
  try { json = JSON.parse(text) as Line; } catch { json = undefined; }
  return { status: res.status, text, json };
}
export const subscribed = (r: Reply): boolean => r.status >= 200 && r.status < 300 && typeof SURFACE.subId(r.json ?? {}) === 'string';
export const refusedWith = (r: Reply, code: string): boolean => !subscribed(r) && r.text.includes(code);
export const blockIfNoSubscriptionRoute = (r: Reply): void => {
  if (r.status === 404) throw Error(`BLOCKED: the gateway takes no webhook subscription at POST ${SURFACE.subscribePath}: ${shown(r)}`);
};

export async function propose(st: Streams, t: Token, change: string): Promise<void> {
  const client = Client.forToken(st.gw, t);
  const init = await client.initialize();
  const r = await client.call('deep_propose', { repo: null, target: 'rule', change, evidence: null });
  if (!succeeded(init) || !succeeded(r)) throw Error(`BLOCKED: a propose token's deep_propose must open an ask to produce a live event: ${shown(init)} / ${shown(r)}`);
}
