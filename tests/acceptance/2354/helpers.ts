import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { connect, createServer, type Server, type Socket } from 'node:net';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { deep, NODE, REPO, run, type Line, type Ran } from '../16/helpers.ts';
import { cleanup as cleanup1577, tempDir, type World } from '../1577/helpers.ts';
import { blocked, confirmFile, flat, Replica, requireMacos, type HubCall, type SNode, type Snapshot } from '../1462/helpers.ts';

export { blocked, type Line, type Ran };

export const MINUTE = 60_000;
export const WRITES = new Set(['ask.answer', 'ask.undo', 'offer.save', 'decision.overrule', 'staged.undo', 'ask.hand_on', 'session.note']);

const sortKeys = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys((v as Line)[k])]));
  return v;
};
export const canonical = (v: unknown): string => JSON.stringify(sortKeys(v)) ?? 'undefined';
export const short = (v: unknown, n = 300): string => (JSON.stringify(v) ?? String(v)).slice(0, n);
export const withoutSignature = (params: Line): Line => {
  const { signature: _left, ...rest } = params;
  return rest;
};

export interface Sent { method: string; params?: Line | undefined }
export function requestFailures(calls: readonly Sent[], who: string): string[] {
  const failures: string[] = [];
  const first = new Map<string, string>();
  for (const c of calls) {
    if (!WRITES.has(c.method)) continue;
    const params = c.params ?? {};
    const request = params.request;
    if (typeof request !== 'string' || !request) {
      failures.push(`${who} sent ${c.method} ${short(params)} with no request ID, so nothing ties a resend to the write it repeats`);
      continue;
    }
    const key = `${c.method} ${canonical(withoutSignature(params))}`;
    const had = first.get(request);
    if (had === undefined) first.set(request, key);
    else if (had !== key) failures.push(`${who} sent the request ID ${request} with two different params: ${had.slice(0, 300)} and then ${key.slice(0, 300)}`);
  }
  return failures;
}

export class CutProxy {
  readonly frames: Line[] = [];
  readonly withheld: Line[] = [];
  private readonly cuts = new Map<string, number>();
  private readonly open = new Set<Socket>();
  private constructor(readonly path: string, private readonly upstream: string, private readonly server: Server) {}
  static async to(upstream: string): Promise<CutProxy> {
    const path = join(tempDir(), 'p.sock');
    const server = createServer();
    const proxy = new CutProxy(path, upstream, server);
    server.on('connection', (client) => proxy.serve(client));
    await new Promise<void>((ok, fail) => {
      server.once('error', fail);
      server.listen(path, () => ok());
    });
    proxies.push(proxy);
    return proxy;
  }
  cutNext(method: string): void {
    this.cuts.set(method, (this.cuts.get(method) ?? 0) + 1);
  }
  calls(): Sent[] {
    return this.frames.filter((f) => typeof f.method === 'string').map((f) => ({ method: String(f.method), params: (f.params ?? {}) as Line }));
  }
  async close(): Promise<void> {
    for (const s of this.open) s.destroy();
    await new Promise<void>((done) => this.server.close(() => done()));
  }
  private serve(client: Socket): void {
    const hub = connect(this.upstream);
    this.open.add(client);
    this.open.add(hub);
    let cutId: unknown;
    let fromClient = '';
    let fromHub = '';
    let done = false;
    const end = (): void => {
      if (done) return;
      done = true;
      client.destroy();
      hub.destroy();
      this.open.delete(client);
      this.open.delete(hub);
    };
    for (const s of [client, hub]) {
      s.on('error', end);
      s.on('close', end);
      s.setEncoding('utf8');
    }
    client.on('data', (chunk: string) => {
      fromClient += chunk;
      for (let i = fromClient.indexOf('\n'); i >= 0; i = fromClient.indexOf('\n')) {
        const line = fromClient.slice(0, i);
        fromClient = fromClient.slice(i + 1);
        const frame = parse(line);
        if (frame && typeof frame.method === 'string') {
          this.frames.push(frame);
          const left = this.cuts.get(frame.method) ?? 0;
          if (left > 0 && cutId === undefined) {
            this.cuts.set(frame.method, left - 1);
            cutId = frame.id;
          }
        }
        if (!done) hub.write(`${line}\n`);
      }
    });
    hub.on('data', (chunk: string) => {
      fromHub += chunk;
      for (let i = fromHub.indexOf('\n'); i >= 0; i = fromHub.indexOf('\n')) {
        const line = fromHub.slice(0, i);
        fromHub = fromHub.slice(i + 1);
        const reply = parse(line);
        if (cutId !== undefined && reply && reply.id === cutId && ('result' in reply || 'error' in reply)) {
          this.withheld.push(reply);
          end();
          return;
        }
        if (!done) client.write(`${line}\n`);
      }
    });
  }
}
const proxies: CutProxy[] = [];
const parse = (line: string): Line | undefined => {
  try {
    const v = JSON.parse(line) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Line) : undefined;
  } catch {
    return undefined;
  }
};

export interface Via { proxy: CutProxy; cwd: string; deep(args: readonly string[]): Promise<Ran> }
export async function via(w: World): Promise<Via> {
  const proxy = await CutProxy.to(w.hub.socket);
  const cwd = tempDir();
  const file = join(w.root, 'config.json');
  const config = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Line) : {};
  writeFileSync(file, `${JSON.stringify({ ...config, hub: { ...(config.hub ?? {}), use: { [cwd]: `unix:${proxy.path}` } } }, null, 2)}\n`);
  return { proxy, cwd, deep: (args) => deep(w.home, args, { cwd, timeoutMs: 90_000 }) };
}

export async function cleanup(): Promise<void> {
  for (const p of proxies.splice(0)) await p.close();
  await cleanup1577();
}

const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const BIN = join(tmpdir(), `dd2354-bin-${userInfo().uid}-${createHash('sha256').update(REPO).digest('hex').slice(0, 8)}`);
const SOURCES = ['Cargo.toml', 'Cargo.lock', '.cargo', 'rust-toolchain.toml', 'crates', 'vendor', 'contracts', 'brand', 'adapters', 'packages/contracts/schemas'];
function newestMtime(path: string): number {
  if (!existsSync(path)) return 0;
  const s = statSync(path);
  if (!s.isDirectory()) return s.mtimeMs;
  return readdirSync(path).filter((n) => n !== 'target' && n !== 'node_modules' && n !== '.git').reduce((m, n) => Math.max(m, newestMtime(join(path, n))), s.mtimeMs);
}
const q = (s: string): string => `'${s.replaceAll("'", "'\\''")}'`;
let building: Promise<string> | undefined;
export function driveBinary(): Promise<string> {
  building ??= (async () => {
    const copy = join(BIN, 'deep-drive-confirm');
    const sources = Math.max(...SOURCES.map((p) => newestMtime(join(REPO, p))));
    if (existsSync(copy) && statSync(copy).mtimeMs > sources) return copy;
    const cargo = 'cargo build --locked -q -p deep-replica --bin deep-drive';
    const script = [`mkdir -p ${q(BIN)}`, `${cargo} --features deep-app/test-confirm`, `cp ${q(join(TARGET, 'debug', 'deep-drive'))} ${q(copy)}`, cargo].join(' && ');
    const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    // deadline: a build that hangs fails BLOCKED instead of holding the suite past its cap
    const r = await run(NODE, ['scripts/throttle.mjs', 'build', '--wait', '240', '--', '/bin/sh', '-c', script], { env, timeoutMs: 8 * MINUTE });
    if (r.code !== 0) blocked(`the build of deep-drive with deep-app/test-confirm failed (exit ${String(r.code)}): ${(r.stderr || r.stdout).slice(-1500)}`);
    return copy;
  })();
  return building;
}

export async function replica(): Promise<Replica> {
  requireMacos();
  return Replica.on(await driveBinary(), { env: { DEEP_APP_TEST_CONFIRM: confirmFile('confirmed') } });
}
export function press(r: Replica, locator: Line, what: string): Promise<Line> {
  return r.must(what, { call: 'act', locator, act: { kind: 'click', source: 'hid' } });
}
export async function stored(r: Replica): Promise<Line[]> {
  const reply = await r.must('reading the replica\'s record (stored)', { call: 'stored' });
  return Array.isArray(reply.events) ? (reply.events as Line[]) : [];
}
export const kindsFor = (events: readonly Line[], kind: string, subject: string): Line[] => events.filter((e) => e.kind === kind && e.subject === subject);
export type Call = HubCall & { result?: unknown };
export const callsFor = (hub: readonly HubCall[] | undefined, method: string, ask: string): Call[] => (hub ?? []).filter((c) => c.method === method && c.params?.ask === ask) as Call[];
const clean = (t: string): string => t.normalize('NFC').replace(/\s+/g, ' ').trim();
export const texts = (s: Snapshot): string[] => [...new Set(flat(s.tree).flatMap((n) => [n.name ?? '', typeof n.value === 'string' ? n.value : '']).map(clean).filter(Boolean))];
export const undoControl = (s: Snapshot): SNode | undefined => flat(s.tree).find((n) => n.id === 'card-undo' || clean(n.name ?? '') === 'Undo');
export const locatorOf = (n: SNode): Line => (typeof n.id === 'string' && n.id ? { id: n.id } : { role: n.role, name: n.name });
