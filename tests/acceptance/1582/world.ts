import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runKit, slotKits, type SlotFill, type SlotKit, type SlotReport } from '../../../packages/conformance/src/index.ts';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';
import { childEnv, NODE, own, REPO, tempDir, type Line } from '../16/helpers.ts';
import { cleanup as cleanup65, deliveriesOf, inboxRow, install, ofKind, ok, openInNeedsYou, waitFor, world, type Ev, type SeedAsk, type World } from '../65/helpers.ts';

export { deliveriesOf, inboxRow, install, ofKind, ok, openInNeedsYou, waitFor, world, REPO, NODE, tempDir, type Ev, type Line, type SeedAsk, type World };

const GIVEN = Object.freeze({
  cli: process.env.DEEP_PASEO_CLI,
  phone: process.env.DEEP_PASEO_PHONE,
  phoneWait: process.env.DEEP_PASEO_PHONE_WAIT,
  live: process.env.DEEP_CHANNEL_LIVE,
  liveWait: process.env.DEEP_CHANNEL_LIVE_WAIT,
});
export const given = GIVEN;

export const AC = {
  1: 'AC1 #1582.e443e5d4', 2: 'AC2 #1582.115d3cf5', 3: 'AC3 #1582.4f59451d', 4: 'AC4 #1582.e09064eb', 5: 'AC5 #1582.211f34c8', 6: 'AC6 #1582.675b55bd',
} as const;
export const WHERE = '(answer in the app or on your paired phone)';
export const PINNED_PASEO = '0.17.6';
export const CHANNELS = join(REPO, 'packages/channels');
export const PLUGIN = join(REPO, 'packages/paseo');
export const RECORDED = join(REPO, 'packages/conformance/fixtures/channel');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const MINUTE = 60_000;
export const PROVIDERS = { paseo: { channel: 'paseo', route: '/needs-you', kind: 'chat' }, slack: { channel: 'chat', route: '/api/chat.postMessage', kind: 'chat' }, resend: { channel: 'email', route: '/emails', kind: 'email' }, twilio: { channel: 'text', route: '/2010-04-01/Accounts/', kind: 'text' } } as const;
export type Provider = keyof typeof PROVIDERS;
export const AUTHORITY: SeedAsk = { source: 'effect.push', question: 'Push feature/paseo-channel to origin?' };
export const CHOICE: SeedAsk = { source: 'deep_ask.choice', question: 'Keep the paseo cache in SQLite or in plain files?', options: [{ id: 'sqlite', label: 'SQLite' }, { id: 'files', label: 'Plain files' }] };

export interface Item { thread_key: string; summary: string; link: string; answerable: string; options: { id: string; label: string }[]; revision: number; [key: string]: unknown }
export type ChannelFill = SlotFill & { kind: string; provider?: string; deliver(item: unknown, ctx: Ctx): unknown; receive(ctx: Ctx): unknown };
export interface Ctx { settings: Record<string, unknown>; fetch(request: Line): Promise<{ status: number; body: unknown }> | { status: number; body: unknown } }

export function channelKit(): SlotKit<ChannelFill> {
  const kit = slotKits().find((k) => k.slot === 'channel@1');
  if (!kit) throw Error(`the conformance package has no channel@1 kit: slotKits() holds ${slotKits().map((k) => k.slot).join(', ')}`);
  return kit as unknown as SlotKit<ChannelFill>;
}

export async function shippedFill(channel: string): Promise<ChannelFill> {
  const entry = join(CHANNELS, channel, 'index.ts');
  if (!existsSync(entry)) throw Error(`the ${channel} channel is missing: no ${entry}`);
  const mod = (await import(pathToFileURL(entry).href)) as { default: (deep: unknown) => void };
  const registered: ChannelFill[] = [];
  const deep = new Proxy({ registerChannel: (_name: string, fill: ChannelFill) => { registered.push(fill); } }, {
    get: (target, key) => (key in target ? target[key as 'registerChannel'] : () => { throw Error(`the ${channel} channel called deep.${String(key)} while it loaded, which only deep.registerChannel serves here`); }),
  });
  mod.default(deep);
  if (registered.length !== 1) throw Error(`the ${channel} channel registered ${registered.length} channels as it loaded; one was expected`);
  return registered[0]!;
}

export interface Offline { report: SlotReport; reached: string[] }
export async function runKitOffline(fill: ChannelFill): Promise<Offline> {
  const reached: string[] = [];
  const fetchBefore = globalThis.fetch;
  const connectBefore = net.Socket.prototype.connect;
  globalThis.fetch = (async (url: unknown) => { reached.push(`fetch ${String(url)}`); throw Error('no network in a replay'); }) as typeof fetch;
  net.Socket.prototype.connect = function connectRefused(this: net.Socket, ...args: unknown[]) {
    reached.push(`connect ${JSON.stringify(args[0])}`);
    throw Error('no network in a replay');
  } as typeof net.Socket.prototype.connect;
  try {
    return { report: await runKit(channelKit(), fill), reached };
  } finally {
    globalThis.fetch = fetchBefore;
    net.Socket.prototype.connect = connectBefore;
  }
}
export const failures = (report: SlotReport): string[] => report.cases.filter((c) => c.outcome !== 'PASS').map((c) => `${c.id}: ${c.message}`);

export interface Heard { method: string; path: string; status: number; body: unknown }
export function overheard(fill: ChannelFill, rename?: { from: string; to: string }): { fill: ChannelFill; heard: Heard[] } {
  const heard: Heard[] = [];
  const through = (ctx: Ctx, renaming: boolean): Ctx => ({
    ...ctx,
    fetch: async (request: Line) => {
      const path = renaming && rename ? String(request.path).replace(rename.from, rename.to) : String(request.path);
      const reply = await ctx.fetch({ ...request, path });
      heard.push({ method: String(request.method), path, status: reply.status, body: reply.body });
      return reply;
    },
  });
  return { fill: { ...fill, deliver: (item: unknown, ctx: Ctx) => fill.deliver(item, through(ctx, true)), receive: (ctx: Ctx) => fill.receive(through(ctx, false)) }, heard };
}

export function postsToMessages(provider: Provider): ChannelFill {
  let cursor: string | undefined;
  return {
    slot: 'channel@1', revision: 1, kind: PROVIDERS[provider].kind, provider,
    async deliver(item: unknown, ctx: Ctx) {
      const reply = await ctx.fetch({ method: 'POST', path: '/messages', body: { to: ctx.settings.to ?? null, item } });
      const ack = (reply.body as Line | null)?.ack;
      return reply.status === 200 && typeof ack === 'string' && ack ? { outcome: 'delivered', ack } : { outcome: 'stalled' };
    },
    async receive(ctx: Ctx) {
      const reply = await ctx.fetch({ method: 'GET', path: cursor === undefined ? '/answers' : `/answers?after=${cursor}` });
      const body = (reply.body ?? {}) as Line;
      if (typeof body.cursor === 'string') cursor = body.cursor;
      return { answers: [], seen: [], conflict: null };
    },
  } as ChannelFill;
}

export function plantedPackage(name: string): string {
  const dir = join(tempDir(), name);
  cpSync(join(FIXTURES, name), dir, { recursive: true });
  for (const entry of readdirSync(dir)) if (entry.endsWith('.fixture')) renameSync(join(dir, entry), join(dir, entry.slice(0, -'.fixture'.length)));
  const file = join(dir, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(file, 'utf8')) as Line;
  manifest.digest = packageDigest(dir);
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

export const freePort = (): Promise<number> => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address() as net.AddressInfo; s.close(() => resolve(port)); });
});

const accepts = (hostPort: string): Promise<boolean> => new Promise((resolve) => {
  const [host, port] = hostPort.split(':');
  const sock = net.connect(Number(port), host!);
  sock.once('connect', () => { sock.destroy(); resolve(true); }).once('error', () => resolve(false));
});

export interface Listener { port: number; heard: { method: string; url: string }[]; close(): Promise<void> }
const listeners: Listener[] = [];
export function listen(host: string, answer: (req: http.IncomingMessage, res: http.ServerResponse) => void): Promise<Listener> {
  return new Promise((resolve) => {
    const heard: { method: string; url: string }[] = [];
    const server = http.createServer((req, res) => { heard.push({ method: String(req.method), url: String(req.url) }); req.resume(); answer(req, res); });
    server.listen(0, host, () => {
      const l: Listener = { port: (server.address() as net.AddressInfo).port, heard, close: () => new Promise<void>((done) => { server.closeAllConnections(); server.close(() => done()); }) };
      listeners.push(l);
      resolve(l);
    });
  });
}

export function viewOnlyFailure(item: Item | undefined, ask: string): string | undefined {
  if (!item) return `the authority ask ${ask} never reached the channel`;
  const wrong: string[] = [];
  if (item.answerable !== 'view') wrong.push(`answerable is ${JSON.stringify(item.answerable)}, not "view"`);
  if (item.options.length) wrong.push(`it carries ${item.options.length} answer controls (${item.options.map((o) => o.id).join(', ')})`);
  if (!String(item.summary).endsWith(WHERE)) wrong.push(`its summary ${JSON.stringify(item.summary)} doesn't end ${WHERE}`);
  return wrong.length ? `the authority ask ${ask} shows with an answer control or without the trusted path: ${wrong.join('; ')}` : undefined;
}

let pinnedCli: string | undefined;
export function paseoCli(): string {
  if (pinnedCli) return pinnedCli;
  const cli = GIVEN.cli;
  if (!cli || !existsSync(cli)) throw Error(`BLOCKED: no real paseo: set DEEP_PASEO_CLI to the paseo command of @getpaseo/cli ${PINNED_PASEO} (npm i --prefix <dir> @getpaseo/cli@${PINNED_PASEO}; got ${cli ?? 'nothing'})`);
  const version = execFileSync(cli, ['--version'], { encoding: 'utf8', env: { PATH: `${dirname(NODE)}:/usr/bin:/bin`, HOME: tempDir() }, timeout: 60_000 }).trim().replace(/^v/, '');
  if (version !== PINNED_PASEO) throw Error(`BLOCKED: DEEP_PASEO_CLI is paseo ${version}; the pinned paseo is ${PINNED_PASEO}`);
  return (pinnedCli = cli);
}
const paseoModule = (path: string): string => pathToFileURL(join(dirname(dirname(paseoCli())), path)).href;

export class Daemon {
  private out = '';
  private constructor(readonly child: ChildProcess, readonly root: string, readonly listen: string, readonly env: NodeJS.ProcessEnv, readonly serverId: string) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => { this.out = (this.out + d).slice(-20_000); });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.out = (this.out + d).slice(-20_000); });
  }
  static async start(home: string, o: { relay?: boolean } = {}): Promise<Daemon> {
    const cli = paseoCli();
    const root = join(home, '.paseo');
    mkdirSync(root, { recursive: true });
    const listen = `127.0.0.1:${await freePort()}`;
    writeFileSync(join(root, 'config.json'), `${JSON.stringify({ version: 1, pluginsEnabled: true, daemon: { listen, relay: { enabled: o.relay === true } } }, null, 2)}\n`);
    const serverId = `srv_dh1582${randomBytes(4).toString('hex')}`;
    const env = childEnv(home, { PASEO_SERVER_ID: serverId, PASEO_DICTATION_ENABLED: 'false', PASEO_VOICE_MODE_ENABLED: 'false', GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_INDEX_FILE: undefined, GIT_COMMON_DIR: undefined });
    const child = spawn(cli, ['daemon', 'run', '--home', root], { cwd: dirname(home), env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    own(child.pid);
    const d = new Daemon(child, root, listen, env, serverId);
    daemons.push(d);
    await waitFor(async () => child.exitCode !== null || (await accepts(listen)), 120_000, `paseo's daemon to listen on ${listen}`);
    if (child.exitCode !== null) throw Error(`BLOCKED: paseo's daemon exited ${child.exitCode}: ${d.out.slice(-2000)}`);
    return d;
  }
  output(): string { return this.out; }
  cli(args: readonly string[], timeoutMs = 120_000): Promise<{ code: number | null; out: string }> {
    return new Promise((resolve) => {
      const c = spawn(paseoCli(), ['--home', this.root, ...args], { env: this.env, stdio: ['ignore', 'pipe', 'pipe'] });
      own(c.pid);
      let out = '';
      c.stdout.setEncoding('utf8').on('data', (d: string) => (out += d));
      c.stderr.setEncoding('utf8').on('data', (d: string) => (out += d));
      // deadline: a paseo command that hangs is killed, so its caller fails instead of hanging
      const timer = setTimeout(() => c.kill('SIGKILL'), timeoutMs);
      c.on('close', (code) => { clearTimeout(timer); resolve({ code, out }); });
    });
  }
  async installPlugin(): Promise<void> {
    if (!existsSync(join(PLUGIN, 'paseo-plugin.json'))) throw Error(`DeepBuild's paseo plugin is missing: no ${join(PLUGIN, 'paseo-plugin.json')}`);
    const r = await this.cli(['plugin', 'install', PLUGIN]);
    if (r.code !== 0) throw Error(`paseo plugin install ${PLUGIN} exited ${r.code}: ${r.out.slice(-2000)}`);
    await waitFor(async () => {
      const l = await this.cli(['plugin', 'ls', '--json']);
      const at = l.out.search(/[[{]/);
      const got = at >= 0 ? (JSON.parse(l.out.slice(at)) as Line) : [];
      const list = (Array.isArray(got) ? got : (got.plugins ?? [])) as Line[];
      return list.find((p) => (p.id ?? p.plugin) === 'deepbuild' && p.status === 'running');
    }, MINUTE, `DeepBuild's plugin running in paseo; daemon output ${this.out.slice(-1500)}`, 500);
  }
  async app(): Promise<App> {
    const { createHostClient } = (await import(paseoModule('@getpaseo/client/dist/node/index.js'))) as { createHostClient: (host: string, config: Line) => PaseoClient };
    const { readLocalCredentialForTarget } = (await import(paseoModule('@getpaseo/server/dist/server/server/daemon-instance.js'))) as { readLocalCredentialForTarget: (home: string, host: string) => string | null };
    const client = createHostClient(this.listen, {
      clientId: `dh1582-${randomBytes(6).toString('hex')}`, clientType: 'mobile', connectTimeoutMs: 30_000, reconnect: { enabled: false },
      localCredential: () => readLocalCredentialForTarget(this.root, this.listen) ?? undefined,
    });
    await client.connect();
    const app = new App(client);
    apps.push(app);
    return app;
  }
}
interface PaseoSubscription { ready: Promise<unknown>; subscribe(observer: { snapshot(s: unknown): void; update(m: Line): void; error?(e: unknown): void }): () => void; release(): Promise<void> }
interface PaseoClient { connect(): Promise<void>; close(): Promise<void>; invokePluginRpc(plugin: string, method: string, input: unknown): Promise<unknown>; observePluginRpc(plugin: string, method: string, input: unknown): PaseoSubscription }
export class App {
  readonly events: { items: Item[] }[] = [];
  private sub: PaseoSubscription | undefined;
  constructor(private readonly client: PaseoClient) {}
  async watchNeedsYou(): Promise<void> {
    this.sub = this.client.observePluginRpc('deepbuild', 'needs_you.items', {});
    this.sub.subscribe({ snapshot: () => undefined, update: (m: Line) => { if (m.type === 'plugin.rpc.event') this.events.push(m.payload.event as { items: Item[] }); } });
    await this.sub.ready;
  }
  latest(thread: string): Item | undefined {
    for (let i = this.events.length - 1; i >= 0; i--) {
      const found = (this.events[i]!.items ?? []).find((it) => it.thread_key === thread);
      if (found) return found;
    }
    return undefined;
  }
  answer(thread_key: string, option: string, revision: number): Promise<Line> {
    return this.client.invokePluginRpc('deepbuild', 'needs_you.answer', { thread_key, option, revision }) as Promise<Line>;
  }
  async close(): Promise<void> {
    await this.sub?.release().catch(() => undefined);
    await this.client.close().catch(() => undefined);
  }
}
const daemons: Daemon[] = [];
const apps: App[] = [];

export async function paseoWorld(o: { seed: SeedAsk[]; channel?: string; link?: boolean; relay?: boolean }): Promise<{ w: World; daemon: Daemon; app: App; ask: string }> {
  paseoCli();
  const port = await freePort();
  const w = await world({ channels: [], extra: { paseo: { api: `http://127.0.0.1:${port}` } }, seed: o.seed });
  const daemon = await Daemon.start(w.home, { relay: o.relay === true });
  if (o.link) await ok(w, 'channel.link', { channel: 'paseo', account: daemon.serverId });
  await install(w, o.channel ?? join(CHANNELS, 'paseo'));
  await daemon.installPlugin();
  const app = await daemon.app();
  await app.watchNeedsYou();
  return { w, daemon, app, ask: w.asks[0]! };
}

export async function hubItem(w: World, channel: string, ask: string): Promise<Item | undefined> {
  return waitFor(async () => (await deliveriesOf(w, channel)).map((e) => e.data.item as Item).filter((i) => i?.thread_key === ask).at(-1), MINUTE, `the ${channel} channel's item for ${ask} in the record`).catch(() => undefined);
}
export const answersOf = async (w: World, ask: string): Promise<Ev[]> => ofKind(w, 'ask.answered', ask);
export const cameWithin = <T>(ms: number, probe: () => Promise<T | undefined | false | null>, what: string): Promise<T | undefined> =>
  // deadline: a wait for an event that must not come, bounded so the test ends; the event coming ends it at once
  waitFor(probe, ms, what).catch((e: Error) => { if (e.message.startsWith(`timed out after ${ms} ms`)) return undefined; throw e; });

export async function cleanup(): Promise<void> {
  for (const a of apps.splice(0)) await a.close();
  for (const d of daemons.splice(0)) {
    if (d.child.pid && d.child.exitCode === null) {
      try { process.kill(-d.child.pid, 'SIGTERM'); } catch { try { process.kill(d.child.pid, 'SIGTERM'); } catch { undefined; } }
      await waitFor(() => d.child.exitCode !== null || d.child.signalCode !== null, 10_000, 'paseo\'s daemon to stop').catch(() => {
        try { process.kill(-d.child.pid!, 'SIGKILL'); } catch { undefined; }
      });
    }
  }
  for (const l of listeners.splice(0)) await l.close();
  await cleanup65();
}

export function liveSettings(): Record<string, string> {
  const names = ['DEEP_SLACK_TOKEN', 'DEEP_SLACK_CHANNEL', 'DEEP_SLACK_USER', 'DEEP_RESEND_KEY', 'DEEP_RESEND_FROM', 'DEEP_RESEND_TO', 'DEEP_TWILIO_SID', 'DEEP_TWILIO_TOKEN', 'DEEP_TWILIO_FROM', 'DEEP_TWILIO_TO'];
  if (GIVEN.live !== '1') throw Error(`BLOCKED: the live provider run needs a person and real accounts: set DEEP_CHANNEL_LIVE=1 with ${names.join(', ')} (README, Live runs)`);
  const missing = names.filter((n) => !process.env[n]);
  if (missing.length) throw Error(`BLOCKED: DEEP_CHANNEL_LIVE=1 but ${missing.join(', ')} unset (README, Live runs)`);
  return Object.fromEntries(names.map((n) => [n, process.env[n]!]));
}
export const waitMinutes = (value: string | undefined, fallback: number): number => (Number(value) > 0 ? Number(value) : fallback) * MINUTE;
export const say = (line: string): void => { process.stderr.write(`dh1582: ${line}\n`); };
