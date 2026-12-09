import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect } from 'vitest';
import { DOC, YOU_PEER, blocked, obj, redact, runShow, show, type JsonObject, type JsonValue } from './helpers.ts';

const SERVER = `
const http = require('http'), fs = require('fs'), path = require('path');
const [root] = process.argv.slice(1);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png' };
const s = http.createServer((q, r) => {
  let rel = decodeURIComponent((q.url || '/').split('?')[0]).replace(/^\\/+/, '');
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(root, rel);
  let body = null;
  if (file.startsWith(path.resolve(root) + path.sep)) { try { body = fs.readFileSync(file); } catch {} }
  if (!body) { r.statusCode = 404; r.end(); return; }
  r.setHeader('content-type', types[path.extname(file)] || 'application/octet-stream');
  r.end(body);
});
s.listen(0, '127.0.0.1', () => console.log(s.address().port));`;
const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export const SHIM_GRANTS_UNADJUSTED = `(() => {
  const asked = [];
  window.__deep302 = asked;
  const request = Element.prototype.requestPointerLock;
  Element.prototype.requestPointerLock = function (options) { asked.push(options ?? null); return request.call(this); };
})();`;
export const SHIM_LACKS_UNADJUSTED = `(() => {
  const asked = [];
  window.__deep302 = asked;
  const request = Element.prototype.requestPointerLock;
  Element.prototype.requestPointerLock = function (options) {
    asked.push(options ?? null);
    if (options && options.unadjustedMovement) return Promise.reject(new DOMException('unadjustedMovement is not supported', 'NotSupportedError'));
    return request.call(this);
  };
})();`;

type Params = Record<string, unknown>;
type Point = [number, number];
const started: { child: ChildProcess; dir?: string }[] = [];
afterEach(async () => {
  for (const s of started.splice(0)) {
    if (s.child.pid && s.child.exitCode === null && s.child.signalCode === null) {
      await new Promise<void>((done) => { s.child.once('exit', () => done()); try { process.kill(-s.child.pid!, 'SIGKILL'); } catch { s.child.kill('SIGKILL'); } });
    }
    if (s.dir) rmSync(s.dir, { recursive: true, force: true, maxRetries: 3 });
  }
});
function firstLine(child: ChildProcess, from: 'stdout' | 'stderr', match: RegExp): Promise<string | null> {
  return new Promise((done) => {
    let said = '';
    // deadline: a child that never says it is ready blocks its test instead of hanging it
    const timer = setTimeout(() => done(null), 180_000);
    child[from]!.on('data', (d: Buffer) => { said += String(d); const m = said.match(match); if (m) { clearTimeout(timer); done(m[1] ?? m[0]); } });
    child.once('exit', () => { clearTimeout(timer); done(null); });
    child.once('error', () => { clearTimeout(timer); done(null); });
  });
}

export class Page {
  private n = 0;
  private readonly pending = new Map<number, (m: { result?: Params; error?: { message: string } }) => void>();
  constructor(private readonly ws: WebSocket, private session = '') {
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data)) as { id?: number; result?: Params; error?: { message: string } };
      if (m.id !== undefined) { this.pending.get(m.id)?.(m); this.pending.delete(m.id); }
    });
  }
  send(method: string, params: Params = {}, timeoutMs = 120_000): Promise<Params> {
    const id = ++this.n;
    return new Promise((done, fail) => {
      // deadline: a DevTools call that never answers fails its test instead of hanging it
      const timer = setTimeout(() => { this.pending.delete(id); fail(Error(`${method}: no answer within ${timeoutMs} ms`)); }, timeoutMs);
      this.pending.set(id, (m) => { clearTimeout(timer); if (m.error) fail(Error(`${method}: ${m.error.message}`)); else done(m.result ?? {}); });
      this.ws.send(JSON.stringify({ id, method, params, ...(this.session ? { sessionId: this.session } : {}) }));
    });
  }
  attach(session: string): void { this.session = session; }
  async evaluate<T>(expression: string, timeoutMs = 120_000): Promise<T> {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, timeoutMs);
    if (r['exceptionDetails']) throw Error(`a script in the page threw: ${JSON.stringify(r['exceptionDetails']).slice(0, 400)}`);
    return (r['result'] as { value?: T } | undefined)?.value as T;
  }
  frames(n: number): Promise<number> { return this.evaluate<number>(`(async () => { for (let i = 0; i < ${n}; i++) await new Promise((r) => requestAnimationFrame(r)); return ${n}; })()`); }
  mouse(type: string, [x, y]: Point, more: Params = {}): Promise<Params> { return this.send('Input.dispatchMouseEvent', { type, x, y, ...more }); }
  async probe(): Promise<JsonObject> {
    return obj(await this.evaluate<JsonValue>(`(async () => JSON.parse(JSON.stringify(await document.querySelector('deep-player').probe() ?? null)))()`), 'the player\'s probe()');
  }
  centre(): Promise<Point> {
    return this.evaluate<Point>(`(() => { const r = document.querySelector('deep-player').getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; })()`);
  }
  async press(at: Point): Promise<void> {
    await this.mouse('mousePressed', at, { button: 'left', buttons: 1, clickCount: 1 });
    await this.mouse('mouseReleased', at, { button: 'left', buttons: 0, clickCount: 1 });
    await this.frames(4);
  }
  async sweep(from: Point): Promise<void> {
    for (let k = 1; k <= 20; k++) { await this.mouse('mouseMoved', [from[0] + 10 * k, from[1]], { buttons: 0 }); await this.frames(1); }
    await this.frames(6);
  }
  locked(): Promise<boolean> { return this.evaluate<boolean>('!!document.pointerLockElement'); }
  asked(): Promise<JsonValue[]> { return this.evaluate<JsonValue[]>('window.__deep302'); }
}

export async function openPlayer(root: string, shim: string): Promise<Page> {
  if (!existsSync(CHROME)) blocked(`no Google Chrome at ${redact(CHROME)}; the web player is played in headless Chrome. Unblock: install Google Chrome there or set CHROME_BIN`);
  const server = spawn(process.execPath, ['-e', SERVER, root], { stdio: ['ignore', 'pipe', 'inherit'], detached: true });
  started.push({ child: server });
  const port = await firstLine(server, 'stdout', /^(\d+)/m);
  expect(port, 'the page server listens').not.toBeNull();
  const profile = mkdtempSync(join(tmpdir(), 'deep-302-chrome-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain', '--password-store=basic', '--disable-background-networking', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', `--user-data-dir=${profile}`, 'about:blank'], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
  started.push({ child: chrome, dir: profile });
  const url = await firstLine(chrome, 'stderr', /DevTools listening on (ws:\/\/\S+)/);
  if (!url) blocked(`${redact(CHROME)} opened no DevTools port within 180 s. Unblock: run where headless Chrome starts`);
  const ws = new WebSocket(url!);
  await new Promise<void>((done, fail) => { ws.addEventListener('open', () => done()); ws.addEventListener('error', () => fail(Error('no DevTools connection'))); });
  const page = new Page(ws);
  const { targetId } = await page.send('Target.createTarget', { url: 'about:blank' }) as { targetId: string };
  const { sessionId } = await page.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
  page.attach(sessionId);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: shim });
  await page.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
  const ready = await page.evaluate<boolean>(`(async () => {
    while (document.readyState !== 'complete') await new Promise((r) => addEventListener('load', r, { once: true }));
    await customElements.whenDefined('deep-player');
    const p = document.querySelector('deep-player');
    if (!p) return false;
    if (p.ready !== true) await new Promise((r) => p.addEventListener('ready', r, { once: true }));
    return p.ready === true;
  })()`, 300_000).catch(() => false);
  if (!ready) {
    const gpu = await page.evaluate<string>(`(async () => !navigator.gpu ? 'no navigator.gpu' : (await navigator.gpu.requestAdapter()) ? '' : 'no adapter')()`).catch((e: Error) => e.message);
    if (gpu) blocked(`Chrome offers no WebGPU here (${gpu}). Unblock: run on a Mac whose Chrome gives a WebGPU adapter headless`);
  }
  expect(ready, 'the player (<deep-player>) is ready').toBe(true);
  return page;
}

const D = DOC(40);
function webLookDoc(): JsonObject {
  return {
    format: 1, profile: 'scene', title: '#302 web look', description: 'The #302 acceptance tests\' look piece for the web player.', size: [480, 240], seed: 302, camera: 'cam',
    transport: { span: '20s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', input: '^1' } }, budget: { class: 'work_product' },
    items: {
      cam: { id: 'cam', name: 'cam', order: 'a0', kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 6], target: [0, 1, 0], fov: 50, near: 0.1, far: 500 } },
      floor: { id: 'floor', name: 'floor', order: 'a1', kind: 'plate@1', params: { grid: [1, 1], size: [200, 200] } },
    },
    controls: { moves: { kind: 'actions', class: 'document', label: 'Moves', role: 'application', actions: { north: { keys: ['KeyW'] } }, contexts: { play: ['north'] }, look: { buttons: ['primary'] } } },
  };
}
export function lookBundle(evidence: string, out: string): string {
  const [shown, exported] = runShow({
    evidence, sessions: {}, processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [D]: { panel: 'main' } },
    calls: [{ call: 'deep show', peer: YOU_PEER, doc: D, document: webLookDoc(), include: ['issues'] }, { call: 'export', doc: D, out, video: { codec: 'web' }, track: [] }],
  }, 'the look piece exported to the web');
  expect(shown!['outcome'], `the look piece is presented: ${show(shown, 1500)}`).toBe('presented');
  expect(exported!['outcome'], `the look piece exports with video.codec web: ${show(exported, 1500)}`).toBe('exported');
  return out;
}
