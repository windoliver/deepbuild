import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect } from 'vitest';
import { blocked, entriesOf, isObject, obj, putEvidence, redact, runShow, show, str, YOU_PEER, type Entry, type JsonObject, type JsonValue, type Program } from './helpers.ts';

export function exportBundle(evidence: string, id: string, document: JsonObject, programs: Program[], track: JsonObject[], out: string, what: string): void {
  for (const p of programs) putEvidence(evidence, p.bytes);
  const sc: JsonObject = {
    evidence, sessions: {}, processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [id]: { panel: 'main' } },
    calls: [{ call: 'deep show', peer: YOU_PEER, doc: id, document, include: ['issues'] }, { call: 'export', doc: id, out, video: { codec: 'web' }, track }],
  };
  const [shown, exported] = runShow(sc, `${what} exported to the web`);
  const errors = (Array.isArray(shown!['issues']) ? shown!['issues'] : []).filter((i) => isObject(i) && i['severity'] === 'error');
  expect(shown!['outcome'], `${what} is presented: ${show(shown, 2500)}`).toBe('presented');
  expect(errors.map((i) => show(i, 400)), `${what} is presented with no error`).toEqual([]);
  expect(exported!['outcome'], `${what} exports with video.codec web: ${show(exported, 2500)}`).toBe('exported');
  expect(existsSync(join(out, 'index.html')), `${what}: the bundle has its index page`).toBe(true);
}

const SERVER = `
const http = require('http'), fs = require('fs'), path = require('path');
const [root] = process.argv.slice(1);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css', '.png': 'image/png' };
const s = http.createServer((q, r) => {
  let rel = decodeURIComponent((q.url || '/').split('?')[0].split('#')[0]).replace(/^\\/+/, '');
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(root, rel);
  let body = null;
  if (file.startsWith(path.resolve(root) + path.sep)) { try { body = fs.readFileSync(file); } catch {} }
  if (!body) { r.statusCode = 404; r.end(); return; }
  let type = types[path.extname(file)] || 'application/octet-stream';
  if (body.length >= 4 && body[0] === 0 && body[1] === 0x61 && body[2] === 0x73 && body[3] === 0x6d) type = 'application/wasm';
  r.setHeader('content-type', type);
  r.setHeader('cache-control', path.basename(file) === 'index.html' ? 'no-cache' : 'max-age=31536000');
  r.end(body);
});
s.listen(0, '127.0.0.1', () => console.log(s.address().port));`;

class Server {
  private child: ChildProcess | null = null;
  async start(root: string): Promise<string> {
    const child = spawn(process.execPath, ['-e', SERVER, root], { stdio: ['ignore', 'pipe', 'inherit'] });
    this.child = child;
    const port = await new Promise<number>((done, fail) => { child.stdout!.once('data', (d: Buffer) => done(Number(String(d).trim()))); child.once('error', fail); });
    return `http://127.0.0.1:${port}`;
  }
  async stop(): Promise<void> {
    const child = this.child;
    this.child = null;
    if (child?.pid && child.exitCode === null) await new Promise<void>((done) => { child.once('exit', () => done()); child.kill(); });
  }
}

const CHROME = process.env['CHROME_BIN'] ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((p) => existsSync(p)) ?? '/usr/bin/google-chrome';
const CHROME_ARGS = [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain',
  '--password-store=basic', '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required', ...(process.platform === 'linux' ? ['--enable-features=Vulkan'] : []),
];

type Params = Record<string, unknown>;
type Message = { id?: number; method?: string; params?: Params; result?: Params; error?: { message: string }; sessionId?: string };
class Protocol {
  private n = 0;
  private readonly pending = new Map<number, { done: (r: Params) => void; fail: (e: Error) => void }>();
  private readonly listeners: { session: string; method: string; on: (p: Params) => void }[] = [];
  private constructor(private readonly ws: WebSocket) {
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data)) as Message;
      if (m.id !== undefined) {
        const p = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) p?.fail(Error(m.error.message)); else p?.done(m.result ?? {});
      } else if (m.method) for (const l of this.listeners) if (l.session === (m.sessionId ?? '') && l.method === m.method) l.on(m.params ?? {});
    });
  }
  static async connect(url: string): Promise<Protocol> {
    const ws = new WebSocket(url);
    await new Promise<void>((done, fail) => { ws.addEventListener('open', () => done()); ws.addEventListener('error', () => fail(Error(`no DevTools connection at ${url}`))); });
    return new Protocol(ws);
  }
  send(method: string, params: Params = {}, session = '', timeoutMs = 60_000): Promise<Params> {
    const id = ++this.n;
    return new Promise((done, fail) => {
      // deadline: bounds the wait for a DevTools answer so a silent page fails instead of hanging
      const timer = setTimeout(() => { this.pending.delete(id); fail(Error(`${method}: no answer within ${timeoutMs} ms`)); }, timeoutMs);
      this.pending.set(id, { done: (r) => { clearTimeout(timer); done(r); }, fail: (e) => { clearTimeout(timer); fail(e); } });
      this.ws.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
  }
  on(session: string, method: string, on: (p: Params) => void): void { this.listeners.push({ session, method, on }); }
  close(): void { this.ws.close(); }
}

export interface SlotChange { step: number; plug?: string; gone?: true; buttons?: Record<number, number>; axes?: Record<number, number> }
export type Slot = SlotChange[];

const PAGE_FIXTURE = `(() => {
  const clock = { hz: 60, now: 0, frames: 0, queue: new Map(), next: 1, applied: -1 };
  const slots = [];
  performance.now = () => clock.now;
  window.requestAnimationFrame = (f) => { const id = clock.next++; clock.queue.set(id, f); return id; };
  window.cancelAnimationFrame = (id) => { clock.queue.delete(id); };
  const snapshot = (p, index) => ({
    id: p.id, index, connected: true, mapping: 'standard', timestamp: p.timestamp, vibrationActuator: null,
    buttons: p.buttons.map((v) => ({ pressed: v > 0, touched: v > 0, value: v })), axes: p.axes.slice(),
  });
  Object.defineProperty(Navigator.prototype, 'getGamepads', { configurable: true, value: () => slots.map((s, index) => (s.pad ? snapshot(s.pad, index) : null)) });
  const announce = (type, p, index) => window.dispatchEvent(Object.assign(new Event(type), { gamepad: { ...snapshot(p, index), connected: type === 'gamepadconnected' } }));
  const apply = (step) => {
    slots.forEach((s, index) => {
      for (const c of s.changes) {
        if (c.step > step || c.step <= clock.applied) continue;
        if (c.gone && s.pad) { const was = s.pad; s.pad = null; announce('gamepaddisconnected', was, index); }
        if (c.plug) s.pad = { id: c.plug, timestamp: clock.now, buttons: new Array(17).fill(0), axes: [0, 0, 0, 0] };
        if (s.pad) {
          for (const [i, v] of Object.entries(c.buttons || {})) s.pad.buttons[Number(i)] = v;
          for (const [i, v] of Object.entries(c.axes || {})) s.pad.axes[Number(i)] = v;
          s.pad.timestamp = clock.now;
        }
        if (c.plug) announce('gamepadconnected', s.pad, index);
      }
    });
    clock.applied = step;
  };
  window.__deep5516 = {
    plug(list, hz) {
      clock.hz = hz;
      slots.length = 0;
      for (const changes of list) slots.push({ pad: null, changes });
      apply(0);
    },
    async run(steps) {
      const frames = Math.round((steps * clock.hz) / 60);
      for (let i = 0; i < frames; i++) {
        clock.frames += 1;
        clock.now = (clock.frames * 1000) / clock.hz;
        apply(Math.floor((clock.frames * 60) / clock.hz));
        const due = [...clock.queue.values()];
        clock.queue.clear();
        for (const f of due) f(clock.now);
        await new Promise((next) => setTimeout(next, 0));
      }
      return Math.floor((clock.frames * 60) / clock.hz);
    },
  };
})();`;

export interface Probed { step: number; entries: Entry[]; hash: string; logic: JsonValue; probe: JsonObject }

export class Page {
  readonly errors: string[] = [];
  private step = 0;
  constructor(private readonly cdp: Protocol, private readonly session: string, private readonly loaded: Promise<void>) {}
  async evaluate<T>(expression: string, timeoutMs = 60_000, gesture = false): Promise<T> {
    const r = await this.cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: gesture }, this.session, timeoutMs);
    const thrown = r['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (thrown) throw Error(`a script in the page threw: ${thrown.text ?? ''} ${thrown.exception?.description ?? ''}`);
    return (r['result'] as { value?: T } | undefined)?.value as T;
  }
  async mustBeReady(what: string, ms = 300_000): Promise<void> {
    await this.loaded;
    const ready = await this.evaluate<boolean>(`(async () => {
      await customElements.whenDefined('deep-player');
      const p = document.querySelector('deep-player');
      if (!p) return false;
      if (p.ready !== true) await new Promise((done) => p.addEventListener('ready', done, { once: true }));
      return p.ready === true;
    })()`, ms).catch(() => false);
    if (!ready) {
      const gpu = await this.evaluate<string>(`(async () => !navigator.gpu ? 'no navigator.gpu' : (await navigator.gpu.requestAdapter()) ? '' : 'no adapter')()`).catch((e: Error) => e.message);
      if (gpu) blocked(`Chrome at ${redact(CHROME)} offers no WebGPU here (${gpu}); the piece plays live on WebGPU in headless Chrome. Unblock: run where Chrome gives a WebGPU adapter headless`);
    }
    expect(ready, `${what}: the player (<deep-player>) is ready within ${ms} ms; page errors ${redact(JSON.stringify(this.errors.slice(0, 5)))}`).toBe(true);
  }
  async start(slots: Slot[], hz: number): Promise<void> {
    await this.evaluate(`(() => { window.__deep5516.plug(${JSON.stringify(slots)}, ${hz}); const p = document.querySelector('deep-player'); if (p.paused) p.play(); })()`, 60_000, true);
  }
  async runTo(step: number, what: string): Promise<void> {
    const ran = await this.evaluate<number>(`window.__deep5516.run(${step - this.step})`, 1_800_000);
    expect(ran, `${what}: the page's frame callback reached step ${step}`).toBe(step);
    this.step = step;
  }
  async clickView(): Promise<void> {
    const [x, y] = await this.evaluate<[number, number]>(`(() => { const r = document.querySelector('deep-player').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await this.cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }, this.session);
  }
  async key(code: string, key: string, keyCode: number, type: 'keyDown' | 'keyUp'): Promise<void> {
    await this.cdp.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, ...(type === 'keyDown' ? { text: key } : {}) }, this.session);
  }
  async probe(what: string): Promise<Probed> {
    const probe = obj(await this.evaluate<JsonValue>(`(async () => { const v = await document.querySelector('deep-player').probe(); return JSON.parse(JSON.stringify(v ?? null)); })()`), `${what}: probe()`);
    expect(probe['stopped'] ?? null, `${what}: the piece played without stopping: ${show(probe['stopped'] ?? null, 600)}; page errors ${redact(JSON.stringify(this.errors.slice(0, 5)))}`).toBeNull();
    expect(probe['step'], `${what}: the player holds step ${this.step}`).toBe(this.step);
    const hashes = isObject(probe['step_hash']) ? probe['step_hash'] : {};
    return { step: this.step, entries: entriesOf(probe['entries'], `${what}: probe().entries`), hash: str(probe['track_hash'], `${what}: probe().track_hash`), logic: hashes['rules'] ?? null, probe };
  }
}

class Browser {
  private closed = false;
  private constructor(private readonly chrome: ChildProcess, private readonly cdp: Protocol, private readonly profile: string) {}
  static async open(): Promise<Browser> {
    if (!existsSync(CHROME)) blocked(`no Google Chrome at ${redact(CHROME)}; the web player is played in headless Chrome with WebGPU. Unblock: install Google Chrome there or set CHROME_BIN`);
    const profile = mkdtempSync(join(tmpdir(), 'deep-5516-chrome-'));
    const chrome = spawn(CHROME, [...CHROME_ARGS, `--user-data-dir=${profile}`, 'about:blank'], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
    const listening = await new Promise<string | null>((done) => {
      let said = '';
      // deadline: bounds the wait for Chrome to print its DevTools listening line; a cold start can take minutes
      const timer = setTimeout(() => done(null), 180_000);
      chrome.stderr!.on('data', (d: Buffer) => {
        said += String(d);
        const url = said.match(/DevTools listening on (ws:\/\/\S+)/)?.[1];
        if (url) { clearTimeout(timer); done(url); }
      });
      chrome.once('exit', () => { clearTimeout(timer); done(null); });
    });
    if (!listening) { await stop(chrome, profile, 0); blocked(`${redact(CHROME)} opened no DevTools port within 180 s (exit ${String(chrome.exitCode)}). Unblock: run where headless Chrome starts`); }
    try {
      return new Browser(chrome, await Protocol.connect(listening!), profile);
    } catch (e) { await stop(chrome, profile, 0); return blocked((e as Error).message); }
  }
  async page(url: string): Promise<Page> {
    const { targetId } = await this.cdp.send('Target.createTarget', { url: 'about:blank' }) as { targetId: string };
    const { sessionId } = await this.cdp.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
    let landed = (): void => undefined;
    const page = new Page(this.cdp, sessionId, new Promise<void>((done) => { landed = done; }));
    this.cdp.on(sessionId, 'Runtime.exceptionThrown', (p) => page.errors.push(JSON.stringify(p['exceptionDetails'] ?? p).slice(0, 500)));
    await this.cdp.send('Network.enable', {}, sessionId);
    await this.cdp.send('Network.setCacheDisabled', { cacheDisabled: true }, sessionId);
    await this.cdp.send('Page.enable', {}, sessionId);
    await this.cdp.send('Runtime.enable', {}, sessionId);
    await this.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }, sessionId);
    await this.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_FIXTURE }, sessionId);
    this.cdp.on(sessionId, 'Page.loadEventFired', () => landed());
    await this.cdp.send('Page.navigate', { url }, sessionId).catch(() => undefined);
    return page;
  }
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.cdp.send('Browser.close', {}, '', 5_000).catch(() => undefined);
    this.cdp.close();
    await stop(this.chrome, this.profile, 5_000);
  }
}
function ended(child: ChildProcess, ms: number): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
  return new Promise((done) => {
    // deadline: bounds the wait for the child to exit so a hung process fails the test
    const t = setTimeout(() => done(false), ms);
    child.once('exit', () => { clearTimeout(t); done(true); });
  });
}
async function stop(chrome: ChildProcess, profile: string, grace: number): Promise<void> {
  if (!(await ended(chrome, grace)) && chrome.pid) {
    try { process.kill(-chrome.pid, 'SIGKILL'); } catch { await ended(chrome, 0); }
    await ended(chrome, 5_000);
  }
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
}

export function useWeb(): { open: (root: string, what: string) => Promise<Page> } {
  const servers: Server[] = [];
  const browsers: Browser[] = [];
  afterEach(async () => {
    for (const b of browsers.splice(0)) await b.close();
    for (const s of servers.splice(0)) await s.stop();
  });
  return {
    open: async (root, what) => {
      const s = new Server();
      servers.push(s);
      const url = await s.start(root);
      const b = await Browser.open();
      browsers.push(b);
      const page = await b.page(`${url}/index.html`);
      await page.mustBeReady(what);
      return page;
    },
  };
}
