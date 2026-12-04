import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];
export type Size = [number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const MIB = 1024 * 1024;
export const TIMEOUT = 3_600_000;
const HOOK_TIMEOUT = 300_000;
const RUN_TIMEOUT = 1_200_000;

export const AC = { 1: 'AC1 #4744.7b157d80', 2: 'AC2 #4744.c5b0c875' } as const;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export const at = (v: JsonValue | undefined, ...keys: string[]): JsonValue | undefined => {
  let cur: JsonValue | undefined = v;
  for (const k of keys) cur = isObject(cur) ? cur[k] : undefined;
  return cur;
};
export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function requireAppleSilicon(): void {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') inconclusive(`the issue's browser runs on an Apple silicon Mac; this is ${process.platform} ${process.arch}`);
}

const BINS = ['deep-gpu', 'deep-show'];
const BUILD = ['build', '--locked', '--bin', 'deep-gpu', '--bin', 'deep-show'];
function build(dir: string): string {
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}) };
  const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'build', '--', 'cargo', ...BUILD], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * MIB });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `cargo ${BUILD.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-4000)}`;
  for (const b of BINS) copyFileSync(join(TARGET, 'debug', b), join(dir, b));
  return '';
}
export function useBins(): (name: 'deep-gpu' | 'deep-show') => string {
  let dir = '';
  let error = 'the build did not run';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-4744-bin-'));
    error = build(dir);
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; }, HOOK_TIMEOUT);
  return (name) => {
    if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
    expect(error, `the binaries build: cargo ${BUILD.join(' ')}`).toBe('');
    return join(dir, name);
  };
}
export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); }, HOOK_TIMEOUT);
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-4744-')); made.push(d); return d; };
}

function runLine(bin: string, args: string[], input: JsonObject, what: string): JsonValue {
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify(input)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`${what}: ${(r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ? 'did not finish within its timeout' : `could not run: ${r.error.message}`}`);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  try { return JSON.parse(lines[lines.length - 1] ?? '') as JsonValue; } catch { throw Error(`${what}: wrote no JSON answer (exit ${String(r.status)}, ${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`); }
}
function replies(answer: JsonValue, n: number, what: string): JsonObject[] {
  expect(at(answer, 'ok'), `${what} takes the input: ${show(answer, 2000)}`).toBe(true);
  const list = isObject(answer) && Array.isArray(answer['replies']) ? answer['replies'].filter(isObject) : [];
  expect(list.length, `${what}: one reply per call`).toBe(n);
  return list;
}

export const SIZE: Size = [256, 256];
const PX_PER_M = 100;
const FACE_M = 1.28;
export const OPERATOR_COLOR: V3 = [0.2, 0.6, 0.9];
export const PLAIN_COLOR: V3 = [0.9, 0.3, 0.1];
export const DOC_ID = (n: number): string => `01JB4744D${String(n).padStart(17, '0')}`;

export function sceneItems(operator: boolean): Record<string, JsonObject> {
  return {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: SIZE[0] / PX_PER_M, near: 0.1, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [0.05, 0.05, 0.05, 1], low: [0.05, 0.05, 0.05, 1], ambient_top: [0.2, 0.2, 0.2], ambient_low: [0.2, 0.2, 0.2] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [0, 0, 0] } },
    ...(operator ? {
      tint: {
        kind: 'gpu.material@1', name: 'Operator tint',
        params: { kind: 'material', origin: 'composed', about: 'The #4744 fixture: one const@1 step.', inputs: {}, steps: { c: { op: 'const@1', args: { value: OPERATOR_COLOR, type: 'vec3' } } }, outputs: { base_color: 'c' }, cost: { ns_per_px: 50 } },
      },
    } : {}),
    facem: { kind: 'material@1', params: operator ? { base_color: [1, 1, 1, 1], roughness: 0.8, op: 'tint' } : { base_color: [...PLAIN_COLOR, 1], roughness: 0.8 } },
    face: { kind: 'mark.box@1', params: { size: [FACE_M, FACE_M, 0.1] }, at: { pos: [0, 0, 0] }, material: 'facem' },
  };
}
const ordered = (items: Record<string, JsonObject>, extra: (k: number) => JsonObject): JsonObject =>
  Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...extra(k), ...item }]));
function envelope(id: string, title: string): JsonObject {
  return { format: 1, id, profile: 'scene', title, description: `${title}: a #4744 acceptance fixture.`, size: SIZE, camera: 'cam', transport: { span: '2s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', effects: '^1' } } };
}
export function agentDoc(id: string, operator: boolean): JsonObject {
  return { ...envelope(id, operator ? 'A box tinted by an operator' : 'A plain box'), items: ordered(sceneItems(operator), () => ({})) };
}
export function layeredDoc(id: string, operator: boolean): JsonObject {
  return {
    ...envelope(id, operator ? 'A box tinted by an operator' : 'A plain box'),
    layers: { main: { writer: 'agent:sess-4744', title: 'main', order: 'a0' } },
    items: ordered(sceneItems(operator), () => ({ layer: 'main' })),
  };
}

const SESSION = 'sess-4744';
export function exportWebBundle(bin: string, temp: string, operator: boolean, n: number): string {
  const doc = DOC_ID(n);
  const out = join(temp, 'bundle');
  const scenario: JsonObject = {
    evidence: join(temp, 'evidence'),
    sessions: { [SESSION]: { thread: 'thread-4744', name: 'Test agent: operator on the web', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }],
    panels: { p1: { rect: [0, 0, SIZE[0], SIZE[1]] } }, docs: { [doc]: { panel: 'p1' } },
    clock: { refresh_hz: 120, lead: 1_411_200, check: 352_800 }, display: [2560, 1600],
    calls: [
      { call: 'deep_show', session: SESSION, doc, document: agentDoc(doc, operator), include: ['issues'], at: 706 },
      { call: 'export', doc, out, video: { codec: 'web' }, at: 70_560_706 },
    ],
  };
  const [shown, exported] = replies(runLine(bin, ['run'], scenario, 'deep-show run'), 2, 'deep-show run');
  const errors = (Array.isArray(shown!['issues']) ? shown!['issues'].filter(isObject) : []).filter((i) => i['severity'] === 'error');
  expect([shown!['outcome'], errors], `the document is presented with no error: ${show(shown, 1500)}`).toEqual(['presented', []]);
  expect(exported!['outcome'], `the web bundle is exported (video.codec: web): ${show(exported, 1500)}`).toBe('exported');
  expect(existsSync(join(out, 'index.html')), 'the bundle has its index page').toBe(true);
  return out;
}

export function view3dPicture(bin: string, temp: string, operator: boolean): Rgba {
  const doc = join(temp, 'scene.json');
  writeFileSync(doc, JSON.stringify(layeredDoc('scene-4744', operator)));
  const look = JSON.parse(readFileSync(join(REPO, 'crates', 'deep-canvas-marks', 'looks', 'clean.json'), 'utf8')) as JsonObject;
  const out = join(temp, 'view3d');
  mkdirSync(out);
  const [reply] = replies(runLine(bin, ['run'], { out, calls: [{ call: 'view3d', look, frames: 1, capture: [0], doc, size: SIZE, targets: ['final'] }] }, 'deep-gpu run'), 1, 'deep-gpu run');
  if (reply!['code'] === 'unsupported_platform') inconclusive('view3d reports unsupported_platform');
  expect(reply!['code'], `view3d draws the document: ${show(reply, 1500)}`).toBeUndefined();
  const frame = (Array.isArray(reply!['frames']) ? reply!['frames'].filter(isObject) : [])[0];
  const hash = frame?.['final'];
  expect(hash, `view3d's frame 0 names its final picture: ${show(reply, 800)}`).toMatch(/^[0-9a-f]{64}$/);
  return decodePng(readFileSync(join(out, `${hash as string}.png`)));
}

export interface Rgba { width: number; height: number; px: Uint8Array }
export function decodePng(b: Buffer): Rgba {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (sig.some((v, i) => b[i] !== v)) throw Error('not a PNG');
  let o = 8;
  let width = 0, height = 0, depth = 0, type = 0, interlace = 0;
  const idat: Buffer[] = [];
  while (o < b.length) {
    const len = b.readUInt32BE(o);
    const kind = b.toString('ascii', o + 4, o + 8);
    const data = b.subarray(o + 8, o + 8 + len);
    if (kind === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); depth = data[8]!; type = data[9]!; interlace = data[12]!; }
    if (kind === 'IDAT') idat.push(data);
    o += 12 + len;
  }
  const channels = ({ 2: 3, 6: 4 } as Record<number, number>)[type];
  if (depth !== 8 || !channels || interlace !== 0) throw Error(`a PNG this reader doesn't read: depth ${depth}, colour type ${type}, interlace ${interlace}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const rows = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? rows[y * stride + x - channels]! : 0;
      const up = y > 0 ? rows[(y - 1) * stride + x]! : 0;
      const c = x >= channels && y > 0 ? rows[(y - 1) * stride + x - channels]! : 0;
      const p = a + up - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c);
      const pred = [0, a, up, (a + up) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? up : c][filter] ?? 0;
      rows[y * stride + x] = (src[x]! + pred) & 0xff;
    }
  }
  const px = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) { px.set(rows.subarray(i * channels, i * channels + 3), i * 4); px[i * 4 + 3] = channels === 4 ? rows[i * channels + 3]! : 255; }
  return { width, height, px };
}
export function centreMean(img: Rgba, fraction = 0.15): V3 {
  const [x0, x1] = [Math.round(img.width * (0.5 - fraction)), Math.round(img.width * (0.5 + fraction))];
  const [y0, y1] = [Math.round(img.height * (0.5 - fraction)), Math.round(img.height * (0.5 + fraction))];
  const sum: V3 = [0, 0, 0];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) sum[c] = sum[c]! + img.px[(y * img.width + x) * 4 + c]!;
  const n = (x1 - x0) * (y1 - y0);
  return sum.map((s) => s / n) as V3;
}
export const fmt = (c: readonly number[]): string => `(${c.map((v) => v.toFixed(1)).join(', ')})`;

const SERVER = `
const http = require('http'), fs = require('fs'), path = require('path');
const [root] = process.argv.slice(1);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css', '.png': 'image/png' };
const s = http.createServer((q, r) => {
  const url = decodeURIComponent((q.url || '/').split('?')[0].split('#')[0]);
  const rel = url === '/' ? 'index.html' : url.replace(/^\\/+/, '');
  const file = path.resolve(root, rel);
  let body = null;
  if (file.startsWith(path.resolve(root) + path.sep)) { try { body = fs.readFileSync(file); } catch {} }
  if (!body) { r.statusCode = 404; r.end(); return; }
  let type = types[path.extname(file)] || 'application/octet-stream';
  if (body.length >= 4 && body[0] === 0 && body[1] === 0x61 && body[2] === 0x73 && body[3] === 0x6d) type = 'application/wasm';
  r.setHeader('content-type', type);
  r.setHeader('cache-control', rel === 'index.html' ? 'no-cache' : 'max-age=31536000');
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

export const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHROME_ARGS = [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain',
  '--password-store=basic', '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars',
];
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

type Message = { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown>; error?: { message: string }; sessionId?: string };
class Protocol {
  private n = 0;
  private readonly pending = new Map<number, { done: (r: Record<string, unknown>) => void; fail: (e: Error) => void }>();
  private readonly listeners: { session: string; method: string; on: (p: Record<string, unknown>) => void }[] = [];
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
  send(method: string, params: Record<string, unknown> = {}, session = '', timeoutMs = 120_000): Promise<Record<string, unknown>> {
    const id = ++this.n;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => { this.pending.delete(id); fail(Error(`${method}: no answer within ${timeoutMs} ms`)); }, timeoutMs);
      this.pending.set(id, { done: (r) => { clearTimeout(timer); done(r); }, fail: (e) => { clearTimeout(timer); fail(e); } });
      this.ws.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
  }
  on(session: string, method: string, on: (p: Record<string, unknown>) => void): void { this.listeners.push({ session, method, on }); }
  close(): void { this.ws.close(); }
}

export interface Notice { kind: string; text: string }
export class Tab {
  readonly errors: string[] = [];
  readonly console: string[] = [];
  constructor(private readonly cdp: Protocol, private readonly session: string) {}
  async evaluate<T>(expression: string, timeoutMs = 120_000): Promise<T> {
    const r = await this.cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, this.session, timeoutMs);
    const thrown = r['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (thrown) throw Error(`a script in the page threw: ${thrown.text ?? ''} ${thrown.exception?.description ?? ''}`);
    return (r['result'] as { value?: T } | undefined)?.value as T;
  }
  notices(): Promise<Notice[]> {
    return this.evaluate<Notice[]>(`(() => { const all = (root, out = []) => { for (const e of root.querySelectorAll('*')) { out.push(e); if (e.shadowRoot) all(e.shadowRoot, out); } return out; };
      return all(document).filter((e) => e.hasAttribute('data-deep-notice')).map((e) => ({ kind: e.getAttribute('data-deep-notice') || '', text: (e.textContent || '').trim() })); })()`);
  }
  async ready(orNotice = false, ms = 180_000): Promise<{ ready: boolean; player: boolean; notices: Notice[] }> {
    const until = Date.now() + ms;
    let s = { ready: false, player: false, notices: [] as Notice[] };
    while (Date.now() < until) {
      const r = await this.evaluate<{ ready: boolean; player: boolean }>(`(() => { const p = document.querySelector('deep-player'); return { player: !!p, ready: !!(p && p.ready === true) }; })()`).catch(() => s);
      s = { ...r, notices: await this.notices().catch(() => s.notices) };
      if (s.ready || (orNotice && s.notices.length > 0)) return s;
      await sleep(200);
    }
    const gpu = await this.evaluate<string>(`(async () => !navigator.gpu ? 'no navigator.gpu' : (await navigator.gpu.requestAdapter()) ? '' : 'no adapter')()`).catch((e: Error) => e.message);
    if (gpu) blocked(`Chrome at ${CHROME} offers no WebGPU here (${gpu}); the player needs WebGPU in headless Chrome. Unblock: run on a Mac whose Chrome gives a WebGPU adapter headless`);
    return s;
  }
  brokenPipelines(): Promise<string[]> {
    return this.evaluate<string[]>('window.__deep4744Broken ? [...window.__deep4744Broken] : []');
  }
  probe(): Promise<JsonValue> {
    return this.evaluate<JsonValue>(`(async () => { const v = await document.querySelector('deep-player').probe(); return JSON.parse(JSON.stringify(v ?? null)); })()`);
  }
  async probeUntil(until: (p: JsonValue) => boolean, ms: number): Promise<JsonValue> {
    const end = Date.now() + ms;
    let p = await this.probe();
    while (!until(p) && Date.now() < end) { await sleep(250); p = await this.probe(); }
    return p;
  }
  async canvasPicture(): Promise<Rgba | null> {
    const r = await this.evaluate<[number, number, number, number] | null>(`(() => { const c = document.querySelector('deep-player canvas'); if (!c) return null; c.scrollIntoView({ block: 'start', inline: 'start' });
      const r = c.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
    if (!r || r[2] < 1 || r[3] < 1) return null;
    const shot = await this.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, clip: { x: r[0], y: r[1], width: r[2], height: r[3], scale: 1 } }, this.session, 180_000);
    return decodePng(Buffer.from(String(shot['data'] ?? ''), 'base64'));
  }
}

export class Chrome {
  private constructor(private readonly chrome: ChildProcess, private readonly cdp: Protocol, private readonly profile: string) {}
  static async open(): Promise<Chrome> {
    if (!existsSync(CHROME)) blocked(`no Google Chrome at ${CHROME}; the player is played in headless Chrome with WebGPU. Unblock: install Google Chrome there or set CHROME_BIN`);
    const profile = mkdtempSync(join(tmpdir(), 'deep-4744-chrome-'));
    const chrome = spawn(CHROME, [...CHROME_ARGS, `--user-data-dir=${profile}`, 'about:blank'], { detached: true, stdio: 'ignore' });
    const portFile = join(profile, 'DevToolsActivePort');
    const until = Date.now() + 60_000;
    while (!existsSync(portFile) || readFileSync(portFile, 'utf8').split('\n').length < 2) {
      if (Date.now() > until || chrome.exitCode !== null) { stopChrome(chrome, profile); blocked(`${CHROME} opened no DevTools port within 60 s (exit ${String(chrome.exitCode)}). Unblock: run where headless Chrome starts`); }
      await sleep(100);
    }
    const [port, path] = readFileSync(portFile, 'utf8').split('\n');
    let cdp: Protocol;
    try { cdp = await Protocol.connect(`ws://127.0.0.1:${port!.trim()}${path!.trim()}`); } catch (e) { stopChrome(chrome, profile); return blocked((e as Error).message); }
    return new Chrome(chrome, cdp, profile);
  }
  async open(url: string, beforeScripts: string[] = []): Promise<Tab> {
    const { targetId } = await this.cdp.send('Target.createTarget', { url: 'about:blank' }) as { targetId: string };
    const { sessionId } = await this.cdp.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
    const tab = new Tab(this.cdp, sessionId);
    this.cdp.on(sessionId, 'Runtime.exceptionThrown', (p) => tab.errors.push(JSON.stringify(p['exceptionDetails'] ?? p).slice(0, 500)));
    this.cdp.on(sessionId, 'Runtime.consoleAPICalled', (p) => tab.console.push(JSON.stringify(p['args'] ?? []).slice(0, 400)));
    this.cdp.on(sessionId, 'Log.entryAdded', (p) => tab.console.push(JSON.stringify(p['entry'] ?? {}).slice(0, 400)));
    await this.cdp.send('Page.enable', {}, sessionId);
    await this.cdp.send('Runtime.enable', {}, sessionId);
    await this.cdp.send('Log.enable', {}, sessionId);
    await this.cdp.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 800, deviceScaleFactor: 1, mobile: false }, sessionId);
    for (const source of beforeScripts) await this.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source }, sessionId);
    await this.cdp.send('Page.navigate', { url }, sessionId).catch(() => undefined);
    return tab;
  }
  async close(): Promise<void> {
    await this.cdp.send('Browser.close', {}, '', 5_000).catch(() => undefined);
    this.cdp.close();
    stopChrome(this.chrome, this.profile);
  }
}
function stopChrome(chrome: ChildProcess, profile: string): void {
  if (chrome.pid && chrome.exitCode === null) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch { void 0; } }
  rmSync(profile, { recursive: true, force: true });
}

export const BREAK_EVERY_RENDER_PIPELINE = `(() => {
  Object.defineProperty(window, '__deep4744Broken', { value: [] });
  const broken = (d) => { if (!d || !d.fragment) return d; window.__deep4744Broken.push(String(d.label || '')); return { ...d, fragment: { ...d.fragment, entryPoint: 'deep4744_planted_missing_entry' } }; };
  const sync = GPUDevice.prototype.createRenderPipeline;
  const later = GPUDevice.prototype.createRenderPipelineAsync;
  GPUDevice.prototype.createRenderPipeline = function (d) { return sync.call(this, broken(d)); };
  GPUDevice.prototype.createRenderPipelineAsync = function (d) { return later.call(this, broken(d)); };
})();`;

export interface Played { tab: Tab; close: () => Promise<void> }
export function usePlayers(): (folder: string, beforeScripts?: string[]) => Promise<Played> {
  const open: Played[] = [];
  afterEach(async () => { for (const p of open.splice(0)) await p.close(); }, HOOK_TIMEOUT);
  return async (folder, beforeScripts = []) => {
    const server = new Server();
    const origin = await server.start(folder);
    let chrome: Chrome;
    try { chrome = await Chrome.open(); } catch (e) { await server.stop(); throw e; }
    const tab = await chrome.open(`${origin}/index.html`, beforeScripts);
    const played = { tab, close: async () => { await chrome.close(); await server.stop(); } };
    open.push(played);
    return played;
  };
}
