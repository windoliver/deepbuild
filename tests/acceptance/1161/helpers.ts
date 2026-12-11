import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { openAsks, type Asks } from '../../../packages/asks/src/index.ts';
import { openLedger } from '../../../packages/budget/src/index.ts';
import { d1Digest } from '../../../packages/contracts/src/index.ts';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import {
  openExtensionHost, openTrust, packageDigest, type ActionResult, type ExtensionHost, type HostGrant, type HttpAnswer, type HttpClient, type HttpRequest, type Installed,
  type InstallFrom, type Plant, type ProjectTrust, type SecretStore,
} from '../../../packages/extension-host/src/index.ts';
import { openRecord, ulid, type Connection, type Event, type RecordStore } from '../../../packages/record/src/index.ts';
import { openRunner, type Runner } from '../../../packages/runner/src/index.ts';
import { openSupervisor, type Supervisor } from '../../../packages/supervisor/src/index.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const SECOND = 1_000;
export const MINUTE = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;

export const ID = {
  ac1: '#1161.70eb8292', ac2: '#1161.ded791d6', ac3: '#1161.b9f3c414', ac4: '#1161.a3710a5f', ac5: '#1161.d8068e8b', ac6: '#1161.15e48a4a', ac7: '#1161.833b932f',
} as const;

export const STOCKS = 'test/stocks';
export const BRIEF = 'test/brief';
export const PRICES = 'ext.stocks.prices';
export const PRICES_AT_1 = 'ext.stocks.prices@1';
export const ALERT = 'ext.stocks.alert';
export const CROSSED = 'ext.stocks.crossed';
export const VIEW = 'ext.stocks.watchlist';
export const WATCH = 'ext.stocks.watch';
export const SET_ALERT = 'ext.stocks.set_alert';
export const SEND_SUMMARY = 'ext.stocks.send_summary';
export const KEY = 'mk/test+51f0c9=';
export const MARKET = 'api.market.example';
export const OTHER = 'cdn.other.example';
export const MAIL = 'api.mail.example';
export const ME = 'you@example.test';
export const PROMPT = 'set an alert for NVDA at 200 and send me today\'s summary';

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

process.env.TZ = 'UTC';
export const DAY1 = Date.parse('2026-11-02T00:00:00.000Z');
export const t = (hms: string): number => DAY1 + Date.parse(`1970-01-01T${hms}.000Z`);

for (const key of Object.keys(process.env)) {
  if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key.startsWith('ANTHROPIC_') || key === 'AI_AGENT') delete process.env[key];
}
export const TOOLCHAIN = {
  RUSTUP_HOME: process.env.RUSTUP_HOME ?? join(process.env.HOME ?? '', '.rustup'),
  CARGO_HOME: process.env.CARGO_HOME ?? join(process.env.HOME ?? '', '.cargo'),
};

export const ACCOUNT = '0a0a0a0a-1161-4222-8333-444444444444';
let HOME: string | undefined;
export function home(): string {
  if (!HOME || !existsSync(HOME)) {
    HOME = realpathSync(mkdtempSync('/tmp/dh1161-home-'));
    process.env.HOME = HOME;
    const tmp = join(HOME, 'tmp');
    mkdirSync(tmp, { recursive: true });
    process.env.TMPDIR = tmp;
    mkdirSync(join(HOME, '.claude'), { recursive: true });
    writeFileSync(join(HOME, '.claude.json'), `${JSON.stringify({ oauthAccount: { accountUuid: ACCOUNT, emailAddress: 'dh1161@example.invalid', organizationUuid: 'org-dh1161' }, mcpServers: {}, projects: {} })}\n`);
    writeFileSync(join(HOME, '.claude', 'settings.json'), '{}\n');
  }
  return HOME;
}
home();

const made: string[] = [];
export function tempDir(tag: string): string {
  home();
  const dir = realpathSync(mkdtempSync(`/tmp/dh1161-${tag}-`));
  made.push(dir);
  return dir;
}

export const YOU: Connection = { writer: 'app', actor: 'you', scope: 'you' };
export const agentCall = (session: string): Connection => ({ writer: `mcp:${session}`, actor: 'you', scope: 'you', session, agent: 'claude-code' });

export interface Clock { now: () => number; set(t: number): void }
export function clock(start: number): Clock {
  let now = start;
  return { now: () => now, set: (next) => { if (next < now) throw Error('the clock moves forward only'); now = next; } };
}

export function installFake(dir: string): string {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, 'claude');
  writeFileSync(path, readFileSync(join(FIXTURES, 'fake-claude.pl'), 'utf8').replace('__VERSION__', '2.1.304'), { mode: 0o755 });
  chmodSync(path, 0o755);
  return path;
}

export interface World {
  dir: string;
  home: string;
  record: RecordStore;
  asks: Asks;
  sup: Supervisor;
  trust: ProjectTrust;
  runner: Runner;
  clock: Clock;
  events(kind?: string): Promise<Event[]>;
  close(): Promise<void>;
}
const worlds: World[] = [];
const hosts: ExtensionHost[] = [];
export async function openWorld(c: Clock, dir = tempDir('world')): Promise<World> {
  const deepHome = join(dir, 'deepbuild');
  mkdirSync(deepHome, { recursive: true });
  const bin = join(dir, 'bin');
  installFake(bin);
  const evidence = await openEvidenceStore({ root: join(dir, 'evidence') });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: c.now, evidence });
  const asks = await openAsks({ record, now: c.now, deliver: () => undefined });
  const ledger = await openLedger({ record, asks, now: c.now, price: async () => 0.5 });
  const sup = await openSupervisor({ record, asks, now: c.now, settings: { asks: { unblock: { deadline_ms: 2 * DAY } } } });
  const trust = await openTrust({ record, now: c.now });
  const runner = await openRunner({
    record, asks, supervisor: sup, ledger, now: c.now, root: deepHome, loginPath: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin`,
    env: { HOME: home(), PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LANG: 'en_US.UTF-8' },
    settings: { plan: { reserve_pct: 10 }, asks: { unblock: { deadline_ms: 2 * DAY } } },
  });
  await runner.report({
    agent: 'claude-code', account: ACCOUNT,
    rate_limits: { five_hour: { used_percentage: 5, resets_at: Math.floor((c.now() + 3 * HOUR) / 1000) }, seven_day: { used_percentage: 20, resets_at: Math.floor((c.now() + 5 * DAY) / 1000) } },
  });
  const events = async (kind?: string): Promise<Event[]> => {
    const all: Event[] = [];
    for (let after = 0; ;) {
      const page = await record.read({ after, limit: 1000 });
      all.push(...page);
      if (page.length < 1000) break;
      after = page[page.length - 1]!.log_pos;
    }
    return kind ? all.filter((e) => e.kind === kind) : all;
  };
  let closed = false;
  const w: World = {
    dir, home: deepHome, record, asks, sup, trust, runner, clock: c, events,
    close: async () => {
      if (closed) return;
      closed = true;
      await runner.close().catch(() => undefined);
      await sup.close().catch(() => undefined);
      await record.close().catch(() => undefined);
    },
  };
  worlds.push(w);
  return w;
}

export interface TestStore extends SecretStore { holds(value: string): boolean }
export function memoryStore(): TestStore {
  const entries = new Map<string, string>();
  return {
    get: async (k) => entries.get(k), set: async (k, v) => { entries.set(k, v); }, delete: async (k) => { entries.delete(k); },
    holds: (value) => [...entries.values()].includes(value),
  };
}

export interface Seams { secrets: SecretStore; http: HttpClient; plant?: string }
export async function openHost(w: World, seams: Seams): Promise<ExtensionHost> {
  const h = await openExtensionHost({
    record: w.record, supervisor: w.sup, trust: w.trust, home: w.home, release: [], now: w.clock.now, asks: w.asks,
    secrets: seams.secrets, http: seams.http, runner: w.runner, ...(seams.plant ? { plant: seams.plant as Plant } : {}),
  });
  hosts.push(h);
  await h.ready();
  return h;
}
export async function stopHost(h: ExtensionHost, w: World): Promise<void> {
  await h.close();
  await w.close();
}
export async function startHostAgain(w: World, seams: Seams): Promise<{ w: World; h: ExtensionHost }> {
  const again = await openWorld(w.clock, w.dir);
  const h = await openHost(again, seams);
  for (const p of await h.installed()) {
    if (!h.checked(p)) await h.check(p);
    const load = await h.load(p);
    if (load.status !== 'loaded') throw Error(`${p.id} didn't load again at the host's next start: ${load.reason}`);
  }
  return { w: again, h };
}

export interface Seen { method: string; url: string; headers: Record<string, string>; body: string; at: number }
export type Reply = { status: number; headers?: Record<string, string>; body?: string } | 'hang';
export interface Provider { name: string; base: string; seen: Seen[]; close(): Promise<void>; drop(): void }
const providers: Provider[] = [];
export async function provider(name: string, c: Clock, reply: (req: Seen) => Reply | Promise<Reply>): Promise<Provider> {
  const seen: Seen[] = [];
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const s: Seen = {
        method: req.method ?? '', url: req.url ?? '', at: c.now(), body: Buffer.concat(chunks).toString('utf8'),
        headers: Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : v ?? ''])),
      };
      seen.push(s);
      Promise.resolve(reply(s)).then((r) => {
        if (r === 'hang' || res.destroyed) return;
        res.writeHead(r.status, r.headers ?? {}).end(r.body ?? '');
      }, () => { if (!res.destroyed) res.writeHead(500).end(); });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  let closed = false;
  const p: Provider = {
    name, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen,
    close: () => (closed ? Promise.resolve() : new Promise<void>((resolve) => { closed = true; server.close(() => resolve()); server.closeAllConnections(); })),
    drop: () => server.closeAllConnections(),
  };
  providers.push(p);
  return p;
}
export const json = (body: unknown, status = 200): Reply => ({ status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
export const priceAnswer = (price: number): Reply => json({ symbol: 'NVDA', price });
export const marketCalls = (p: Provider): number[] => p.seen.filter((s) => s.url.startsWith('/q')).map((s) => s.at);
export const carrying = (p: Provider, key: string): Seen[] => p.seen.filter((s) => s.url.startsWith('/send') && (s.body.includes(key) || s.url.includes(key)));

export interface Routed { client: HttpClient; asked: HttpRequest[] }
export function routedClient(routes: Record<string, Provider>): Routed {
  const asked: HttpRequest[] = [];
  const client: HttpClient = async (request, signal) => {
    asked.push(structuredClone(request));
    const url = new URL(request.url);
    const server = routes[url.hostname];
    if (!server) throw new TypeError('fetch failed', { cause: Object.assign(new Error(`getaddrinfo ENOTFOUND ${url.hostname}`), { code: 'ENOTFOUND' }) });
    const res = await fetch(`${server.base}${url.pathname}${url.search}`, {
      method: request.method, headers: request.headers, redirect: 'manual', signal, ...(request.body === undefined ? {} : { body: request.body }),
    });
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => { headers[k] = v; });
    return { status: res.status, headers, body: await res.text() } satisfies HttpAnswer;
  };
  return { client, asked };
}

process.on('exit', () => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  if (HOME) rmSync(HOME, { recursive: true, force: true });
});
afterAll(async () => {
  for (const h of hosts.splice(0)) await Promise.race([h.close().catch(() => undefined), sleep(30_000)]);
  for (const w of worlds.splice(0)) await w.close().catch(() => undefined);
  for (const p of providers.splice(0)) await p.close().catch(() => undefined);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);

export const PRICE_SHAPE = { type: 'object', properties: { symbol: { type: 'string' }, price: { type: 'number' } }, required: ['symbol', 'price'], additionalProperties: false };

export function stamp(dir: string): string {
  const path = join(dir, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  manifest.digest = packageDigest(dir);
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}
export interface StocksProbe { generation?: 1 | 2; schedule?: boolean; throwAtStart?: boolean; market?: string; mail?: string }
export function pkg(name: 'stocks' | 'brief', probe: StocksProbe = {}, manifest: Record<string, unknown> = {}): string {
  const dir = tempDir(`pkg-${name}`);
  cpSync(join(FIXTURES, name), dir, { recursive: true });
  const walk = (d: string): void => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const path = join(d, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.fixture')) renameSync(path, path.slice(0, -'.fixture'.length));
    }
  };
  walk(dir);
  writeFileSync(join(dir, 'probe.json'), JSON.stringify(probe));
  const path = join(dir, 'deepbuild.json');
  const base = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  const composed = name === 'stocks'
    ? { provides: [{ interface: PRICES_AT_1, kind: 'reading', minor: 0, schema: PRICE_SHAPE, digests: { 0: d1Digest(PRICE_SHAPE) } }] }
    : { uses: [{ interface: PRICES_AT_1, minor: 0, digest: d1Digest(PRICE_SHAPE), schema: PRICE_SHAPE }] };
  writeFileSync(path, `${JSON.stringify({ ...base, ...composed, ...(probe.generation === 2 ? { version: '2.0.0' } : {}), ...manifest }, null, 2)}\n`);
  return stamp(dir);
}
export const hostsGrant = (...names: string[]): HostGrant[] => names.map((n) => ({ host: n, quota: { calls: 1_000_000, per_ms: HOUR } }));
export const STOCKS_GRANT: NonNullable<InstallFrom['grant']> = { hosts: hostsGrant(MARKET, MAIL) };
export const BRIEF_GRANT: NonNullable<InstallFrom['grant']> = { record: ['*'], hosts: [] };
export async function installAndLoad(h: ExtensionHost, from: string, grant: InstallFrom['grant']): Promise<Installed> {
  const p = await h.install({ from, builtBy: null, ...(grant ? { grant } : {}) });
  const checked = await h.check(p);
  expect(checked.passed, `${p.id}@${p.version}'s conformance: ${checked.reasons.join('; ')}`).toBe(true);
  const load = await h.load(p);
  expect(load.status, `${p.id}@${p.version} didn't load: ${JSON.stringify(load)}`).toBe('loaded');
  return p;
}

export interface StocksWorld { c: Clock; w: World; h: ExtensionHost; market: Provider; mail: Provider; other: Provider; asked: HttpRequest[]; seams: Seams; secrets: TestStore }
export interface StocksOptions { probe?: StocksProbe; plant?: string; price?: (req: Seen) => Reply | Promise<Reply>; mailReply?: (req: Seen) => Reply | Promise<Reply> }
export async function stocksWorld(start: number, o: StocksOptions = {}): Promise<StocksWorld> {
  const c = clock(start);
  const market = await provider(MARKET, c, (req) => (req.url.startsWith('/q') ? (o.price ?? (() => priceAnswer(187.25)))(req) : { status: 404 }));
  const mail = await provider(MAIL, c, (req) => (req.url.startsWith('/send') ? (o.mailReply ?? (() => json({ accepted: true }, 202)))(req) : { status: 404 }));
  const other = await provider(OTHER, c, () => json({ price: 1 }));
  const routed = routedClient({ [MARKET]: market, [MAIL]: mail, [OTHER]: other });
  const w = await openWorld(c);
  const secrets = memoryStore();
  const seams: Seams = { secrets, http: routed.client, ...(o.plant ? { plant: o.plant } : {}) };
  const h = await openHost(w, seams);
  await installAndLoad(h, pkg('stocks', o.probe ?? {}), STOCKS_GRANT);
  const entered = await h.enterSecret(YOU, STOCKS, 'market_key', KEY);
  expect(entered.saved, `the market key is saved on the trusted path: ${JSON.stringify(entered)}`).toBe(true);
  return { c, w, h, market, mail, other, asked: routed.asked, seams, secrets };
}

export const requestId = (): string => `req-${ulid(Date.now())}`;
export async function act(h: ExtensionHost, id: string, action: string, input: unknown, caller: Connection = YOU, request = requestId()): Promise<ActionResult> {
  const version = (await h.loaded()).find((l) => l.id === id)?.version ?? '1.0.0';
  return h.callAction({ action, target: { handle: `ext:${id}`, version }, input, caller, request });
}
export type Got = { ok: boolean; error?: string; [key: string]: any };
export function gotOf(result: ActionResult): Got {
  if (result.status !== 'done') return { ok: false, error: `the action call itself was refused: ${JSON.stringify(result)}` };
  const got = (result.output as { got?: unknown } | null)?.got;
  if (typeof got !== 'string') return { ok: false, error: `the action answered no got: ${JSON.stringify(result.output)}` };
  return JSON.parse(got) as Got;
}
export async function alertsOf(h: ExtensionHost): Promise<{ key: string; value: Record<string, unknown> }[]> {
  const r = await act(h, STOCKS, 'ext.stocks.list_alerts', {});
  if (r.status !== 'done') return [];
  return ((r.output as { alerts: { key: string; value: string }[] }).alerts).map((a) => ({ key: a.key, value: JSON.parse(a.value) as Record<string, unknown> }));
}
export async function report<T>(h: ExtensionHost, kind: string): Promise<T> {
  const r = await h.runCheck(kind, { kind, runner: 'report', inputs: [], depth: 'unit', oracle: 'code', contract: null }, { checkout: tempDir('checkout'), deadline: 60_000 });
  const message = r.failures?.[0]?.message;
  if (typeof message !== 'string') throw Error(`${kind} returned no report: ${JSON.stringify(r)}`);
  return JSON.parse(message) as T;
}
export async function waitUntil<T>(probe: () => Promise<T | undefined | false | null> | T | undefined | false | null, ms: number, what: string): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await probe();
    if (v) return v;
    if (Date.now() > end) throw Error(`timed out after ${ms} ms waiting for ${what}`);
    await sleep(50);
  }
}
export async function step(h: ExtensionHost, c: Clock, from: number, to: number, every = MINUTE, app?: App): Promise<void> {
  for (let at = from; at <= to; at += every) {
    c.set(at);
    if (app) await app.report();
    await h.tick();
    await h.idle();
  }
}

export interface ShownReport { view: string; window: string; visible: boolean; minimized: boolean; display_awake: boolean; session_locked: boolean; replica: boolean }
export class App {
  private readonly showing = new Map<string, { report: ShownReport; last: number | null }>();
  constructor(private readonly h: ExtensionHost, private readonly c: Clock) {}
  show(view: string): void {
    this.showing.set(view, { report: { view, window: `window:${view}`, visible: true, minimized: false, display_awake: true, session_locked: false, replica: false }, last: null });
  }
  minimize(view: string): void {
    const at = this.showing.get(view);
    if (!at) throw Error(`${view} isn't shown`);
    at.report = { ...at.report, visible: false, minimized: true };
    at.last = null;
  }
  async report(): Promise<void> {
    const now = this.c.now();
    for (const at of this.showing.values()) {
      if (at.last !== null && now - at.last < 5 * SECOND) continue;
      at.last = now;
      await this.h.viewsShown(YOU, { ...at.report });
    }
  }
}

export function forms(value: string): { name: string; text: string }[] {
  const bytes = Buffer.from(value, 'utf8');
  const encoded = [...bytes].map((b) => (/[A-Za-z0-9\-_.~]/.test(String.fromCharCode(b)) ? String.fromCharCode(b) : `%${b.toString(16).padStart(2, '0')}`)).join('');
  const out = [{ name: 'raw', text: value }, { name: 'URL-encoded', text: encoded }, { name: 'URL-encoded, upper-case hex', text: encoded.replace(/%[0-9a-f]{2}/g, (x) => x.toUpperCase()) }];
  for (const lead of [0, 1, 2]) {
    const b64 = Buffer.concat([Buffer.alloc(lead), bytes]).toString('base64');
    const core = b64.slice(Math.ceil((8 * lead) / 6), Math.floor((8 * (lead + bytes.length)) / 6));
    out.push({ name: `base64 at offset ${lead}`, text: core }, { name: `URL-safe base64 at offset ${lead}`, text: core.replaceAll('+', '-').replaceAll('/', '_') });
  }
  return out;
}
export function formsInText(text: string, value: string, where: string): string[] {
  return forms(value).filter((f) => text.includes(f.text)).map((f) => `${where} holds the key ${f.name}`);
}
export function filesHolding(value: string, roots: string[]): string[] {
  const found: string[] = [];
  const needles = forms(value).flatMap((f) => [{ name: f.name, bytes: Buffer.from(f.text, 'utf8') }, { name: `${f.name} (UTF-16)`, bytes: Buffer.from(f.text, 'utf16le') }]);
  const walk = (path: string): void => {
    let stat;
    try { stat = lstatSync(path); } catch { return; }
    if (stat.isDirectory()) { for (const name of readdirSync(path)) walk(join(path, name)); return; }
    if (!stat.isFile()) return;
    const content = readFileSync(path);
    for (const n of needles) if (content.includes(n.bytes)) found.push(`${path} holds the key ${n.name}`);
  };
  for (const root of roots) walk(root);
  return found;
}

const approved = new WeakMap<World, Set<string>>();
export async function approveAll(w: World): Promise<number> {
  const done = approved.get(w) ?? new Set<string>();
  approved.set(w, done);
  let n = 0;
  for (const row of await w.asks.inbox()) {
    if (row.status === 'closed' || done.has(row.ask)) continue;
    const card = await w.asks.card(row.ask);
    const option = card.options.find((o) => o.decision === 'allow') ?? card.options[0]!;
    await w.asks.answer(YOU, row.ask, { option: option.id, plan_hash: card.plan?.hash ?? null, token: `click-${row.ask}` });
    done.add(row.ask);
    n++;
  }
  return n;
}

export interface Reopened { piece: string; provider: string; version: string }
export interface Tested { user: string; interface: string; provider: string; version: string; passed: boolean }
