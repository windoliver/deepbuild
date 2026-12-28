import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { expect } from 'vitest';
import { type Image, blocked, secs } from './helpers.ts';
import { decodePng } from '../464/helpers.ts';

const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const FLAGS = [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain', '--password-store=basic',
  '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb',
  '--force-device-scale-factor=1', '--window-size=1280,800',
];
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css', '.png': 'image/png' };
const DEVTOOLS_MS = 120_000;
const LOAD_MS = 120_000;
const READY_MS = 300_000;
const CALL_MS = 900_000;

function within<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, fail) => {
    // deadline: bounds a wait for an event of the browser or the page, so a hang fails naming the wait
    timer = setTimeout(() => fail(Error(`${what} within ${ms / 1000} s`)), ms);
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

async function served(folder: string): Promise<{ server: Server; origin: string }> {
  const root = resolve(folder);
  const server = createServer((request, response) => {
    const path = decodeURIComponent((request.url ?? '/').split(/[?#]/)[0]!);
    const file = resolve(root, `.${path.endsWith('/') ? `${path}index.html` : path}`);
    if (!file.startsWith(root + sep) || !existsSync(file)) return void response.writeHead(404).end();
    const body = readFileSync(file);
    const type = body.subarray(0, 4).toString('latin1') === '\0asm' ? 'application/wasm' : TYPES[extname(file)] ?? 'application/octet-stream';
    response.writeHead(200, { 'content-type': type }).end(body);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return { server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

function stop(chrome: ChildProcess): void {
  if (!chrome.pid || chrome.exitCode !== null) return;
  try { process.kill(-chrome.pid, 'SIGKILL'); } catch { chrome.kill('SIGKILL'); }
}
async function launch(profile: string): Promise<{ chrome: ChildProcess; port: string }> {
  if (!existsSync(CHROME)) blocked(`no Google Chrome at ${CHROME} (set CHROME_BIN) to open the exported page in`);
  const chrome = spawn(CHROME, [...FLAGS, `--user-data-dir=${profile}`, 'about:blank'], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
  const heard = new Promise<string>((done, fail) => {
    let said = '';
    chrome.stderr!.setEncoding('utf8');
    chrome.stderr!.on('data', (chunk: string) => {
      said = (said + chunk).slice(-20_000);
      const m = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(said);
      if (m) done(m[1]!);
    });
    chrome.once('error', (e) => fail(e));
    chrome.once('exit', (code) => fail(Error(`Chrome exited (${String(code)}) before it opened a DevTools port: ${said.slice(-800)}`)));
  });
  try {
    return { chrome, port: await within(heard, DEVTOOLS_MS, 'Chrome opened a DevTools port') };
  } catch (e) {
    stop(chrome);
    return blocked(`headless Chrome didn't start: ${(e as Error).message}`);
  }
}

interface Reply { id?: number; method?: string; params?: Record<string, unknown>; error?: { message: string }; result?: Record<string, unknown> }
class Tab {
  #calls = 0;
  #waiting = new Map<number, (r: Reply) => void>();
  #heard: ((r: Reply) => void)[] = [];
  private constructor(readonly socket: WebSocket) {
    socket.addEventListener('message', (event) => {
      const r = JSON.parse(String(event.data)) as Reply;
      if (r.id !== undefined) { this.#waiting.get(r.id)?.(r); this.#waiting.delete(r.id); } else for (const h of [...this.#heard]) h(r);
    });
  }
  static async open(port: string): Promise<Tab> {
    const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json() as { webSocketDebuggerUrl: string };
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await within(new Promise<void>((done, fail) => {
      socket.addEventListener('open', () => done());
      socket.addEventListener('error', () => fail(Error('no DevTools connection to the page')));
    }), DEVTOOLS_MS, 'DevTools connected to the page');
    return new Tab(socket);
  }
  send(method: string, params: Record<string, unknown>, ms: number): Promise<Reply> {
    const id = ++this.#calls;
    const answered = new Promise<Reply>((done) => this.#waiting.set(id, done));
    this.socket.send(JSON.stringify({ id, method, params }));
    return within(answered, ms, `DevTools answered ${method}`);
  }
  next(method: string, ms: number): Promise<Reply> {
    return within(new Promise<Reply>((done) => {
      const h = (r: Reply): void => { if (r.method === method) { this.#heard = this.#heard.filter((x) => x !== h); done(r); } };
      this.#heard.push(h);
    }), ms, `the page fired ${method}`);
  }
  async evaluate<T>(expression: string, ms = CALL_MS): Promise<T> {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, ms);
    const details = r.result?.['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    const thrown = r.error?.message ?? details?.exception?.description ?? details?.text;
    if (thrown) throw Error(`the page's script threw: ${thrown}`);
    return (r.result?.['result'] as { value?: unknown } | undefined)?.value as T;
  }
  async navigate(url: string): Promise<void> {
    await this.send('Page.enable', {}, LOAD_MS);
    const loaded = this.next('Page.loadEventFired', LOAD_MS);
    const r = await this.send('Page.navigate', { url }, LOAD_MS);
    const error = r.result?.['errorText'];
    if (typeof error === 'string' && error !== '') blocked(`Chrome didn't load ${url}: ${error}`);
    await loaded;
  }
}

const PLAYER = `const player = document.querySelector('deep-player');
  const canvas = player.querySelector('canvas') ?? player.shadowRoot?.querySelector('canvas');`;
const READY = `(async () => {
  if (document.readyState === 'loading') await new Promise((done) => document.addEventListener('DOMContentLoaded', done, { once: true }));
  await customElements.whenDefined('deep-player');
  const player = document.querySelector('deep-player');
  if (!player.ready) await new Promise((done) => player.addEventListener('ready', done, { once: true }));
  return true;
})()`;
const STATE = `(async () => ({
  adapter: !!(navigator.gpu && await navigator.gpu.requestAdapter()),
  notices: [...document.querySelectorAll('[data-deep-notice]')].map((e) => e.textContent.trim()).join('; '),
  player: !!document.querySelector('deep-player'),
}))()`;
const seekScript = (t: number): string => `(async () => {
  ${PLAYER}
  const before = (await player.probe()).frames;
  player.pause();
  player.currentTime = ${t};
  const png = canvas.toDataURL('image/png');
  const at = player.currentTime;
  const p = await player.probe();
  return { reads: [{ t: at, paused: player.paused, png }], drawn: p.frames - before, backend: String(p.backend) };
})()`;
const playScript = (from: number, frames: number, capture: readonly number[]): string => `(async () => {
  ${PLAYER}
  const before = (await player.probe()).frames;
  const raf = window.requestAnimationFrame;
  const cancel = window.cancelAnimationFrame;
  let now = performance.now();
  let queue = new Map();
  let made = 0;
  window.requestAnimationFrame = (cb) => { made += 1; queue.set(made, cb); return made; };
  window.cancelAnimationFrame = (id) => { queue.delete(id); };
  performance.now = () => now;
  const reads = [];
  try {
    player.pause();
    player.currentTime = ${from};
    player.play();
    for (let k = 1; k <= ${frames}; k += 1) {
      now += 1000 / 60;
      const due = [...queue.values()];
      queue = new Map();
      for (const cb of due) cb(now);
      if (${JSON.stringify(capture)}.includes(k)) reads.push({ frame: k, t: player.currentTime, paused: player.paused, png: canvas.toDataURL('image/png') });
    }
  } finally {
    player.pause();
    window.requestAnimationFrame = raf;
    window.cancelAnimationFrame = cancel;
    delete performance.now;
  }
  const p = await player.probe();
  return { reads, drawn: p.frames - before, backend: String(p.backend) };
})()`;

export interface Read { how: string; t: number; image: Image }
export interface Play { from: number; frames: number; capture: readonly number[] }
export interface PageReads { seeks: Read[]; plays: Read[]; failures: string[]; size: [number, number] }
interface Answer { reads: { t: number; paused: boolean; png: string; frame?: number }[]; drawn: number; backend: string }

function picture(png: string, how: string): Image {
  if (!png.startsWith('data:image/png;base64,')) expect.fail(`the page's canvas ${how} gave no PNG: ${png.slice(0, 80)}`);
  return decodePng(Buffer.from(png.slice(png.indexOf(',') + 1), 'base64'));
}

export async function readPage(bundle: string, seeks: readonly number[], play: Play): Promise<PageReads> {
  const profile = mkdtempSync(join(tmpdir(), 'deep-6229-chrome-'));
  const { server, origin } = await served(bundle);
  let chrome: ChildProcess | undefined;
  let tab: Tab | undefined;
  try {
    const browser = await launch(profile);
    chrome = browser.chrome;
    tab = await Tab.open(browser.port);
    await tab.navigate(`${origin}/index.html`);
    const ready = await tab.evaluate<boolean>(READY, READY_MS).catch(() => false);
    if (!ready) {
      const state = await tab.evaluate<{ adapter: boolean; notices: string; player: boolean }>(STATE, LOAD_MS);
      if (!state.adapter) blocked('headless Chrome offers no WebGPU adapter here, so the page can\'t play its player');
      expect.fail(`the page's player isn't ready within ${READY_MS / 1000} s (${state.player ? 'a deep-player is on the page' : 'no deep-player on the page'}); its notices: ${state.notices || 'none'}`);
    }
    const failures: string[] = [];
    const out: PageReads = { seeks: [], plays: [], failures, size: [0, 0] };
    const take = (a: Answer, label: (r: Answer['reads'][number]) => string, into: Read[], playing: boolean): void => {
      if (!/webgpu/i.test(a.backend)) blocked(`the page's player draws on ${a.backend}, not WebGPU`);
      if (a.drawn < 1) failures.push(`the page drew no frame ${label(a.reads[0]!)}`);
      for (const r of a.reads) {
        const how = label(r);
        if (playing && r.paused) failures.push(`the player was paused ${how}, not playing`);
        into.push({ how, t: r.t, image: picture(r.png, how) });
      }
    };
    for (const t of seeks) take(await tab.evaluate<Answer>(seekScript(t)), () => `after a seek to ${secs(t)}`, out.seeks, false);
    const played = await tab.evaluate<Answer>(playScript(play.from, play.frames, play.capture));
    expect(played.reads.length, `the page gave a picture at each of the play's frames ${play.capture.join(', ')}`).toBe(play.capture.length);
    take(played, (r) => `while playing (frame ${String(r.frame)} from ${secs(play.from)}, at ${secs(r.t)})`, out.plays, true);
    const sizes = new Set([...out.seeks, ...out.plays].map((r) => `${r.image.width}x${r.image.height}`));
    expect(sizes.size, `every picture of the page's canvas is one size: ${[...sizes].join(', ')}`).toBe(1);
    const first = out.seeks[0] ?? out.plays[0]!;
    out.size = [first.image.width, first.image.height];
    return out;
  } finally {
    tab?.socket.close();
    if (chrome) {
      const gone = new Promise((done) => chrome!.once('exit', done));
      stop(chrome);
      if (chrome.exitCode === null) await within(gone, 10_000, 'Chrome exited').catch(() => undefined);
    }
    server.closeAllConnections();
    server.close();
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
