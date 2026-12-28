import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DOC, RATES, TIMEOUT, atSeconds, blocked, criterion, entriesOf, isObject, names, none, obj, prebuild, redact, runShow, show, str, suiteOf, useTemp,
  type Entry, type JsonObject, type JsonValue,
} from './helpers.ts';

const CRITERION = "Pointer lock on the macOS backend and in the web player: a press in a look piece's view locks, the system pointer's screen position stays where it was through 200 px of recorded motion, and the recorded motion fixture played into a replica at 30, 60 and 120 fps gives one input track by hash on each; in the web player, the browser ending the lock on Esc releases it in the piece, which then writes no look entry, and with the page's Pointer Lock API removed by a test shim, a press locks nothing and 200 px of recorded motion writes no look entry; and a planted macOS backend that leaves the cursor attached to the mouse moves the system pointer and fails, naming the backend";
const AC = criterion(10, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const D = DOC(10);
const MACOS = 'input.macos';
const WEB = 'input.web';
const PLANTED = 'input_macos_cursor_attached';
const MOTIONS = Array.from({ length: 20 }, (_, k) => ({ t: atSeconds(1) + Math.round((k * atSeconds(1)) / 60), delta: [10, 0] }));
const lockCall = (backend: string): JsonObject => ({ call: 'seam_suite', seam: 'input', part: 'lock', backend, motions: MOTIONS });
const UNBLOCK: Record<string, string> = {
  no_window_server: 'run where the session has a window server (a logged-in desktop session on the Mac)',
  not_permitted: 'grant the terminal that runs the suite Accessibility access, so the test can post mouse events',
};
type Point = [number, number];
const pointOf = (v: JsonValue | undefined, what: string): Point => {
  expect(Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number'), `${what} is a screen position [x, y], got ${show(v)}`).toBe(true);
  return v as Point;
};

function macos(planted?: string): { suite: ReturnType<typeof suiteOf>; failures: string[] } {
  const [reply] = runShow({ evidence: temp(), calls: [lockCall(MACOS)] }, `the input suite's lock part on ${MACOS}${planted ? `, --planted ${planted}` : ''}`, planted);
  const code = reply!['code'];
  if (typeof code === 'string' && code in UNBLOCK) blocked(`the lock part on ${MACOS} answers ${code}: ${UNBLOCK[code]}`);
  const suite = suiteOf(reply!, `the lock part on ${MACOS}`);
  const failures: string[] = [];
  if (reply!['locked'] !== true) failures.push(`a press in the look piece's view on ${MACOS} doesn't lock the pointer: ${show(reply, 600)}`);
  const pointer = obj(reply!['pointer'], `the system pointer as ${MACOS}'s lock part read it`);
  const before = pointOf(pointer['before'], 'the pointer before the motion');
  const after = pointOf(pointer['after'], 'the pointer after the motion');
  if (before[0] !== after[0] || before[1] !== after[1]) failures.push(`the system pointer moved from (${before.join(', ')}) to (${after.join(', ')}) through 200 px of recorded motion while locked on the backend ${MACOS}`);
  return { suite, failures };
}
function oneTrack(suite: ReturnType<typeof suiteOf>, backend: string): string[] {
  const out: string[] = [];
  for (const rate of RATES) if (suite.tracks[rate]!.entries <= 0) out.push(`on ${backend} at ${rate} fps the recorded motion wrote no look entry`);
  const hashes = new Set(RATES.map((r) => suite.tracks[r]!.hash));
  if (hashes.size !== 1) out.push(`on ${backend} the recorded motion gives the track hashes ${RATES.map((r) => suite.tracks[r]!.hash).join(', ')} at 30, 60 and 120 fps, want one`);
  if (suite.status !== 'PASS') out.push(`the lock part on ${backend} is ${suite.status}: ${show(suite.failures)}`);
  return out;
}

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
const SHIM_COUNT = `(() => {
  const asked = { calls: 0, errors: 0 };
  window.__deep207 = asked;
  const request = Element.prototype.requestPointerLock;
  if (request) Element.prototype.requestPointerLock = function (...a) { asked.calls += 1; return request.apply(this, a); };
  document.addEventListener('pointerlockerror', () => { asked.errors += 1; });
})();`;
const SHIM_REMOVE = `(() => {
  window.__deep207 = { calls: 0, errors: 0, removed: true };
  delete Element.prototype.requestPointerLock;
  delete Document.prototype.exitPointerLock;
  delete Document.prototype.pointerLockElement;
})();`;
type Params = Record<string, unknown>;
const started: { child: ChildProcess; dir?: string }[] = [];
afterEach(async () => {
  for (const s of started.splice(0)) {
    if (s.child.pid && s.child.exitCode === null && s.child.signalCode === null) {
      await new Promise<void>((done) => { s.child.once('exit', () => done()); try { process.kill(-s.child.pid!, 'SIGKILL'); } catch { s.child.kill('SIGKILL'); } });
    }
    if (s.dir) rmSync(s.dir, { recursive: true, force: true, maxRetries: 3 });
  }
});
async function firstLine(child: ChildProcess, from: 'stdout' | 'stderr', match: RegExp, what: string): Promise<string | null> {
  return new Promise((done) => {
    let said = '';
    // deadline: a child that never says it is ready blocks its test instead of hanging it
    const timer = setTimeout(() => done(null), 180_000);
    child[from]!.on('data', (d: Buffer) => { said += String(d); const m = said.match(match); if (m) { clearTimeout(timer); done(m[1] ?? m[0]); } });
    child.once('exit', () => { clearTimeout(timer); done(null); });
    child.once('error', () => { clearTimeout(timer); done(null); });
    void what;
  });
}
class Page {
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
}
async function openPlayer(root: string, shim: string): Promise<Page> {
  if (!existsSync(CHROME)) blocked(`no Google Chrome at ${redact(CHROME)}; the web player is played in headless Chrome. Unblock: install Google Chrome there or set CHROME_BIN`);
  const server = spawn(process.execPath, ['-e', SERVER, root], { stdio: ['ignore', 'pipe', 'inherit'], detached: true });
  started.push({ child: server });
  const port = await firstLine(server, 'stdout', /^(\d+)/m, 'the page server');
  expect(port, 'the page server listens').not.toBeNull();
  const profile = mkdtempSync(join(tmpdir(), 'deep-207-chrome-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain', '--password-store=basic', '--disable-background-networking', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', `--user-data-dir=${profile}`, 'about:blank'], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
  started.push({ child: chrome, dir: profile });
  const url = await firstLine(chrome, 'stderr', /DevTools listening on (ws:\/\/\S+)/, 'Chrome');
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
function lookDoc(): JsonObject {
  return {
    format: 1, profile: 'scene', title: '#207 look', description: 'The #207 acceptance tests\' look piece for the web player.', size: [480, 240], seed: 207, camera: 'cam',
    transport: { span: '20s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', input: '^1' } }, budget: { class: 'work_product' },
    items: {
      cam: { id: 'cam', name: 'cam', order: 'a0', kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 6], target: [0, 1, 0], fov: 50, near: 0.1, far: 500 } },
      floor: { id: 'floor', name: 'floor', order: 'a1', kind: 'plate@1', params: { grid: [1, 1], size: [200, 200] } },
    },
    controls: { moves: { kind: 'actions', class: 'document', label: 'Moves', role: 'application', actions: { north: { keys: ['KeyW'] } }, contexts: { play: ['north'] }, look: { buttons: ['primary'] } } },
  };
}
function bundle(): string {
  const evidence = temp();
  const out = join(temp(), 'bundle');
  const [shown, exported] = runShow({
    evidence, sessions: {}, processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [D]: { panel: 'main' } },
    calls: [{ call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: D, document: lookDoc(), include: ['issues'] }, { call: 'export', doc: D, out, video: { codec: 'web' }, track: [] }],
  }, 'the look piece exported to the web');
  expect(shown!['outcome'], `the look piece is presented: ${show(shown, 1500)}`).toBe('presented');
  expect(exported!['outcome'], `the look piece exports with video.codec web: ${show(exported, 1500)}`).toBe('exported');
  return out;
}
const looks = (probe: JsonObject): Entry[] => entriesOf(probe['entries'], 'probe().entries').filter((e) => isObject(e.value) && 'dx' in e.value);
async function centreOf(page: Page): Promise<Point> {
  return page.evaluate<Point>(`(() => { const r = document.querySelector('deep-player').getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; })()`);
}
async function press(page: Page, at: Point): Promise<void> {
  await page.mouse('mousePressed', at, { button: 'left', buttons: 1, clickCount: 1 });
  await page.mouse('mouseReleased', at, { button: 'left', buttons: 0, clickCount: 1 });
  await page.frames(4);
}
async function move200(page: Page, from: Point): Promise<void> {
  for (let k = 1; k <= 20; k++) { await page.mouse('mouseMoved', [from[0] + 10 * k, from[1]], { buttons: 0 }); await page.frames(1); }
  await page.frames(6);
}
const locked = (page: Page): Promise<boolean> => page.evaluate<boolean>('!!document.pointerLockElement');

describe(`${AC} pointer lock on the macOS backend and in the web player`, () => {
  it(`${AC} on the macOS backend a press in a look piece's view locks, the system pointer's screen position stays where it was through 200 px of recorded motion, and the recorded motion fixture played into a replica at 30, 60 and 120 fps gives one input track by hash`, () => {
    const { suite, failures } = macos();
    none([...failures, ...oneTrack(suite, MACOS)], `the lock part on ${MACOS}`);
  }, TIMEOUT);

  it(`${AC} in the web player the recorded motion fixture played into a replica at 30, 60 and 120 fps gives one input track by hash`, () => {
    const [reply] = runShow({ evidence: temp(), calls: [lockCall(WEB)] }, `the input suite's lock part on ${WEB}`);
    none(oneTrack(suiteOf(reply!, `the lock part on ${WEB}`), WEB), `the lock part on ${WEB}`);
  }, TIMEOUT);

  it(`${AC} in the web player, the browser ending the lock on Esc releases it in the piece, which then writes no look entry`, async () => {
    const page = await openPlayer(bundle(), SHIM_COUNT);
    const at = await centreOf(page);
    await press(page, at);
    const asked = await page.evaluate<{ calls: number; errors: number }>('window.__deep207');
    expect(asked.calls, 'a press in the look piece\'s view asks the page\'s Pointer Lock API for the lock').toBeGreaterThan(0);
    if (!(await locked(page)) && asked.errors > 0) blocked('headless Chrome here refuses the page a pointer lock (pointerlockerror). Unblock: run with a Chrome that grants pointer lock headless');
    expect(await locked(page), 'the page holds the pointer lock after the press').toBe(true);
    expect((await page.probe())['pointer_lock'] ?? null, 'the piece holds the lock (probe().pointer_lock)').not.toBeNull();
    await move200(page, at);
    const during = looks(await page.probe()).length;
    expect(during, '200 px of motion while locked writes look entries').toBeGreaterThan(0);
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await page.frames(4);
    if (await locked(page)) await page.evaluate('document.exitPointerLock()');
    await page.frames(4);
    const released = await page.probe();
    expect(released['pointer_lock'] ?? null, `after the browser ends the lock the piece holds none: ${show(released['pointer_lock'])}`).toBeNull();
    await move200(page, at);
    const after = looks(await page.probe());
    expect(after.length, `after the release 200 px of motion writes no look entry: ${after.slice(during).map((e) => show(e.value)).join(', ')}`).toBe(during);
  }, TIMEOUT);

  it(`${AC} in the web player, with the page's Pointer Lock API removed by a test shim, a press locks nothing and 200 px of recorded motion writes no look entry`, async () => {
    const page = await openPlayer(bundle(), SHIM_REMOVE);
    expect(await page.evaluate<boolean>('typeof Element.prototype.requestPointerLock === \'undefined\''), 'the shim removed the Pointer Lock API').toBe(true);
    const at = await centreOf(page);
    await press(page, at);
    const probe = await page.probe();
    expect('pointer_lock' in probe, `the player reports its pointer lock (probe().pointer_lock): ${show(Object.keys(probe))}`).toBe(true);
    expect(probe['pointer_lock'], 'a press locks nothing').toBeNull();
    await move200(page, at);
    expect(looks(await page.probe()).map((e) => show(e.value)), '200 px of recorded motion writes no look entry').toEqual([]);
    expect(str((await page.probe())['track_hash'], 'probe().track_hash').length, 'the player still plays').toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC} a planted macOS backend that leaves the cursor attached to the mouse moves the system pointer and fails, naming the backend`, () => {
    const { suite, failures } = macos(PLANTED);
    expect(failures.some((f) => f.includes('system pointer moved') && f.includes(MACOS)), `the planted backend moves the system pointer: ${show(failures)}`).toBe(true);
    expect(suite.status, 'the lock part fails on the planted backend').toBe('FAIL');
    expect(suite.failures.some((f) => names(f, MACOS)), `a failure names the backend ${MACOS}: ${show(suite.failures)}`).toBe(true);
  }, TIMEOUT);
});
