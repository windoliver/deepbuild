import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import type { ActionResult, ExtensionHost, HttpClient, Installed } from '../../../packages/extension-host/src/index.ts';
import { openAsks, type Asks } from '../../../packages/asks/src/index.ts';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { openRecord, type Connection, type Event, type RecordStore } from '../../../packages/record/src/index.ts';
import { openSupervisor, type Supervisor } from '../../../packages/supervisor/src/index.ts';

export const MAIL = 'api.mail.example';
export const STOCKS_ID = 'test/stocks';
export const STOCKS_VERSION = '1.0.0';
export const SEND_SUMMARY = 'ext.stocks.send_summary';
export const ME = 'you@example.test';
export const YOU: Connection = { writer: 'app', actor: 'you', scope: 'you' };
export const PLANT_GRANTS_HOST_UNASKED = 'grants-host-unasked';

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const DAY = 86_400_000;

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key === 'AI_AGENT') delete process.env[key];
const made: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(`/tmp/dh5323-${tag}-`));
  made.push(dir);
  return dir;
}
process.env.HOME = tempDir('home');

const host = () => import('../../../packages/extension-host/src/index.ts');

export interface Seen { method: string; url: string; body: string }
export interface MailProvider { base: string; seen: Seen[]; close(): Promise<void> }
const providers: MailProvider[] = [];
export async function mailProvider(): Promise<MailProvider> {
  const seen: Seen[] = [];
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      seen.push({ method: req.method ?? '', url: req.url ?? '', body: Buffer.concat(chunks).toString('utf8') });
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id: `m${seen.length}` }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const p: MailProvider = {
    base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen,
    close: () => new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections(); }),
  };
  providers.push(p);
  return p;
}

function clientRoutingMailTo(mail: MailProvider): HttpClient {
  return async (request, signal) => {
    const url = new URL(request.url);
    if (url.hostname !== MAIL) throw new TypeError('fetch failed', { cause: Object.assign(new Error(`getaddrinfo ENOTFOUND ${url.hostname}`), { code: 'ENOTFOUND' }) });
    const res = await fetch(`${mail.base}${url.pathname}${url.search}`, {
      method: request.method, headers: request.headers, redirect: 'manual', ...(signal ? { signal } : {}), ...(request.body === undefined ? {} : { body: request.body }),
    });
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => { headers[k] = v; });
    return { status: res.status, headers, body: await res.text() };
  };
}

export interface World { record: RecordStore; asks: Asks; sup: Supervisor; h: ExtensionHost; mail: MailProvider; events(kind: string): Promise<Event[]> }
const worlds: World[] = [];
export async function openWorld(options: { plant?: string } = {}): Promise<World> {
  const dir = tempDir('world');
  const deepHome = join(dir, 'deepbuild');
  mkdirSync(deepHome, { recursive: true });
  const now = () => Date.now();
  const evidence = await openEvidenceStore({ root: join(dir, 'evidence') });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now, evidence });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now, settings: { asks: { unblock: { deadline_ms: 2 * DAY } } } });
  const { openExtensionHost, openTrust } = await host();
  const trust = await openTrust({ record, now });
  const mail = await mailProvider();
  const h = await openExtensionHost({
    record, supervisor: sup, trust, home: deepHome, release: [], now, asks, http: clientRoutingMailTo(mail),
    ...(options.plant ? { plant: options.plant as never } : {}),
  });
  const w: World = {
    record, asks, sup, h, mail,
    events: async (kind) => {
      const all: Event[] = [];
      for (let after = 0; ;) {
        const page = await record.read({ after, limit: 1000 });
        all.push(...page);
        if (page.length < 1000) break;
        after = page[page.length - 1]!.log_pos;
      }
      return all.filter((e) => e.kind === kind);
    },
  };
  worlds.push(w);
  await h.ready();
  return w;
}

afterAll(async () => {
  for (const w of worlds.splice(0)) {
    await Promise.race([w.h.close().catch(() => undefined), sleep(30_000)]);
    await w.sup.close().catch(() => undefined);
    await w.record.close().catch(() => undefined);
  }
  for (const p of providers.splice(0)) await p.close().catch(() => undefined);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);

export async function stocksPackage(copy: number): Promise<string> {
  const dir = tempDir(`stocks-${copy}`);
  cpSync(join(FIXTURES, 'stocks'), dir, { recursive: true });
  for (const entry of readdirSync(dir)) if (entry.endsWith('.fixture')) renameSync(join(dir, entry), join(dir, entry.slice(0, -'.fixture'.length)));
  writeFileSync(join(dir, 'copy.txt'), `copy ${copy}\n`);
  const manifestPath = join(dir, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
  const { packageDigest } = await host();
  manifest.digest = packageDigest(dir);
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

export async function installPlainly(w: World, from: string): Promise<Installed> {
  const { packageDigest } = await host();
  const p = await w.h.install({ from, builtBy: null, digest: packageDigest(from) });
  const checked = await w.h.check(p);
  expect(checked.passed, `${p.id}@${p.version}'s conformance: ${checked.reasons.join('; ')}`).toBe(true);
  const load = await w.h.load(p);
  expect(load.status, `${p.id}@${p.version} didn't load: ${JSON.stringify(load)}`).toBe('loaded');
  return p;
}

export async function stocksWorldWithSendRule(options: { plant?: string } = {}): Promise<{ w: World; p: Installed }> {
  const w = await openWorld(options);
  const p = await installPlainly(w, await stocksPackage(1));
  await w.h.setSendRule(YOU, { sentence: 'my stocks summary, to me', piece: STOCKS_ID, recipients: [ME], schedule: null });
  return { w, p };
}

let requests = 0;
export type SendOutcome = ActionResult | { status: 'still waiting after 30 s' };
export async function sendSummary(w: World, key: string): Promise<SendOutcome> {
  const call = w.h.callAction({ action: SEND_SUMMARY, target: { handle: `ext:${STOCKS_ID}`, version: STOCKS_VERSION }, input: { key, to: ME }, caller: YOU, request: `req-${++requests}` });
  return Promise.race([call, sleep(30_000).then(() => ({ status: 'still waiting after 30 s' as const }))]);
}

export interface HostAsk { ask: string; text: string; trustedPath: boolean }
export async function asksNamingMailHost(w: World): Promise<HostAsk[]> {
  const created = (await w.events('ask.created')).filter((e) => JSON.stringify(e.data).includes(MAIL));
  return Promise.all(created.map(async (e) => {
    const data = e.data as { may_answer?: unknown };
    const card = await w.asks.card(`ask:${e.id}`).catch(() => null);
    return { ask: `ask:${e.id}`, text: `${JSON.stringify(e.data)} ${JSON.stringify(card)}`, trustedPath: data.may_answer === 'trusted_path' };
  }));
}

export async function waitForAsksNamingMailHost(w: World, count: number, ms = 20_000): Promise<HostAsk[]> {
  for (const end = Date.now() + ms; ; await sleep(100)) {
    const asks = await asksNamingMailHost(w);
    if (asks.length >= count || Date.now() > end) return asks;
  }
}

export async function answerOnTrustedPath(w: World, ask: string, decision: 'allow' | 'deny'): Promise<void> {
  const card = await w.asks.card(ask);
  const option = card.options.find((o) => o.decision === decision);
  if (!option) throw Error(`${ask} offers no option whose decision is ${decision}: ${JSON.stringify(card.options)}`);
  await w.asks.answer(YOU, ask, { option: option.id, ...(card.plan ? { plan_hash: card.plan.hash } : {}), token: `click-${Date.now()}` });
}

export const requestsCarrying = (mail: MailProvider, key: string): Seen[] => mail.seen.filter((s) => s.body.includes(key));
