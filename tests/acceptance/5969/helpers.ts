import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { once as heard } from 'node:events';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { GAME, PROBE, gameOf, layoutProbe, type Offsets } from '../5904/game.ts';
import { RULES, SIZE, type File, type Obj, type Piece } from './fixtures.ts';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 3_600_000;
export const AC = { 1: 'AC1 #5969.38a48f5c', 2: 'AC2 #5969.f9145d91', 3: 'AC3 #5969.a2235255' } as const;
export const PLANTED = { staysPaused: 'web_stays_paused_after_button', playsPaused: 'web_button_plays_paused' } as const;

const places: [string, string][] = [[realpathSync(tmpdir()), '<tmp>'], [tmpdir(), '<tmp>'], [REPO, '<checkout>'], [homedir(), '~']];
const redact = (s: string): string => places.reduce((said, [path, word]) => said.replaceAll(path.replace(/\/+$/, ''), word), s);
export const show = (v: unknown, n = 800): string => redact((JSON.stringify(v) ?? 'undefined').slice(0, n));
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
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-5969-${tag}-`)));
  folders.push(dir);
  return dir;
}
export function written(file: File): string {
  const path = join(tempDir('file'), file.name);
  writeFileSync(path, file.bytes);
  return path;
}
const gone = (child: ChildProcess): boolean => child.exitCode !== null || child.signalCode !== null;
async function stopped(child: ChildProcess, grace: number): Promise<void> {
  if (!gone(child)) await heard(child, 'exit', { signal: AbortSignal.timeout(grace) }).catch(() => undefined);
  if (gone(child) || !child.pid) return;
  try { process.kill(-child.pid, 'SIGKILL'); } catch { return; }
  if (!gone(child)) await heard(child, 'exit', { signal: AbortSignal.timeout(5_000) }).catch(() => undefined);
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

const SESSION = { id: 'sess-5969', thread: 'thread-5969', name: 'Test agent: the page after its save buttons', process: { pid: 4100, start: 1_000 } };
const PROCESSES = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
function runShow(doc: string, files: Map<string, Buffer>, calls: Obj[], what: string, planted?: string): Obj[] {
  const evidence = tempDir('evidence');
  for (const [sha, bytes] of files) { mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true }); writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes); }
  const scenario = {
    evidence, sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: SESSION.process } }, processes: PROCESSES,
    panels: { main: { rect: [0, 0, ...SIZE] } }, docs: { [doc]: { panel: 'main' } }, ...(planted ? { planted } : {}), calls,
  };
  const run = spawnSync(showBin(), ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const answer = JSON.parse((run.stdout ?? '').split('\n').find((l) => l !== '') ?? 'null') as Obj | null;
  expect(answer?.['ok'], `${what}: deep-show run takes the scenario${planted ? `, planted ${planted}` : ''}: ${show(answer)} ${redact((run.stderr ?? '').slice(-600))}`).toBe(true);
  return answer!['replies'] as Obj[];
}
function asked(piece: Piece, call: Obj, planted?: string): Obj {
  const { document, files, name } = piece;
  const present = { call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: document['id'], document, include: ['issues'] };
  const replies = runShow(document['id'], files, [present, { ...call, doc: document['id'] }], name, planted);
  const errors = ((replies[0]!['issues'] ?? []) as Obj[]).filter((i) => i['severity'] === 'error');
  expect([replies[0]!['outcome'], errors], `${name} is presented with no error: ${show(replies[0], 2000)}`).toEqual(['presented', []]);
  return replies[1]!;
}

const served = once(() => tempDir('served'));
const bundles = new Map<string, string>();
export function exported(piece: Piece, planted?: string): string {
  const key = `${piece.name} ${planted ?? 'as shipped'}`;
  if (bundles.has(key)) return bundles.get(key)!;
  const out = join(served(), `bundle-${bundles.size}`);
  const reply = asked(piece, { call: 'export', out, video: { codec: 'web' }, track: [] }, planted);
  expect(reply['outcome'], `${piece.name} exports to the web player: ${show(reply, 2000)}`).toBe('exported');
  bundles.set(key, out);
  return out;
}

export function appHashes(piece: Piece, track: Obj[], steps: number): string[] {
  const reply = asked(piece, { call: 'logic', steps, track });
  const rows = (reply['steps'] ?? []) as Obj[];
  expect(rows.length, `the app runs ${steps} steps of ${piece.name}: ${show(reply)}`).toBe(steps);
  return rows.map((row) => String(row['hash'][RULES]));
}

export interface ShellGame extends Piece { levelOne: Obj; levelOneDoc: string }
export const shellGame = once((): ShellGame => {
  const { document, files, items } = layoutProbe();
  const replies = runShow(PROBE, files, [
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
  const levelOneDoc = game.levels[0]!;
  const levelOne = JSON.parse(game.files.get(levelOneDoc)!.toString('utf8')) as Obj;
  return { name: 'the shell@1 game', document: game.document, files: game.files, levelOne, levelOneDoc };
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
  server.listen(0, '127.0.0.1');
  await heard(server, 'listening');
  closers.push(async () => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

type Params = Record<string, any>;
type Listener = (session: string, method: string, params: Params) => void;
class Protocol {
  private n = 0;
  private readonly pending = new Map<number, { done: (r: Params) => void; fail: (e: Error) => void }>();
  private readonly listeners = new Set<Listener>();
  private constructor(private readonly ws: WebSocket) {
    ws.addEventListener('message', (event) => {
      const m = JSON.parse(String(event.data)) as { id?: number; method?: string; params?: Params; sessionId?: string; result?: Params; error?: { message: string } };
      if (m.id === undefined) { for (const hear of [...this.listeners]) hear(m.sessionId ?? '', m.method ?? '', m.params ?? {}); return; }
      const waiting = this.pending.get(m.id);
      this.pending.delete(m.id);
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
    const late = AbortSignal.timeout(ms);
    return new Promise((done, fail) => {
      const missed = (): void => { this.pending.delete(id); fail(Error(`${method}: no answer within ${ms} ms`)); };
      late.addEventListener('abort', missed, { once: true });
      this.pending.set(id, { done: (r) => { late.removeEventListener('abort', missed); done(r); }, fail: (e) => { late.removeEventListener('abort', missed); fail(e); } });
      this.ws.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
  }
  event(session: string, method: string, ms: number, test: (p: Params) => boolean = () => true): Promise<Params | null> {
    const late = AbortSignal.timeout(ms);
    return new Promise((done) => {
      const finish = (p: Params | null): void => { this.listeners.delete(hear); late.removeEventListener('abort', missed); done(p); };
      const hear: Listener = (s, m, p) => { if (s === session && m === method && test(p)) finish(p); };
      const missed = (): void => finish(null);
      this.listeners.add(hear);
      late.addEventListener('abort', missed, { once: true });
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
    '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--mute-audio',
    `--user-data-dir=${profile}`, 'about:blank',
  ], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
  closers.push(() => stopped(child, 5_000));
  const late = AbortSignal.timeout(180_000);
  const url = await new Promise<string | null>((done) => {
    let said = '';
    const listening = (chunk: Buffer): void => {
      said += chunk.toString('utf8');
      const found = /DevTools listening on (ws:\/\/\S+)/.exec(said)?.[1];
      if (!found) return;
      child.stderr!.off('data', listening);
      child.stderr!.resume();
      done(found);
    };
    child.stderr!.on('data', listening);
    child.once('exit', () => done(null));
    late.addEventListener('abort', () => done(null), { once: true });
  });
  if (!url) return blocked(`${CHROME} opened no DevTools port within 180 s`);
  const cdp = await Protocol.connect(url);
  closers.push(async () => { await cdp.send('Browser.close', {}, '', 5_000).catch(() => undefined); cdp.close(); });
  return cdp;
});

const WATCH = `window.__deep5969 = { ready: new Promise((done) => window.addEventListener('ready', () => done(true), { capture: true, once: true })) };`;

export interface Read { paused: boolean; step: number; hash: string | null; entries: Obj[]; saves: Obj[]; shell: { step: number; focus: string | null; keys: string[] } | null }
const KEYS: Record<string, [string, number]> = { KeyA: ['a', 65], KeyD: ['d', 68], ArrowDown: ['ArrowDown', 40] };

export class Page {
  private constructor(private readonly cdp: Protocol, private readonly session: string, private readonly context: string, private readonly downloads: string) {}

  static async open(folder: string): Promise<Page> {
    const cdp = await chrome();
    const { browserContextId } = await cdp.send('Target.createBrowserContext') as { browserContextId: string };
    const downloads = tempDir('downloads');
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: downloads, browserContextId, eventsEnabled: true });
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId }) as { targetId: string };
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
    const page = new Page(cdp, sessionId, browserContextId, downloads);
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: SIZE[0], height: SIZE[1], deviceScaleFactor: 1, mobile: false }, sessionId);
    await cdp.send('Page.setInterceptFileChooserDialog', { enabled: true }, sessionId);
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH }, sessionId);
    const loaded = cdp.event(sessionId, 'Page.loadEventFired', 240_000);
    await cdp.send('Page.navigate', { url: `${await web()}/${basename(folder)}/index.html` }, sessionId);
    await loaded;
    await page.ready();
    return page;
  }
  private async ready(): Promise<void> {
    if (await this.evaluate<boolean>('window.__deep5969.ready', 240_000).catch(() => false)) return;
    const adapter = await this.evaluate<boolean>('(async () => !!(await navigator.gpu?.requestAdapter()))()').catch(() => false);
    if (!adapter) blocked(`Chrome at ${CHROME} offers no WebGPU adapter`);
    expect.fail(`the player is ready within 240 s; the page says ${show(await this.evaluate<string>('document.body.innerText').catch(() => ''))}`);
  }
  private async evaluate<T>(expression: string, ms = 120_000): Promise<T> {
    const r = await this.cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, this.session, ms);
    const thrown = r['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (thrown) throw Error(`a script in the page threw: ${thrown.exception?.description ?? thrown.text ?? ''}`);
    return (r['result'] as { value: T }).value;
  }
  async read(): Promise<Read> {
    const { paused, probe } = await this.evaluate<{ paused: boolean; probe: Obj }>(`(async () => {
      const p = document.querySelector('deep-player');
      const paused = p.paused;
      return JSON.parse(JSON.stringify({ paused, probe: await p.probe() }));
    })()`);
    expect(probe['stopped'] ?? null, 'the piece plays without stopping').toBeNull();
    const row = probe['shell']?.['steps']?.at(-1) as Obj | undefined;
    const shell = probe['shell'] ? { step: row ? Number(row['step']) + 1 : 0, focus: (row?.['focus'] ?? null) as string | null, keys: ((probe['shell']['inputs'] ?? []) as Obj[]).map((i) => String(i['key'] ?? '')) } : null;
    return { paused, step: Number(probe['step']), hash: probe['step_hash']?.[RULES] ?? null, entries: probe['entries'] ?? [], saves: probe['saves'] ?? [], shell };
  }
  private async frame(): Promise<void> {
    await this.evaluate('new Promise((done) => requestAnimationFrame(() => done(true)))', 10_000).catch(() => undefined);
  }
  async frames(n: number): Promise<void> {
    for (let i = 0; i < n; i++) await this.frame();
  }
  async until(test: (read: Read) => boolean, ms = 30_000): Promise<Read> {
    const end = Date.now() + ms;
    for (;;) {
      const read = await this.read();
      if (test(read) || Date.now() >= end) return read;
      await this.frame();
    }
  }
  async key(code: string): Promise<void> {
    const [key, windowsVirtualKeyCode] = KEYS[code]!;
    for (const type of ['rawKeyDown', 'keyUp']) await this.cdp.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode }, this.session);
  }
  async focused(): Promise<string> {
    return this.evaluate<string>(`(() => { const e = document.activeElement; return e ? e.tagName.toLowerCase() + (e.textContent && e.tagName !== 'DEEP-PLAYER' ? ' "' + e.textContent.trim().slice(0, 40) + '"' : '') : 'nothing'; })()`);
  }
  async press(button: string, file?: string): Promise<string[]> {
    const at = await this.evaluate<[number, number] | null>(`(() => {
      const b = [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === ${JSON.stringify(button)} && !e.hidden);
      if (!b) return null;
      b.scrollIntoView({ block: 'center' });
      const r = b.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    })()`);
    if (!at) return [`the page shows no button named ${button}`];
    const chooser = file ? this.cdp.event(this.session, 'Page.fileChooserOpened', 30_000) : null;
    const [x, y] = at;
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, this.session);
    for (const type of ['mousePressed', 'mouseReleased']) await this.cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }, this.session);
    if (!chooser) return [];
    const opened = await chooser;
    if (!opened) return [`a click on ${button} opens no file chooser within 30 s`];
    await this.cdp.send('DOM.setFileInputFiles', { files: [file], backendNodeId: opened['backendNodeId'] }, this.session);
    return [];
  }
  async exportSave(): Promise<string> {
    const begun = this.cdp.event('', 'Browser.downloadWillBegin', 60_000);
    const finished = this.cdp.event('', 'Browser.downloadProgress', 60_000, (p) => p['state'] === 'completed' || p['state'] === 'canceled');
    expect(await this.press('Export save'), 'a click on Export save').toEqual([]);
    const [will, end] = [await begun, await finished];
    expect([will !== null, end?.['state']], 'Export save gives the browser a file within 60 s').toEqual([true, 'completed']);
    const path = join(tempDir('save'), String(will!['suggestedFilename']));
    copyFileSync(join(this.downloads, String(will!['guid'])), path);
    return path;
  }
  async pause(): Promise<void> { await this.evaluate(`document.querySelector('deep-player').pause()`); }
  async seek(seconds: number): Promise<void> { await this.evaluate(`void (document.querySelector('deep-player').currentTime = ${seconds})`); }
  async close(): Promise<void> { await this.cdp.send('Target.disposeBrowserContext', { browserContextId: this.context }); }
}

export async function opened<T>(folder: string, use: (page: Page) => Promise<T>): Promise<T> {
  const page = await Page.open(folder);
  try { return await use(page); } finally { await page.close().catch(() => undefined); }
}
