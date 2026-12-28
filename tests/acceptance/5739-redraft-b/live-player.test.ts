import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { cpus, loadavg, tmpdir } from 'node:os';
import { delimiter, dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Sample = [wallMs: number, playhead: number, hash: number];
interface Move { from: number; to: number; observed: number; changes: number; seconds: number }
interface Reading { problem: string; moves: Move[]; rate: number; playheadEnd: number; load: number; cpus: number }
type Verdict = 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'INVALID';
interface Still { t: number; canvas: [number, number]; text: string; tree: string[][]; camera: { position: number[]; target: number[] } | null }
interface Kept { problem: string; stills: Still[]; pace: number; entries: string[] }
interface Pose { position: number[]; target: number[] }

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const PIECE = join(REPO, 'demo', 'every-joule', 'piece.json');
const PIECE_SHA256 = 'f7948cacd81b21fbd9645ec0769e8a17b4d5bd768de671c05b9b2a43611e25ff';
const DOCUMENT = JSON.parse(readFileSync(PIECE, 'utf8')) as {
  size: [number, number]; camera: string; card: { title: string; hint: string }; controls: Record<string, { label: string }>;
  items: Record<string, { params: { target: number[]; orbit: { azimuth: number; elevation: number; distance: number } } }>;
};
const PIECE_SIZE = DOCUMENT.size;
const PIECE_CAMERA = DOCUMENT.camera;
const DOCUMENT_CAMERA_POSE = ((): Pose => {
  const { target, orbit } = DOCUMENT.items[PIECE_CAMERA]!.params;
  const [az, el] = [orbit.azimuth * Math.PI / 180, orbit.elevation * Math.PI / 180];
  return { target, position: [target[0]! + orbit.distance * Math.cos(el) * Math.sin(az), target[1]! + orbit.distance * Math.sin(el), target[2]! + orbit.distance * Math.cos(el) * Math.cos(az)] };
})();
const READOUT = /Book\s+·\s+Height\s+-?\d+\.\d\s+J\s+·\s+Motion\s+-?\d+\.\d\s+J\s+·\s+Heat\s+-?\d+\.\d\s+J/;
const DOC = '01JB5739D00000000000000001';
const VIEWPORT = { width: 1440, height: 1042 };
const OBSERVED_MS = 13_500;
const MOVES: readonly (readonly [number, number])[] = [[0.2, 2], [2.42, 3.6], [5.1, 6.17], [8.05, 9.13], [10.2, 11.17]];
const ISSUE_RATE = 4.31;
const PACE_TOLERANCE = 0.05;
const CAMERA_TOLERANCE = 1e-6;
const STILL_TIMES = [1.1, 3, 5.6, 8.6, 10.7];
const CLICK = { after: 2.1, x: 456, y: 278, control: 't_grav' };
const TIMEOUT = 1_800_000;
const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHROME_ARGS = [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain',
  '--password-store=basic', '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
];
const FRAMES_HELD_TO_THREE_A_SECOND = `(() => {
  const frame = window.requestAnimationFrame.bind(window);
  const held = new Map();
  let n = 0;
  window.requestAnimationFrame = (call) => { const id = ++n; held.set(id, setTimeout(() => { if (held.delete(id)) frame(call); }, 330)); return id; };
  window.cancelAnimationFrame = (id) => { clearTimeout(held.get(id)); held.delete(id); };
})()`;
const CANVAS_AT_HALF_SIZE = `(() => {
  for (const side of ['width', 'height']) {
    const own = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, side);
    Object.defineProperty(HTMLCanvasElement.prototype, side, { configurable: true, get() { return own.get.call(this); }, set(v) { own.set.call(this, Math.floor(Number(v) / 2)); } });
  }
})()`;
const PLAYER_CANVAS = `[...document.querySelector('deep-player').querySelectorAll('canvas')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0]`;
const PLAY_BUTTON = `(() => { const b = [...document.querySelectorAll('button')].find((e) => (e.textContent || '').trim() === 'Play'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`;
const CAPTURE_PICTURES = `(async () => {
  const player = document.querySelector('deep-player');
  const canvas = ${PLAYER_CANVAS};
  if (!canvas) return { problem: 'the player shows no canvas', samples: [] };
  if (typeof MediaStreamTrackProcessor !== 'function') return { problem: 'this Chrome has no MediaStreamTrackProcessor to read the canvas stream', samples: [] };
  const small = new OffscreenCanvas(144, 95);
  const g = small.getContext('2d', { willReadFrequently: true });
  const waitUntil = performance.now() + 10000;
  while (player.paused && performance.now() < waitUntil) await new Promise((go) => setTimeout(go, 5));
  if (player.paused) return { problem: 'pressing Play did not start the player within 10 s', samples: [] };
  const track = canvas.captureStream(60).getVideoTracks()[0];
  const reader = new MediaStreamTrackProcessor({ track }).readable.getReader();
  const start = performance.now();
  const over = new Promise((go) => setTimeout(() => go({ done: true, value: null }), ${OBSERVED_MS}));
  const samples = [];
  for (;;) {
    const { done, value: frame } = await Promise.race([reader.read(), over]);
    if (done) break;
    const now = performance.now();
    g.clearRect(0, 0, 144, 95);
    g.drawImage(frame, 0, 0, 144, 95);
    frame.close();
    const px = g.getImageData(0, 0, 144, 95).data;
    let h = 2166136261;
    for (let i = 0; i < px.length; i++) h = Math.imul(h ^ px[i], 16777619);
    samples.push([now - start, player.currentTime, h >>> 0]);
  }
  track.stop();
  return { problem: '', samples };
})()`;
const stillAt = (t: number): string => `(async () => {
  const player = document.querySelector('deep-player');
  player.pause();
  player.currentTime = ${t};
  await new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)));
  await new Promise((go) => setTimeout(go, 300));
  const canvas = ${PLAYER_CANVAS};
  const probe = JSON.parse(JSON.stringify(await player.probe()));
  return {
    t: player.currentTime,
    canvas: canvas ? [canvas.width, canvas.height] : [0, 0],
    text: document.body.innerText,
    tree: [...document.querySelectorAll('[data-deep-id]')].map((e) => [e.getAttribute('data-deep-id'), e.getAttribute('role'), e.getAttribute('aria-label'), e.getAttribute('aria-description')].map((v) => v ?? '')),
    camera: probe && probe.camera ? { position: probe.camera.position, target: probe.camera.target } : null,
  };
})()`;
const CLOCK_WHEN_PLAYING = `(async () => {
  const player = document.querySelector('deep-player');
  const waitUntil = performance.now() + 10000;
  while (player.paused && performance.now() < waitUntil) await new Promise((go) => setTimeout(go, 5));
  return [performance.now(), player.currentTime, player.paused];
})()`;
const clockOnceAt = (t: number): string => `(async () => {
  const player = document.querySelector('deep-player');
  const waitUntil = performance.now() + 30000;
  while (player.currentTime < ${t} && !player.paused && performance.now() < waitUntil) await new Promise((go) => setTimeout(go, 2));
  return [performance.now(), player.currentTime, player.paused];
})()`;
const ENTRIES = `(async () => JSON.parse(JSON.stringify((await document.querySelector('deep-player').probe()).entries || [])).map((e) => String(e.control)))()`;

const sleep = (ms: number): Promise<void> => new Promise((go) => setTimeout(go, ms));
const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
const brief = (v: unknown, n = 2000): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

class Browser {
  private n = 0;
  private readonly waiting = new Map<number, { done: (r: Record<string, unknown>) => void; fail: (e: Error) => void }>();
  private constructor(private readonly child: ChildProcess, private readonly socket: WebSocket, private readonly profile: string) {
    socket.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data)) as { id?: number; result?: Record<string, unknown>; error?: { message: string } };
      const w = m.id === undefined ? undefined : this.waiting.get(m.id);
      if (!w) return;
      this.waiting.delete(m.id!);
      if (m.error) w.fail(Error(m.error.message)); else w.done(m.result ?? {});
    });
  }
  static async start(): Promise<Browser> {
    if (!existsSync(CHROME)) expect.fail(`BLOCKED: no Google Chrome at ${CHROME}; set CHROME_BIN`);
    const profile = mkdtempSync(join(tmpdir(), 'deep-5739-chrome-'));
    const child = spawn(CHROME, [...CHROME_ARGS, `--user-data-dir=${profile}`, 'about:blank'], { detached: true, stdio: 'ignore' });
    const portFile = join(profile, 'DevToolsActivePort');
    const until = Date.now() + 60_000;
    while (!existsSync(portFile) || readFileSync(portFile, 'utf8').split('\n').length < 2) {
      if (Date.now() > until || child.exitCode !== null) { stopChrome(child, profile); expect.fail(`BLOCKED: ${CHROME} opened no DevTools port within 60 s`); }
      await sleep(100);
    }
    const [port, path] = readFileSync(portFile, 'utf8').split('\n');
    const socket = new WebSocket(`ws://127.0.0.1:${port!.trim()}${path!.trim()}`);
    await new Promise<void>((done, fail) => { socket.addEventListener('open', () => done()); socket.addEventListener('error', () => fail(Error('no DevTools connection'))); });
    return new Browser(child, socket, profile);
  }
  send(method: string, params: Record<string, unknown> = {}, session = '', timeoutMs = 60_000): Promise<Record<string, unknown>> {
    const id = ++this.n;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => { this.waiting.delete(id); fail(Error(`${method}: no answer within ${timeoutMs} ms`)); }, timeoutMs);
      this.waiting.set(id, { done: (r) => { clearTimeout(timer); done(r); }, fail: (e) => { clearTimeout(timer); fail(e); } });
      this.socket.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
  }
  async open(url: string, before: string): Promise<Page> {
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank' }) as { targetId: string };
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
    for (const m of ['Page.enable', 'Runtime.enable']) await this.send(m, {}, sessionId);
    await this.send('Emulation.setDeviceMetricsOverride', { ...VIEWPORT, deviceScaleFactor: 1, mobile: false }, sessionId);
    if (before) await this.send('Page.addScriptToEvaluateOnNewDocument', { source: before }, sessionId);
    await this.send('Page.navigate', { url }, sessionId);
    return new Page(this, sessionId);
  }
  async close(): Promise<void> {
    await this.send('Browser.close', {}, '', 5_000).catch(() => undefined);
    this.socket.close();
    stopChrome(this.child, this.profile);
  }
}
function stopChrome(child: ChildProcess, profile: string): void {
  if (child.pid && child.exitCode === null) { try { process.kill(-child.pid, 'SIGKILL'); } catch { } }
  rmSync(profile, { recursive: true, force: true });
}
class Page {
  constructor(private readonly browser: Browser, private readonly session: string) {}
  async evaluate<T>(expression: string, timeoutMs = 60_000): Promise<T> {
    const r = await this.browser.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, this.session, timeoutMs);
    const thrown = r['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (thrown) throw Error(`a script in the page threw: ${thrown.text ?? ''} ${thrown.exception?.description ?? ''}`);
    return (r['result'] as { value?: T } | undefined)?.value as T;
  }
  async click(x: number, y: number): Promise<void> {
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await this.browser.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1, pointerType: 'mouse' }, this.session);
    }
  }
  async webgpuProblem(): Promise<string> {
    return this.evaluate<string>(`(async () => !navigator.gpu ? 'the page has no navigator.gpu' : (await navigator.gpu.requestAdapter()) ? '' : 'WebGPU gives no adapter')()`);
  }
  async ready(): Promise<boolean> {
    const until = Date.now() + 120_000;
    while (Date.now() < until) {
      if (await this.evaluate<boolean>(`!!(document.querySelector('deep-player') && document.querySelector('deep-player').ready === true)`).catch(() => false)) return true;
      await sleep(200);
    }
    return false;
  }
  async pressPlay(): Promise<string> {
    const at = await this.evaluate<[number, number] | null>(PLAY_BUTTON);
    if (!at) return 'the page shows no Play button';
    await this.click(at[0], at[1]);
    return '';
  }
  async clickPiecePixel(x: number, y: number): Promise<void> {
    const box = await this.evaluate<[number, number, number, number]>(`(() => { const r = (${PLAYER_CANVAS}).getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
    const k = Math.min(box[2] / PIECE_SIZE[0], box[3] / PIECE_SIZE[1]);
    await this.click(box[0] + (box[2] - PIECE_SIZE[0] * k) / 2 + x * k, box[1] + (box[3] - PIECE_SIZE[1] * k) / 2 + y * k);
  }
}

function serve(root: string): Promise<{ origin: string; server: Server }> {
  const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css', '.png': 'image/png' };
  const server = createServer((q, r) => {
    const rel = decodeURIComponent((q.url ?? '/').split('?')[0]!.split('#')[0]!).replace(/^\/+/, '') || 'index.html';
    const file = resolve(root, rel);
    if (!file.startsWith(resolve(root) + sep) || !existsSync(file)) { r.statusCode = 404; r.end(); return; }
    r.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream');
    r.end(readFileSync(file));
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done({ origin: `http://127.0.0.1:${(server.address() as { port: number }).port}`, server })));
}
async function onPlayer<T>(bundle: string, before: string, use: (page: Page) => Promise<T>): Promise<T> {
  const { origin, server } = await serve(bundle);
  const browser = await Browser.start();
  try {
    return await use(await browser.open(`${origin}/index.html`, before));
  } finally {
    await browser.close();
    await new Promise((done) => server.close(done));
  }
}

let exported = { bundle: '', problem: 'beforeAll did not run' };
let folder = '';
beforeAll(() => {
  const piece = readFileSync(PIECE);
  if (sha256(piece) !== PIECE_SHA256) { exported = { bundle: '', problem: `demo/every-joule/piece.json is ${sha256(piece)}, not the document ${PIECE_SHA256} the issue's reading names` }; return; }
  const env = { ...process.env, PATH: ['/opt/homebrew/opt/rustup/bin', process.env['PATH'] ?? ''].join(delimiter) };
  const built = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (built.status !== 0) { exported = { bundle: '', problem: `cargo build --locked --bin deep-show failed: ${built.error?.message ?? ''} ${(built.stderr ?? '').slice(-3000)}` }; return; }
  const show = join(process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'), 'debug', 'deep-show');
  folder = mkdtempSync(join(tmpdir(), 'deep-5739-'));
  const bundle = join(folder, 'bundle');
  const scenario = {
    evidence: folder,
    sessions: { 'sess-5739': { thread: 'thread-5739', name: 'Agent: every joule', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: { p1: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'p1' } },
    calls: [
      { call: 'deep_show', session: 'sess-5739', doc: DOC, document: JSON.parse(piece.toString('utf8')) as Json, include: ['issues'] },
      { call: 'export', doc: DOC, out: bundle, video: { codec: 'web' } },
    ],
  };
  const r = spawnSync(show, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  const line = String(r.stdout ?? '').split('\n').filter(Boolean).pop() ?? '';
  let answer: { ok?: boolean; replies?: { outcome?: string }[] } = {};
  try { answer = JSON.parse(line) as typeof answer; } catch { }
  const outcome = answer.replies?.[1]?.outcome;
  exported = r.status === 0 && answer.ok === true && outcome === 'exported' && existsSync(join(bundle, 'index.html'))
    ? { bundle, problem: '' }
    : { bundle: '', problem: `deep-show's web export of the document did not export (exit ${String(r.status)}): ${line.slice(0, 2000)} ${String(r.stderr ?? '').slice(-2000)}` };
}, 2 * TIMEOUT);
afterAll(() => { if (folder) rmSync(folder, { recursive: true, force: true }); });
function exportedBundle(): string {
  expect(exported.problem, 'the checkout\'s deep-show exports demo/every-joule/piece.json as a web player').toBe('');
  return exported.bundle;
}

function movesOf(samples: readonly Sample[]): Move[] {
  const pictures = samples.filter((s, i) => i === 0 || s[2] !== samples[i - 1]![2]);
  return MOVES.map(([from, to]) => {
    const inside = pictures.filter((p) => p[1] >= from && p[1] <= to);
    const n = inside.length;
    return { from, to, observed: n, changes: Math.max(0, n - 1), seconds: n > 1 ? (inside[n - 1]![0] - inside[0]![0]) / 1000 : 0 };
  });
}
async function liveReading(bundle: string, before: string): Promise<Reading> {
  const reading = (problem: string, samples: readonly Sample[]): Reading => {
    const moves = movesOf(samples);
    const seconds = moves.reduce((a, m) => a + m.seconds, 0);
    return { problem, moves, rate: seconds > 0 ? moves.reduce((a, m) => a + m.changes, 0) / seconds : 0, playheadEnd: samples.at(-1)?.[1] ?? 0, load: loadavg()[0]!, cpus: cpus().length };
  };
  return onPlayer(bundle, before, async (page) => {
    const gpu = await page.webgpuProblem().catch((e: Error) => e.message);
    if (gpu) return reading(`no WebGPU in headless Chrome: ${gpu}`, []);
    if (!await page.ready()) return reading('the player was not ready within 120 s', []);
    const capture = page.evaluate<{ problem: string; samples: Sample[] }>(CAPTURE_PICTURES, 120_000);
    const pressed = await page.pressPlay();
    const c = await capture.catch((e: Error) => ({ problem: `the capture failed: ${e.message}`, samples: [] as Sample[] }));
    return reading(pressed || c.problem, c.samples);
  });
}
function judgedRate(r: Reading): { verdict: Verdict; line: string } {
  const changes = r.moves.reduce((a, m) => a + m.changes, 0);
  const line = `${r.rate.toFixed(2)} changed pictures per second inside the five moves (the issue read ${ISSUE_RATE}), ${changes} changes; moves ${brief(r.moves.map((m) => `${m.from}-${m.to}s: ${m.changes} in ${m.seconds.toFixed(3)} s`))}; playhead at ${r.playheadEnd.toFixed(2)} s when the observation ended; one-minute load ${r.load.toFixed(2)} on ${r.cpus} CPUs`;
  if (r.problem) return { verdict: 'INVALID', line: `${r.problem}; ${line}` };
  if (r.playheadEnd < MOVES.at(-1)![1]) return { verdict: 'INVALID', line: `the observation ended before the last move did; ${line}` };
  if (changes === 0) return { verdict: 'INVALID', line: `no picture changed inside the five moves; ${line}` };
  if (r.rate > ISSUE_RATE) return { verdict: 'PASS', line };
  if (r.load > r.cpus) return { verdict: 'INCONCLUSIVE', line: `at or below ${ISSUE_RATE} with the one-minute load above the ${r.cpus} CPUs; ${line}` };
  return { verdict: 'FAIL', line };
}

async function keptOf(bundle: string, before: string): Promise<Kept> {
  return onPlayer(bundle, before, async (page) => {
    const none = (problem: string): Kept => ({ problem, stills: [], pace: 0, entries: [] });
    const gpu = await page.webgpuProblem().catch((e: Error) => e.message);
    if (gpu) return none(`no WebGPU in headless Chrome: ${gpu}`);
    if (!await page.ready()) return none('the player was not ready within 120 s');
    const stills: Still[] = [];
    for (const t of STILL_TIMES) stills.push(await page.evaluate<Still>(stillAt(t)));
    await page.evaluate('void (document.querySelector(\'deep-player\').currentTime = 0)');
    const pressed = await page.pressPlay();
    if (pressed) return none(pressed);
    const start = await page.evaluate<[number, number, boolean]>(CLOCK_WHEN_PLAYING);
    await page.evaluate(clockOnceAt(CLICK.after));
    await page.clickPiecePixel(CLICK.x, CLICK.y);
    const end = await page.evaluate<[number, number, boolean]>(clockOnceAt(CLICK.after + 2));
    await sleep(500);
    const entries = await page.evaluate<string[]>(ENTRIES);
    const pace = end[2] || start[2] ? 0 : (end[1] - start[1]) / ((end[0] - start[0]) / 1000);
    return { problem: '', stills, pace, entries };
  });
}
function keptFailures(got: Kept): string[] {
  if (got.problem) return [got.problem];
  const f: string[] = [];
  const near = (a: readonly number[] | undefined, b: readonly number[] | undefined): boolean => !!a && !!b && a.length === 3 && b.length === 3 && a.every((x, i) => Math.abs(x - b[i]!) <= CAMERA_TOLERANCE);
  STILL_TIMES.forEach((t, i) => {
    const s = got.stills[i];
    if (!s) { f.push(`no still at ${t} s`); return; }
    if (s.canvas[0] !== PIECE_SIZE[0] || s.canvas[1] !== PIECE_SIZE[1]) f.push(`at ${t} s: the canvas is ${s.canvas.join(' x ')} px, the document's size and the base player's canvas is ${PIECE_SIZE.join(' x ')}`);
    for (const shown of [DOCUMENT.card.title, DOCUMENT.card.hint]) if (!s.text.includes(shown)) f.push(`at ${t} s: the page's visible text leaves out the card's ${JSON.stringify(shown)}: ${brief(s.text, 600)}`);
    if (!READOUT.test(s.text)) f.push(`at ${t} s: the page's visible text shows no card readout "Book · Height … J · Motion … J · Heat … J": ${brief(s.text, 600)}`);
    for (const [id, c] of Object.entries(DOCUMENT.controls)) {
      if (!s.tree.some((n) => n[0] === id && n[2] === c.label)) f.push(`at ${t} s: the accessible tree has no node ${id} labelled ${JSON.stringify(c.label)}`);
    }
    if (!s.camera || !near(s.camera.position, DOCUMENT_CAMERA_POSE.position) || !near(s.camera.target, DOCUMENT_CAMERA_POSE.target)) f.push(`at ${t} s: probe() reports the camera ${brief(s.camera, 300)}, not the document's ${PIECE_CAMERA} pose ${brief(DOCUMENT_CAMERA_POSE, 300)} the base player reports`);
  });
  if (!(Math.abs(got.pace - 1) <= PACE_TOLERANCE)) f.push(`while playing, the playhead advanced ${got.pace.toFixed(3)} s per second of wall time, not 1 within ${PACE_TOLERANCE}`);
  if (got.entries.length !== 1 || got.entries[0] !== CLICK.control) f.push(`a trusted click on the book at the piece's pixel (${CLICK.x}, ${CLICK.y}) once the playhead passed ${CLICK.after} s while playing records the entries ${brief(got.entries)}, not the one ${CLICK.control} entry the issue's reading records`);
  return f;
}

describe('#5739 the live exported player of demo/every-joule/piece.json in headless Chrome with WebGPU at 1440 x 1042', () => {
  it('after one press of Play, the canvas changes pictures faster than 4.31 a second inside the five camera moves of the first 13.5 s, read with the load', async () => {
    const j = judgedRate(await liveReading(exportedBundle(), ''));
    process.stdout.write(`#5739 live reading ${j.verdict}: ${j.line}\n`);
    expect(j.verdict, `${j.verdict}: ${j.line}`).toBe('PASS');
  }, TIMEOUT);

  it('planted twin: the same exported page with its animation frames held to about 3 a second is judged not faster than 4.31', async () => {
    const j = judgedRate(await liveReading(exportedBundle(), FRAMES_HELD_TO_THREE_A_SECOND));
    process.stdout.write(`#5739 twin reading ${j.verdict}: ${j.line}\n`);
    expect(['FAIL', 'INCONCLUSIVE'], `${j.verdict}: ${j.line}`).toContain(j.verdict);
  }, TIMEOUT);

  it('inside the moves the player keeps the document-sized canvas, the card text and readout, the control labels in its accessible tree and the camera probe() reports, plays one playhead second per wall second, and records a trusted click while playing as an entry', async () => {
    const bundle = exportedBundle();
    const got = await keptOf(bundle, '');
    process.stdout.write(`#5739 kept: ${brief({ problem: got.problem, pace: got.pace, entries: got.entries, stills: got.stills.map((s) => ({ t: s.t, canvas: s.canvas, camera: s.camera })) }, 3000)}\n`);
    expect(keptFailures(got)).toEqual([]);
  }, TIMEOUT);

  it('planted twin: the same exported page with its canvas at half size is rejected by the same judge, naming the canvas', async () => {
    const bundle = exportedBundle();
    const f = keptFailures(await keptOf(bundle, CANVAS_AT_HALF_SIZE));
    process.stdout.write(`#5739 twin kept failures: ${brief(f, 3000)}\n`);
    expect(f.some((x) => x.includes('the canvas is')), brief(f, 3000)).toBe(true);
  }, TIMEOUT);
});
