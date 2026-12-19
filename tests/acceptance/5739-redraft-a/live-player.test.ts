import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { cpus, loadavg, tmpdir } from 'node:os';
import { delimiter, dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const PIECE = join(REPO, 'demo', 'every-joule', 'piece.json');
const DEMO_BUILD = join(REPO, 'demo', 'build.mjs');
const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const RUSTUP = '/opt/homebrew/opt/rustup/bin';
const TIMEOUT = 1_800_000;

const READING = {
  document: 'f7948cacd81b21fbd9645ec0769e8a17b4d5bd768de671c05b9b2a43611e25ff',
  changedPerSecond: 4.31,
  viewport: [1440, 1042] as const,
  observeMs: 13_500,
  hashSize: [144, 95] as const,
  moves: [[0.2, 2], [2.42, 3.6], [5.1, 6.17], [8.05, 9.13], [10.2, 11.17]] as const,
};
const BASE = JSON.parse(readFileSync(join(HERE, 'base-player.json'), 'utf8')) as Kept;
const DOCUMENT = JSON.parse(readFileSync(PIECE, 'utf8')) as { size: [number, number]; controls: { predict: { label: string } } };
const DOCUMENT_SIZE = DOCUMENT.size;
const PREDICT_LABEL = DOCUMENT.controls.predict.label;

const slowFrames = (ms: number): string => `(() => {
  const ask = window.requestAnimationFrame.bind(window);
  const drop = window.cancelAnimationFrame.bind(window);
  const held = new Map();
  let n = 0;
  window.requestAnimationFrame = (cb) => { const id = ++n; held.set(id, { timer: setTimeout(() => { held.get(id).frame = ask((now) => { held.delete(id); cb(now); }); }, ${ms}) }); return id; };
  window.cancelAnimationFrame = (id) => { const h = held.get(id); if (!h) return; clearTimeout(h.timer); if (h.frame !== undefined) drop(h.frame); held.delete(id); };
})();`;
const HALF_CANVAS = `(() => {
  for (const side of ['width', 'height']) {
    const d = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, side);
    Object.defineProperty(HTMLCanvasElement.prototype, side, { configurable: true, get() { return d.get.call(this); }, set(v) { d.set.call(this, Number(v) >= 300 ? Math.floor(Number(v) / 2) : v); } });
  }
})();`;

let bundle = '';
let made = '';
let problem = '';
beforeAll(() => {
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: [...(existsSync(RUSTUP) ? [RUSTUP] : []), process.env['PATH'] ?? ''].join(delimiter), CARGO_INCREMENTAL: '0' };
  delete env['CARGO_TARGET_DIR'];
  const cargo = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (cargo.error || cargo.status !== 0) { problem = `BLOCKED: cargo build --locked --bin deep-show did not build: ${cargo.error?.message ?? String(cargo.stderr).slice(-3000)}`; return; }
  made = mkdtempSync(join(tmpdir(), 'deep-5739-'));
  const folder = join(made, 'every-joule');
  mkdirSync(folder);
  copyFileSync(PIECE, join(folder, 'piece.json'));
  const r = spawnSync(process.execPath, [DEMO_BUILD, folder], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) { problem = `node demo/build.mjs did not export the piece for the web: ${String(r.stdout).slice(-1500)} ${String(r.stderr).slice(-3000)}`; return; }
  bundle = join(folder, 'dist', 'web');
}, TIMEOUT);
afterAll(() => { if (made) rmSync(made, { recursive: true, force: true }); });

function exportedPage(): string {
  if (problem) expect.fail(problem);
  return bundle;
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css', '.png': 'image/png' };
async function serve(root: string): Promise<{ origin: string; close: () => void }> {
  const top = resolve(root);
  const server = createServer((q, r) => {
    const rel = decodeURIComponent((q.url ?? '/').split(/[?#]/)[0]!).replace(/^\/+/, '') || 'index.html';
    const file = resolve(top, rel);
    if (!file.startsWith(top + sep) || !existsSync(file) || !statSync(file).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(r);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return { origin: `http://127.0.0.1:${port}`, close: () => { server.closeAllConnections(); server.close(); } };
}

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
type Message = { id?: number; method?: string; result?: Record<string, unknown>; error?: { message: string } };
class Page {
  constructor(private readonly send: (method: string, params: Record<string, unknown>, session: string) => Promise<Record<string, unknown>>, private readonly session: string) {}
  async evaluate<T>(expression: string): Promise<T> {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, this.session);
    const thrown = r['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (thrown) throw Error(`a script in the page threw: ${thrown.text ?? ''} ${thrown.exception?.description ?? ''}`);
    return (r['result'] as { value?: T } | undefined)?.value as T;
  }
  async click([x, y]: [number, number]): Promise<void> {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, this.session);
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }, this.session);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }, this.session);
  }
  async press(key: string, keyCode: number): Promise<void> {
    await this.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: key, windowsVirtualKeyCode: keyCode }, this.session);
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: keyCode }, this.session);
  }
}
class Chrome {
  private n = 0;
  private readonly pending = new Map<number, { done: (r: Record<string, unknown>) => void; fail: (e: Error) => void }>();
  private constructor(private readonly child: ChildProcess, private readonly ws: WebSocket, private readonly profile: string) {
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data)) as Message;
      if (m.id === undefined) return;
      const p = this.pending.get(m.id);
      this.pending.delete(m.id);
      if (m.error) p?.fail(Error(m.error.message)); else p?.done(m.result ?? {});
    });
  }
  static async open(): Promise<Chrome> {
    if (!existsSync(CHROME)) expect.fail(`BLOCKED: no Google Chrome at ${CHROME}; install it there or set CHROME_BIN`);
    const profile = mkdtempSync(join(tmpdir(), 'deep-5739-chrome-'));
    const child = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain', '--password-store=basic',
      '--disable-background-networking', '--disable-component-update', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
      '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', `--user-data-dir=${profile}`, 'about:blank'], { detached: true, stdio: 'ignore' });
    const portFile = join(profile, 'DevToolsActivePort');
    const until = Date.now() + 60_000;
    while (!existsSync(portFile) || readFileSync(portFile, 'utf8').split('\n').length < 2) {
      if (Date.now() > until || child.exitCode !== null) { Chrome.stop(child, profile); expect.fail(`BLOCKED: ${CHROME} opened no DevTools port within 60 s`); }
      await sleep(100);
    }
    const [port, path] = readFileSync(portFile, 'utf8').split('\n');
    const ws = new WebSocket(`ws://127.0.0.1:${port!.trim()}${path!.trim()}`);
    await new Promise<void>((done, fail) => { ws.addEventListener('open', () => done()); ws.addEventListener('error', () => fail(Error('no DevTools connection'))); });
    return new Chrome(child, ws, profile);
  }
  private send = (method: string, params: Record<string, unknown> = {}, session = ''): Promise<Record<string, unknown>> => {
    const id = ++this.n;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => { this.pending.delete(id); fail(Error(`${method}: no answer within 120 s`)); }, 120_000);
      this.pending.set(id, { done: (r) => { clearTimeout(timer); done(r); }, fail: (e) => { clearTimeout(timer); fail(e); } });
      this.ws.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
  };
  async open(url: string, init: string): Promise<Page> {
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank' }) as { targetId: string };
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
    for (const m of ['Page.enable', 'Runtime.enable']) await this.send(m, {}, sessionId);
    await this.send('Emulation.setDeviceMetricsOverride', { width: READING.viewport[0], height: READING.viewport[1], deviceScaleFactor: 1, mobile: false }, sessionId);
    if (init) await this.send('Page.addScriptToEvaluateOnNewDocument', { source: init }, sessionId);
    await this.send('Page.navigate', { url }, sessionId);
    return new Page(this.send, sessionId);
  }
  close(): void {
    this.ws.close();
    Chrome.stop(this.child, this.profile);
  }
  private static stop(child: ChildProcess, profile: string): void {
    if (child.pid && child.exitCode === null) { try { process.kill(-child.pid, 'SIGKILL'); } catch { } }
    rmSync(profile, { recursive: true, force: true });
  }
}

async function onExportedPlayer<T>(init: string, use: (page: Page) => Promise<T>): Promise<T> {
  const site = await serve(exportedPage());
  const chrome = await Chrome.open();
  try {
    return await use(await chrome.open(`${site.origin}/index.html`, init));
  } finally {
    chrome.close();
    site.close();
  }
}

async function playerReady(page: Page): Promise<string> {
  const until = Date.now() + 180_000;
  while (Date.now() < until) {
    if (await page.evaluate<boolean>(`!!(document.querySelector('deep-player') && document.querySelector('deep-player').ready === true)`).catch(() => false)) return '';
    await sleep(200);
  }
  return `the exported player at ${await page.evaluate<string>('location.pathname').catch(() => '?')} was not ready within 180 s`;
}

const webgpuMissing = (page: Page): Promise<string> => page.evaluate<string>(`(async () => {
  if (!navigator.gpu) return 'the page has no navigator.gpu';
  if (!(await navigator.gpu.requestAdapter())) return 'the page gets no WebGPU adapter';
  if (location.pathname !== '/index.html') return 'the index page opened ' + location.pathname + ', not the player';
  return '';
})()`);

async function pressPlay(page: Page): Promise<string> {
  const at = await page.evaluate<[number, number] | null>(`(() => {
    const b = [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'Play');
    if (!b) return null;
    b.scrollIntoView({ block: 'nearest' });
    const r = b.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  })()`);
  if (!at) return 'the exported page shows no Play button';
  await page.click(at);
  return '';
}

interface Sample { wall: number; t: number; hash: number; flat: boolean }
interface Capture { missing: string; samples: Sample[]; errors: string[]; load: number; cpus: number }
interface Move { from: number; to: number; observed: number; changes: number; seconds: number }
type Verdict = 'faster' | 'not faster' | 'INCONCLUSIVE' | 'INVALID';
interface Judged { verdict: Verdict; perSecond: number; moves: Move[]; why: string }

const CAPTURE = `(() => {
  const host = document.querySelector('deep-player');
  const canvases = [...host.querySelectorAll('canvas'), ...(host.shadowRoot ? host.shadowRoot.querySelectorAll('canvas') : [])];
  const source = canvases.sort((a, b) => b.width * b.height - a.width * a.height)[0];
  if (!source) return 'the player shows no canvas';
  if (typeof MediaStreamTrackProcessor !== 'function') return 'the page has no MediaStreamTrackProcessor to read the canvas stream';
  const track = source.captureStream(60).getVideoTracks()[0];
  if (!track) return 'the canvas stream has no video track';
  const reader = new MediaStreamTrackProcessor({ track }).readable.getReader();
  const small = document.createElement('canvas');
  small.width = ${READING.hashSize[0]};
  small.height = ${READING.hashSize[1]};
  const ctx = small.getContext('2d', { willReadFrequently: true });
  const samples = [];
  const errors = [];
  const state = { samples, errors, done: false };
  window.__liveCapture = state;
  setTimeout(() => { state.done = true; reader.cancel().catch(() => {}); track.stop(); }, ${READING.observeMs});
  (async () => {
    while (!state.done) {
      const r = await reader.read().catch((e) => { if (!state.done && errors.length < 5) errors.push(String(e && e.message || e)); return { done: true }; });
      if (r.done) break;
      const frame = r.value;
      try {
        if (!state.done) {
          ctx.clearRect(0, 0, small.width, small.height);
          ctx.drawImage(frame, 0, 0, small.width, small.height);
          const d = ctx.getImageData(0, 0, small.width, small.height).data;
          let h = 0x811c9dc5;
          let flat = true;
          for (let i = 0; i < d.length; i++) {
            h = Math.imul(h ^ d[i], 0x01000193);
            if (flat && d[i] !== d[i & 3]) flat = false;
          }
          samples.push([performance.now(), host.currentTime, h >>> 0, flat]);
        }
      } catch (e) {
        if (errors.length < 5) errors.push(String(e && e.message || e));
      } finally {
        frame.close();
      }
    }
  })();
  return '';
})()`;

async function captureLive(init: string): Promise<Capture> {
  return onExportedPlayer(init, async (page) => {
    const notReady = await playerReady(page);
    if (notReady) return { missing: notReady, samples: [], errors: [], load: loadavg()[0]!, cpus: cpus().length };
    const missing = await webgpuMissing(page);
    if (missing) return { missing, samples: [], errors: [], load: loadavg()[0]!, cpus: cpus().length };
    const noCanvas = await page.evaluate<string>(CAPTURE);
    const noPlay = noCanvas || await pressPlay(page);
    if (noPlay) return { missing: noPlay, samples: [], errors: [], load: loadavg()[0]!, cpus: cpus().length };
    await sleep(READING.observeMs + 500);
    while (!(await page.evaluate<boolean>('window.__liveCapture.done'))) await sleep(200);
    const got = await page.evaluate<{ samples: [number, number, number, boolean][]; errors: string[] }>('({ samples: window.__liveCapture.samples, errors: window.__liveCapture.errors })');
    return { missing: '', samples: got.samples.map(([wall, t, hash, flat]) => ({ wall, t, hash, flat })), errors: got.errors, load: loadavg()[0]!, cpus: cpus().length };
  });
}

function judgeLive(c: Capture): Judged {
  const invalid = (why: string): Judged => ({ verdict: 'INVALID', perSecond: 0, moves: [], why });
  if (c.missing) return invalid(c.missing);
  if (c.errors.length) return invalid(`the canvas capture failed: ${c.errors.join('; ')}`);
  if (c.samples.length < 2) return invalid(`the canvas capture took ${c.samples.length} samples`);
  if (c.samples.every((s) => s.flat)) return invalid('every captured picture is one flat color');
  const frames = c.samples.filter((s, i) => i === 0 || s.hash !== c.samples[i - 1]!.hash);
  const moves = READING.moves.map(([from, to]) => {
    const inside = frames.filter((f) => f.t >= from && f.t <= to);
    return { from, to, observed: inside.length, changes: Math.max(0, inside.length - 1), seconds: inside.length > 1 ? (inside[inside.length - 1]!.wall - inside[0]!.wall) / 1000 : 0 };
  });
  const changes = moves.reduce((a, m) => a + m.changes, 0);
  const seconds = moves.reduce((a, m) => a + m.seconds, 0);
  if (changes === 0 || seconds <= 0) return { verdict: 'INVALID', perSecond: 0, moves, why: 'no picture changed inside the five moves' };
  const perSecond = changes / seconds;
  if (perSecond > READING.changedPerSecond) return { verdict: 'faster', perSecond, moves, why: '' };
  if (c.load > c.cpus) return { verdict: 'INCONCLUSIVE', perSecond, moves, why: `the one-minute load ${c.load.toFixed(1)} is above the ${c.cpus} CPUs` };
  return { verdict: 'not faster', perSecond, moves, why: '' };
}

const readingLine = (what: string, j: Judged, c: Capture): string =>
  `${what}: ${j.verdict}, ${j.perSecond.toFixed(2)} changed pictures a second inside the five moves (the issue's reading ${READING.changedPerSecond}); ` +
  `moves ${j.moves.map((m) => `${m.from}-${m.to} s: ${m.changes} changes in ${m.seconds.toFixed(3)} s`).join(', ')}; ` +
  `${c.samples.length} samples; one-minute load ${c.load.toFixed(1)} on ${c.cpus} CPUs${j.why ? `; ${j.why}` : ''}`;

interface Seen { t: number; canvas: [number, number]; camera: Json; tree: string[][]; text: string }
interface Kept { seen: Seen[]; pace: number; entries: number; missing: string }

const SEEN = `(async () => {
  const host = document.querySelector('deep-player');
  const canvases = [...host.querySelectorAll('canvas'), ...(host.shadowRoot ? host.shadowRoot.querySelectorAll('canvas') : [])];
  const canvas = canvases.sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const p = await host.probe();
  const tree = [...host.querySelectorAll('section[role="document"] [data-deep-id]')].map((e) => ['data-deep-id', 'role', 'aria-roledescription', 'aria-label', 'aria-description'].map((k) => e.getAttribute(k) ?? ''));
  return JSON.parse(JSON.stringify({ t: host.currentTime, canvas: canvas ? [canvas.width, canvas.height] : [0, 0], camera: p.camera ?? null, tree, text: host.innerText.replace(/\\s+/g, ' ').trim() }));
})()`;
const MOVE_TIMES = [1.1, 3, 5.6, 8.6, 10.7];
const PACE_MS = 10_000;

async function keptOn(init: string): Promise<Kept> {
  return onExportedPlayer(init, async (page) => {
    const notReady = await playerReady(page);
    if (notReady) return { seen: [], pace: 0, entries: 0, missing: notReady };
    const missing = await webgpuMissing(page);
    if (missing) return { seen: [], pace: 0, entries: 0, missing };
    const seen: Seen[] = [];
    for (const t of MOVE_TIMES) {
      await page.evaluate(`void (document.querySelector('deep-player').currentTime = ${t})`);
      await sleep(1_500);
      seen.push(await page.evaluate<Seen>(SEEN));
    }
    await page.evaluate(`void (document.querySelector('deep-player').currentTime = 0)`);
    await sleep(500);
    const before = await page.evaluate<number>(`(async () => ((await document.querySelector('deep-player').probe()).entries ?? []).length)()`);
    await page.evaluate(`(() => {
      const host = document.querySelector('deep-player');
      const marks = [];
      window.__pace = marks;
      const start = performance.now();
      const id = setInterval(() => { const now = performance.now(); if (now - start > ${PACE_MS}) { clearInterval(id); return; } marks.push([now, host.currentTime]); }, 50);
    })()`);
    const noPlay = await pressPlay(page);
    if (noPlay) return { seen, pace: 0, entries: 0, missing: noPlay };
    await sleep(PACE_MS / 2);
    const choice = await page.evaluate<boolean>(`(() => { const s = [...document.querySelectorAll('deep-player label')].find((l) => l.textContent.startsWith(${JSON.stringify(PREDICT_LABEL)}))?.querySelector('select'); if (!s) return false; s.focus(); return document.activeElement === s; })()`);
    if (choice) await page.press('ArrowDown', 40);
    await sleep(PACE_MS / 2 + 1_000);
    const marks = await page.evaluate<[number, number][]>('window.__pace');
    const turns = marks.filter((m, i) => i > 0 && m[1] !== marks[i - 1]![1] && marks[i - 1]![1] > 0);
    const pace = turns.length > 1 ? (turns[turns.length - 1]![1] - turns[0]![1]) / ((turns[turns.length - 1]![0] - turns[0]![0]) / 1000) : 0;
    const after = await page.evaluate<number>(`(async () => ((await document.querySelector('deep-player').probe()).entries ?? []).length)()`);
    return { seen, pace, entries: after - before, missing: choice ? '' : `the exported page has no choice labelled ${PREDICT_LABEL}` };
  });
}

function nearlyEqual(a: Json, b: Json): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-4 * Math.max(1, Math.abs(b));
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => nearlyEqual(v, b[i]!));
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const ka = Object.keys(a).sort();
    return JSON.stringify(ka) === JSON.stringify(Object.keys(b).sort()) && ka.every((k) => nearlyEqual(a[k]!, b[k]!));
  }
  return a === b;
}

function keptFailures(k: Kept, base: Kept, size: readonly [number, number]): string[] {
  if (k.missing) return [k.missing];
  const f: string[] = [];
  if (k.seen.length !== base.seen.length) f.push(`the player was read at ${k.seen.length} of ${base.seen.length} times`);
  k.seen.forEach((s, i) => {
    const b = base.seen[i];
    if (!b) return;
    if (Math.abs(s.t - b.t) > 1e-9) f.push(`at ${b.t} s the playhead reads ${s.t}`);
    if (s.canvas[0] !== size[0] || s.canvas[1] !== size[1]) f.push(`at ${b.t} s the canvas is ${s.canvas.join(' x ')} pixels, not the document's ${size.join(' x ')}`);
    if (s.camera === null) f.push(`at ${b.t} s the probe reports no camera`);
    else if (!nearlyEqual(s.camera, b.camera)) f.push(`at ${b.t} s the probe's camera is ${JSON.stringify(s.camera)}, not ${JSON.stringify(b.camera)}`);
    if (JSON.stringify(s.tree) !== JSON.stringify(b.tree)) f.push(`at ${b.t} s the accessible tree is ${JSON.stringify(s.tree).slice(0, 1500)}, not ${JSON.stringify(b.tree).slice(0, 1500)}`);
    if (s.text !== b.text) f.push(`at ${b.t} s the page's text is ${JSON.stringify(s.text)}, not ${JSON.stringify(b.text)}`);
  });
  if (Math.abs(k.pace - 1) > 0.1) f.push(`while playing the playhead advanced ${k.pace.toFixed(3)} s a second of wall time, not 1`);
  if (k.entries < 1) f.push(`a trusted key on a choice while playing added ${k.entries} entries to the probe's input entries`);
  return f;
}

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

describe('#5739 the live exported 3D energy book changes pictures faster during camera moves and keeps what it shows', () => {
  it('the exported player of the issue\'s document changes pictures more than 4.31 times a second inside the five camera moves in headless Chrome with WebGPU at 1440 x 1042', async () => {
    expect(sha256(readFileSync(PIECE)), 'demo/every-joule/piece.json is the document the issue\'s reading names').toBe(READING.document);
    const c = await captureLive('');
    const j = judgeLive(c);
    const line = readingLine('#5739 live reading', j, c);
    console.log(line);
    if (j.verdict === 'INCONCLUSIVE') expect.fail(`INCONCLUSIVE: ${line}`);
    expect(j.verdict, line).toBe('faster');
  }, TIMEOUT);

  it('a planted page whose frames arrive about three times a second is judged not faster by the same judge', async () => {
    const c = await captureLive(slowFrames(333));
    const j = judgeLive(c);
    const line = readingLine('#5739 planted three-frames-a-second reading', j, c);
    console.log(line);
    expect(['not faster', 'INCONCLUSIVE'], line).toContain(j.verdict);
  }, TIMEOUT);

  it('with frames slowed to about four a second the exported player keeps the canvas size, accessible text, probe camera and real-time pace at times inside the moves, and records a trusted input made while playing', async () => {
    const k = await keptOn(slowFrames(250));
    console.log(`#5739 kept: ${JSON.stringify(k)}`);
    expect(keptFailures(k, BASE, DOCUMENT_SIZE)).toEqual([]);
  }, TIMEOUT);

  it('a planted page that draws the canvas at half size is rejected by the same judge', async () => {
    const k = await keptOn(slowFrames(250) + HALF_CANVAS);
    const f = keptFailures(k, BASE, DOCUMENT_SIZE);
    console.log(`#5739 planted half canvas: ${JSON.stringify(f).slice(0, 3000)}`);
    expect(f.some((x) => /canvas is \d+ x \d+ pixels/.test(x)), JSON.stringify(f).slice(0, 3000)).toBe(true);
  }, TIMEOUT);
});
