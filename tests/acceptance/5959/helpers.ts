import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { GAME, PROBE, gameOf, layoutProbe, type Offsets } from '../5904/game.ts';
import { RATE, RULES, SIZE, flicksOfFrame, type Obj, type Piece } from './fixtures.ts';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 3_600_000;
export const AC = {
  1: 'AC1 #5959.babcd1b1', 2: 'AC2 #5959.7a442a2f', 3: 'AC3 #5959.a03ebe6f', 4: 'AC4 #5959.80dc1a32', 5: 'AC5 #5959.09a2f7c0', 6: 'AC6 #5959.39e0daa9',
} as const;
export const PLANTED = { ignoresAutoplay: 'web_ignores_autoplay', everyPiece: 'web_autoplay_every_piece', notMuted: 'web_autoplay_not_muted' } as const;

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const places: [string, string][] = [[realpathSync(tmpdir()), '<tmp>'], [tmpdir(), '<tmp>'], [REPO, '<checkout>'], [homedir(), '~']];
const redact = (s: string): string => places.reduce((said, [path, word]) => said.replaceAll(path.replace(/\/+$/, ''), word), s);
export const show = (v: unknown, n = 800): string => redact((JSON.stringify(v) ?? 'undefined').slice(0, n));
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
const blocked = (why: string): never => expect.fail(`BLOCKED: ${redact(why)}; this is not a pass`);

export function none(failures: readonly string[], what: string): void {
  expect(failures, what).toEqual([]);
}
export function failsNaming(failures: readonly string[], named: string, what: string): void {
  expect(failures.some((f) => f.includes(named)), `${what}: the criterion's judgement fails it, naming "${named}"; its failures: ${show(failures)}`).toBe(true);
}
export const once = <T>(make: () => T): (() => T) => { let made: { value: T } | undefined; return () => (made ??= { value: make() }).value; };

const folders: string[] = [];
const closers: (() => Promise<unknown>)[] = [];
function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-5959-${tag}-`)));
  folders.push(dir);
  return dir;
}
const gone = (child: ChildProcess): boolean => child.exitCode !== null || child.signalCode !== null;
async function stopped(child: ChildProcess, grace: number): Promise<void> {
  for (const until = Date.now() + grace; !gone(child) && Date.now() < until;) await sleep(50);
  if (gone(child) || !child.pid) return;
  try { process.kill(-child.pid, 'SIGKILL'); } catch { return; }
  for (const until = Date.now() + 5_000; !gone(child) && Date.now() < until;) await sleep(50);
}
afterAll(async () => {
  for (const close of closers.splice(0).reverse()) await close().catch(() => undefined);
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}, TIMEOUT);

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const TOOLCHAIN = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
const showBin = once((): string => {
  const args = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
  const env = { ...process.env, PATH: `${TOOLCHAIN}:${process.env['PATH'] ?? ''}`, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const run = spawnSync('cargo', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  expect(run.status, `cargo ${args.join(' ')}: ${redact(run.error?.message ?? (run.stderr ?? '').split('\n').filter((l) => /error/.test(l)).slice(0, 12).join('\n'))}`).toBe(0);
  const bin = join(tempDir('bin'), 'deep-show');
  copyFileSync(join(TARGET, 'debug', 'deep-show'), bin);
  return bin;
});

const SESSION = { id: 'sess-5959', thread: 'thread-5959', name: 'Test agent: the opened page', process: { pid: 4100, start: 1_000 } };
const PROCESSES = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
function runShow(doc: string, files: Map<string, Buffer>, calls: Obj[], what: string, planted?: string): { replies: Obj[]; stored: (sha: string) => Buffer } {
  const evidence = tempDir('evidence');
  const path = (sha: string): string => join(evidence, sha.slice(0, 2), sha.slice(2));
  for (const [sha, bytes] of files) { mkdirSync(dirname(path(sha)), { recursive: true }); writeFileSync(path(sha), bytes); }
  const scenario = {
    evidence, sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: SESSION.process } }, processes: PROCESSES,
    panels: { main: { rect: [0, 0, ...SIZE] } }, docs: { [doc]: { panel: 'main' } }, ...(planted ? { planted } : {}), calls,
  };
  const run = spawnSync(showBin(), ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const answer = JSON.parse((run.stdout ?? '').split('\n').find((l) => l !== '') ?? 'null') as Obj | null;
  expect(answer?.['ok'], `${what}: deep-show run takes the scenario${planted ? `, planted ${planted}` : ''}: ${show(answer)} ${redact((run.stderr ?? '').slice(-600))}`).toBe(true);
  return { replies: answer!['replies'] as Obj[], stored: (sha) => readFileSync(path(sha)) };
}
function asked(piece: Piece, call: Obj, planted?: string): { reply: Obj; stored: (sha: string) => Buffer } {
  const { document, files, name } = piece;
  const present = { call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: document['id'], document, include: ['issues'] };
  const { replies, stored } = runShow(document['id'], files, [present, { ...call, doc: document['id'] }], name, planted);
  const errors = ((replies[0]!['issues'] ?? []) as Obj[]).filter((i) => i['severity'] === 'error');
  expect([replies[0]!['outcome'], errors], `${name} is presented with no error: ${show(replies[0], 2000)}`).toEqual(['presented', []]);
  return { reply: replies[1]!, stored };
}

const served = once(() => tempDir('served'));
const bundles = new Map<string, string>();
export function exported(piece: Piece, planted?: string): string {
  const key = `${piece.name} ${planted ?? 'as shipped'}`;
  if (bundles.has(key)) return bundles.get(key)!;
  const out = join(served(), `bundle-${bundles.size}`);
  const { reply } = asked(piece, { call: 'export', out, video: { codec: 'web' }, track: [] }, planted);
  expect(reply['outcome'], `${piece.name} exports to the web player: ${show(reply, 2000)}`).toBe('exported');
  bundles.set(key, out);
  return out;
}

export function appHashes(piece: Piece, track: Obj[], steps: number): string[] {
  const { reply } = asked(piece, { call: 'logic', steps, track });
  const rows = (reply['steps'] ?? []) as Obj[];
  expect(rows.length, `the app runs ${steps} steps of ${piece.name}: ${show(reply)}`).toBe(steps);
  return rows.map((row) => String(row['hash'][RULES]));
}

export interface Span { from: number; frames: number }
export function appMix(piece: Piece, spans: Span[]): Float32Array[] {
  const segments = spans.map((s) => ({ from: flicksOfFrame(s.from), to: flicksOfFrame(s.from + s.frames), write: true }));
  const { document, files, name } = piece;
  const { replies, stored } = runShow(document['id'], files, [{ call: 'media_mix', doc: document, segments }], `the app's mix of ${name}`);
  const mixed = (replies[0]!['mix']?.['segments'] ?? []) as Obj[];
  expect([replies[0]!['mix']?.['sample_rate'], mixed.length], `the app mixes ${name}: ${show(replies[0])}`).toEqual([RATE, spans.length]);
  return mixed.map((segment, i) => {
    const wav = stored(String(segment['wav']));
    return floats(wav.subarray(wav.length - spans[i]!.frames * 2 * 4));
  });
}
export const floats = (bytes: Buffer): Float32Array => Float32Array.from({ length: bytes.length >> 2 }, (_, i) => bytes.readFloatLE(4 * i));

export const shellGame = once((): Piece => {
  const { document, files, items } = layoutProbe();
  const { replies } = runShow(PROBE, files, [
    { call: 'deep_show', session: SESSION.id, doc: PROBE, document, include: ['issues'] },
    { call: 'deep_query', session: SESSION.id, doc: PROBE, what: 'logic', items, steps: [] },
  ], 'the shell game\'s layout probe');
  const offsets = (id: string): Offsets => (region, name) => {
    const entry = ((replies[1]?.['logic']?.[id]?.['region_map']?.['entries'] ?? []) as Obj[]).find((e) => e['region'] === region && e['name'] === name);
    expect(entry, `${id}'s region map has ${region} ${name}: ${show(replies[1])}`).toBeDefined();
    return Number(entry!['offset']);
  };
  const game = gameOf(Object.fromEntries(items.map((id) => [id, offsets(id)])));
  expect(game.document['id']).toBe(GAME.doc);
  return { name: 'the shell@1 game', document: game.document, files: game.files };
});

const web = once(async () => {
  const root = served();
  const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png' };
  const server: Server = createServer((ask, answer) => {
    const file = resolve(root, decodeURIComponent((ask.url ?? '/').split('?')[0]!).replace(/^\/+/, ''));
    if (!file.startsWith(root + sep) || !existsSync(file)) { answer.writeHead(404).end(); return; }
    answer.writeHead(200, { 'content-type': types[file.slice(file.lastIndexOf('.'))] ?? 'application/octet-stream', 'cache-control': file.endsWith('index.html') ? 'no-cache' : 'max-age=31536000' });
    answer.end(readFileSync(file));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  closers.push(() => new Promise((done) => { server.closeAllConnections(); server.close(done); }));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

type Params = Record<string, unknown>;
class Protocol {
  private n = 0;
  private readonly pending = new Map<number, { done: (r: Params) => void; fail: (e: Error) => void }>();
  private constructor(private readonly ws: WebSocket) {
    ws.addEventListener('message', (event) => {
      const m = JSON.parse(String(event.data)) as { id?: number; result?: Params; error?: { message: string } };
      const waiting = m.id === undefined ? undefined : this.pending.get(m.id);
      if (m.id !== undefined) this.pending.delete(m.id);
      if (m.error) waiting?.fail(Error(m.error.message)); else waiting?.done(m.result ?? {});
    });
  }
  static async connect(url: string): Promise<Protocol> {
    const ws = new WebSocket(url);
    await new Promise<void>((done, fail) => { ws.addEventListener('open', () => done()); ws.addEventListener('error', () => fail(Error(`no DevTools connection at ${url}`))); });
    return new Protocol(ws);
  }
  send(method: string, params: Params = {}, session = '', ms = 120_000): Promise<Params> {
    const id = ++this.n;
    return new Promise((done, fail) => {
      const late = setTimeout(() => { this.pending.delete(id); fail(Error(`${method}: no answer within ${ms} ms`)); }, ms);
      this.pending.set(id, { done: (r) => { clearTimeout(late); done(r); }, fail: (e) => { clearTimeout(late); fail(e); } });
      this.ws.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
  }
  close(): void { this.ws.close(); }
}

const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const chrome = once(async (): Promise<Protocol> => {
  if (!existsSync(CHROME)) blocked(`no Google Chrome at ${CHROME}; the player plays in headless Chrome with WebGPU`);
  const profile = tempDir('chrome');
  const child = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain', '--password-store=basic',
    '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio',
    `--user-data-dir=${profile}`, 'about:blank',
  ], { detached: true, stdio: 'ignore' });
  closers.push(() => stopped(child, 5_000));
  const portFile = join(profile, 'DevToolsActivePort');
  const until = Date.now() + 180_000;
  while (!existsSync(portFile) || readFileSync(portFile, 'utf8').split('\n').length < 2) {
    if (Date.now() > until || gone(child)) blocked(`${CHROME} opened no DevTools port within 180 s`);
    await sleep(100);
  }
  const [port, path] = readFileSync(portFile, 'utf8').split('\n');
  const cdp = await Protocol.connect(`ws://127.0.0.1:${port!.trim()}${path!.trim()}`);
  closers.push(async () => { await cdp.send('Browser.close', {}, '', 5_000).catch(() => undefined); cdp.close(); });
  return cdp;
});

const WATCH = `(() => {
  const s = window.__deep5959 = { still: null };
  window.addEventListener('ready', (event) => {
    const player = event.target;
    const read = () => ({ paused: player.paused, currentTime: player.currentTime });
    setTimeout(() => { const first = read(); setTimeout(() => { s.still = [first, read()]; }, 2000); }, 0);
  }, true);
})();`;
const HELD_CLOCK = `(() => {
  const painted = window.requestAnimationFrame.bind(window);
  const clock = { now: 0, queue: new Map(), next: 1 };
  performance.now = () => clock.now;
  window.requestAnimationFrame = (f) => { clock.queue.set(clock.next, f); return clock.next++; };
  window.cancelAnimationFrame = (id) => { clock.queue.delete(id); };
  window.__deep5959.frames = async (n) => {
    for (let i = 1; i <= n; i++) {
      clock.now = (i * 1000) / 60;
      const due = [...clock.queue.values()];
      clock.queue.clear();
      for (const f of due) f(clock.now);
      await new Promise((next) => setTimeout(next, 0));
    }
    for (let i = 0; i < 3; i++) await new Promise((next) => painted(next));
  };
})();`;

export interface Clock { paused: boolean; currentTime: number }
export interface Read extends Clock { step: number; hash: string | null; entries: Obj[]; shell: Obj | null; mix: Float32Array | null }
const KEYS: Record<string, [string, number]> = { KeyA: ['a', 65], KeyD: ['d', 68], ArrowDown: ['ArrowDown', 40] };

export class Page {
  private constructor(private readonly cdp: Protocol, private readonly session: string, private readonly target: string) {}

  static async open(folder: string, fragment: string, held: boolean): Promise<Page> {
    const cdp = await chrome();
    const { browserContextId } = await cdp.send('Target.createBrowserContext');
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId }) as { targetId: string };
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
    const page = new Page(cdp, sessionId, targetId);
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: SIZE[0], height: SIZE[1], deviceScaleFactor: 1, mobile: false }, sessionId);
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: held ? `${WATCH}${HELD_CLOCK}` : WATCH }, sessionId);
    await cdp.send('Page.navigate', { url: `${await web()}/${basename(folder)}/index.html${fragment}` }, sessionId);
    await page.ready();
    return page;
  }
  private async ready(): Promise<void> {
    const ready = (): Promise<boolean> => this.evaluate<boolean>(`document.querySelector('deep-player')?.ready === true`).catch(() => false);
    for (const until = Date.now() + 240_000; Date.now() < until && !(await ready());) await sleep(50);
    if (await ready()) return;
    const adapter = await this.evaluate<boolean>('(async () => !!(await navigator.gpu?.requestAdapter()))()').catch(() => false);
    if (!adapter) blocked(`Chrome at ${CHROME} offers no WebGPU adapter`);
    expect.fail(`the player is ready within 240 s; the page says ${show(await this.evaluate<string>('document.body.innerText').catch(() => ''))}`);
  }
  private async evaluate<T>(expression: string): Promise<T> {
    const r = await this.cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, this.session);
    const thrown = r['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (thrown) throw Error(`a script in the page threw: ${thrown.exception?.description ?? thrown.text ?? ''}`);
    return (r['result'] as { value: T }).value;
  }
  async read(ask: Obj = {}): Promise<Read> {
    const { clock, probe } = await this.evaluate<{ clock: Clock; probe: Obj }>(`(async () => {
      const p = document.querySelector('deep-player');
      const clock = { paused: p.paused, currentTime: p.currentTime };
      return JSON.parse(JSON.stringify({ clock, probe: await p.probe(${JSON.stringify(ask)}) }));
    })()`);
    expect(probe['stopped'] ?? null, 'the piece plays without stopping').toBeNull();
    const mix = probe['mix']?.['f32le'] as string | undefined;
    return { ...clock, step: probe['step'], hash: probe['step_hash']?.[RULES] ?? null, entries: probe['entries'] ?? [], shell: probe['shell'] ?? null, mix: mix === undefined ? null : floats(Buffer.from(mix, 'base64')) };
  }
  async until(test: (read: Read) => boolean, ms = 30_000, ask: Obj = {}): Promise<Read> {
    let read = await this.read(ask);
    for (const end = Date.now() + ms; !test(read) && Date.now() < end; read = await this.read(ask)) await sleep(20);
    return read;
  }
  async key(code: string): Promise<void> {
    const [key, windowsVirtualKeyCode] = KEYS[code]!;
    for (const type of ['rawKeyDown', 'keyUp']) await this.cdp.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode }, this.session);
  }
  async click(): Promise<void> {
    const [x, y] = [SIZE[0] / 2, SIZE[1] / 2];
    for (const type of ['mousePressed', 'mouseReleased']) await this.cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }, this.session);
  }
  async pause(): Promise<void> { await this.evaluate(`document.querySelector('deep-player').pause()`); }
  async seek(step: number): Promise<Read> {
    await this.evaluate(`void (document.querySelector('deep-player').currentTime = ${step / 60})`);
    return this.read();
  }
  async twoSecondsAfterReady(): Promise<[Clock, Clock]> {
    for (const until = Date.now() + 60_000; Date.now() < until;) {
      const still = await this.evaluate<[Clock, Clock] | null>('window.__deep5959.still');
      if (still) return still;
      await sleep(50);
    }
    return expect.fail('the page reads its player 2 s after ready');
  }
  async frames(n: number): Promise<void> { await this.evaluate(`window.__deep5959.frames(${n})`); }
  async screenshot(): Promise<Buffer> {
    return Buffer.from(String((await this.cdp.send('Page.captureScreenshot', { format: 'png' }, this.session))['data']), 'base64');
  }
  async close(): Promise<void> { await this.cdp.send('Target.closeTarget', { targetId: this.target }); }
}

export async function opened<T>(folder: string, use: (page: Page) => Promise<T>, o: { fragment?: string; held?: boolean } = {}): Promise<T> {
  const page = await Page.open(folder, o.fragment ?? '', o.held ?? false);
  try { return await use(page); } finally { await page.close().catch(() => undefined); }
}
