import { X509Certificate, createHash } from 'node:crypto';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, watch, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';
import { FLICKS, type JsonObject, type JsonValue, type Piece, type Play } from './fixtures.ts';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const TOOLCHAIN = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
if (existsSync(TOOLCHAIN) && !(process.env['PATH'] ?? '').split(':').includes(TOOLCHAIN)) process.env['PATH'] = `${TOOLCHAIN}:${process.env['PATH'] ?? ''}`;
export const TIMEOUT = 5_400_000;
export const LIVE_MS = 1_200_000;
export const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1200): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a number, got ${show(v)}`).toBe(true);
  return v as number;
}
export function within<T>(ms: number, what: string, work: (settle: (v: T) => void, fail: (e: Error) => void) => () => void): Promise<T> {
  return new Promise<T>((done, fail) => {
    let stop: () => void = () => undefined;
    const timer = setTimeout(() => { stop(); fail(Error(`${what}: not within ${Math.round(ms / 1000)} s`)); }, ms); // deadline: bounds a wait for an event, so a hang fails
    stop = work((v) => { clearTimeout(timer); stop(); done(v); }, (e) => { clearTimeout(timer); stop(); fail(e); });
  });
}

const children = new Set<ChildProcess>();
const groups = new Set<number>();
export function useStops(): (close: () => Promise<void> | void) => void {
  const open: (() => Promise<void> | void)[] = [];
  afterEach(async () => {
    for (const c of open.splice(0).reverse()) { try { await c(); } catch { continue; } }
    for (const c of children) c.kill('SIGKILL');
    children.clear();
    for (const pid of groups) { try { process.kill(-pid, 'SIGKILL'); } catch { groups.delete(pid); } }
    groups.clear();
  });
  return (close) => { open.push(close); };
}

function cargo(args: string[]): string {
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' } });
  if (r.error) return blocked(`cargo could not run (${r.error.message}): this machine lacks the Rust toolchain`);
  return r.status === 0 ? '' : `cargo ${args.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/^\s*(Compiling|Finished|Blocking|Locking|Updating|Download)/.test(l)).join('\n').slice(-4000)}`;
}
export interface Bins { show: string; relay: string }
export function useBins(): () => Bins {
  let dir = '';
  let errors: string[] = [];
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-277-bins-'));
    errors = [
      cargo(['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full']),
      cargo(['build', '--locked', '--bin', 'deep-relay']),
    ];
    if (!errors[0]) copyFileSync(join(TARGET, 'debug', 'deep-show'), join(dir, 'deep-show'));
    if (!errors[1]) copyFileSync(join(TARGET, 'debug', 'deep-relay'), join(dir, 'deep-relay'));
  }, TIMEOUT); // deadline: a first build of deep-show takes many minutes
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(errors.filter(Boolean), 'deep-show (full) and deep-relay build').toEqual([]);
    return { show: join(dir, 'deep-show'), relay: join(dir, 'deep-relay') };
  };
}

export interface Certs { ca: string; cert: string; key: string; pin: string }
export function makeCerts(dir: string): Certs {
  const at = (f: string): string => join(dir, f);
  writeFileSync(at('ca.cnf'), '[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = deep-277 throwaway test authority\n[ca]\nbasicConstraints = critical,CA:TRUE\nkeyUsage = critical,keyCertSign,cRLSign\nsubjectKeyIdentifier = hash\n');
  writeFileSync(at('relay.cnf'), '[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = 127.0.0.1\n');
  writeFileSync(at('relay.ext'), 'subjectAltName = IP:127.0.0.1\nbasicConstraints = critical,CA:FALSE\nkeyUsage = critical,digitalSignature\nextendedKeyUsage = serverAuth\nauthorityKeyIdentifier = keyid\n');
  for (const args of [
    ['ecparam', '-name', 'prime256v1', '-param_enc', 'named_curve', '-out', at('p256.pem')],
    ['req', '-x509', '-new', '-newkey', `ec:${at('p256.pem')}`, '-nodes', '-keyout', at('ca.key'), '-out', at('ca.pem'), '-days', '2', '-config', at('ca.cnf'), '-extensions', 'ca'],
    ['req', '-new', '-newkey', `ec:${at('p256.pem')}`, '-nodes', '-keyout', at('relay.key'), '-out', at('relay.csr'), '-config', at('relay.cnf')],
    ['x509', '-req', '-in', at('relay.csr'), '-CA', at('ca.pem'), '-CAkey', at('ca.key'), '-set_serial', '277', '-out', at('relay.pem'), '-days', '2', '-sha256', '-extfile', at('relay.ext')],
  ]) {
    const r = spawnSync('openssl', args, { cwd: dir, encoding: 'utf8' });
    if (r.error) blocked(`the openssl CLI can't run (${r.error.message}); the relay's throwaway certificate is made with it. Unblock: install openssl`);
    expect(r.status, `openssl ${args.slice(0, 2).join(' ')}: ${r.stderr}`).toBe(0);
  }
  const pin = createHash('sha256').update(new X509Certificate(readFileSync(at('relay.pem'))).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
  return { ca: at('ca.pem'), cert: at('relay.pem'), key: at('relay.key'), pin };
}

export async function startRelay(bin: string, certs: Certs): Promise<string> {
  const child = spawn(bin, ['--listen', '127.0.0.1:0', '--cert', certs.cert, '--key', certs.key], { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] });
  children.add(child);
  let stderr = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { stderr = (stderr + d).slice(-4000); });
  const host = await within<string>(60_000, 'deep-relay says where it listens', (settle, fail) => { // deadline: the relay prints its address at start
    let pending = '';
    const read = (d: string): void => {
      pending += d;
      const m = pending.match(/"listening"\s*:\s*"(127\.0\.0\.1:\d+)"/);
      if (m) settle(m[1]!);
    };
    child.stdout!.setEncoding('utf8').on('data', read);
    child.once('exit', (c) => fail(Error(`deep-relay exited ${String(c)} before listening: ${stderr}`)));
    return () => { child.stdout!.off('data', read); };
  });
  return `https://${host}`;
}

const AGENT = { id: 'sess-277', thread: 'thread-277', name: 'Test agent: shared play', process: { pid: 4100, start: 1_000 } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
  { pid: 4100, ppid: 3001, start: 1_000 }, { pid: 4101, ppid: 4100, start: 1_100 },
];
export const PANEL = 'main';
export class Script {
  readonly calls: JsonObject[] = [];
  private t = 0;
  add(c: JsonObject, gapSeconds = 0.05): number {
    this.t += Math.round(gapSeconds * FLICKS);
    this.calls.push({ ...c, at: this.t });
    return this.calls.length - 1;
  }
  present(document: JsonObject): number { return this.add({ call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: String(document['id']), document, include: ['issues'] }, 0.001); }
}
export interface World { evidence: string; doc: string; calls: JsonObject[]; relayCa?: string; planted?: string }
export function scenario(w: World): JsonObject {
  return {
    evidence: w.evidence, sessions: { [AGENT.id]: { thread: AGENT.thread, name: AGENT.name, process: AGENT.process } }, processes: PROCESSES,
    panels: { [PANEL]: { rect: [0, 0, 640, 360] } }, docs: { [w.doc]: { panel: PANEL } }, clock: { refresh_hz: 60, lead: 0, check: 0 },
    ...(w.relayCa ? { relay_ca: w.relayCa } : {}), ...(w.planted ? { planted: w.planted } : {}), calls: w.calls,
  };
}
export function putEvidence(evidence: string, bytes: Uint8Array): void {
  const h = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
}
export function runShow(bin: string, sc: JsonObject, what: string): Promise<JsonObject[]> {
  return new Promise((done, fail) => {
    const child = spawn(bin, ['run'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
    children.add(child);
    const out: Buffer[] = [];
    let stderr = '';
    child.stdout.on('data', (d: Buffer) => { out.push(d); });
    child.stderr.setEncoding('utf8').on('data', (d: string) => { stderr = (stderr + d).slice(-8000); });
    const timer = setTimeout(() => child.kill('SIGKILL'), LIVE_MS); // deadline: a deep-show run that hangs is stopped by its PID
    child.once('error', (e) => { clearTimeout(timer); fail(Error(`${what}: ${bin} could not run: ${e.message}`)); });
    child.once('close', (status, signal) => {
      clearTimeout(timer);
      children.delete(child);
      const line = Buffer.concat(out).toString('utf8').split('\n').find((l) => l !== '') ?? '';
      let parsed: JsonValue = null;
      try { parsed = JSON.parse(line) as JsonValue; } catch { parsed = line.slice(0, 600); }
      const ok = status === 0 && isObject(parsed) && parsed['ok'] === true && Array.isArray(parsed['replies']);
      if (!ok) { fail(Error(`${what}: deep-show run exited ${String(status)} (${signal ?? 'no signal'}) answering ${show(parsed, 1500)}; stderr: ${stderr.slice(-1500)}`)); return; }
      done(((parsed as JsonObject)['replies'] as JsonValue[]).map((r, i) => obj(r, `${what}: replies[${i}]`)));
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(`${JSON.stringify(sc)}\n`);
  });
}
export function presented(reply: JsonObject | undefined, what: string): void {
  const issues = Array.isArray(reply?.['issues']) ? reply['issues'].filter(isObject) : [];
  expect([reply?.['outcome'], issues.filter((i) => i['severity'] === 'error')], `${what}: the piece is presented with no error`).toEqual(['presented', []]);
}

export async function joinButton(bin: string, evidence: string, piece: Piece, relayCa: string): Promise<[number, number]> {
  putEvidence(evidence, piece.program.bytes);
  const s = new Script();
  s.present(piece.doc);
  const seen = s.add({ call: 'scope', panel: PANEL }, 0.2);
  const r = await runShow(bin, scenario({ evidence, doc: String(piece.doc['id']), calls: s.calls, relayCa }), 'the app\'s Join prompt');
  presented(r[0], 'the app\'s piece');
  const join = obj(obj(r[seen]!['state'], 'scope: state')['join'], 'scope: state.join (the app\'s Join prompt)');
  const b = arr(join['button'], 'state.join.button').map((x, i) => num(x, `state.join.button[${i}]`));
  return [b[0]! + b[2]! / 2, b[1]! + b[3]! / 2];
}
export interface AppAsk { bin: string; evidence: string; piece: Piece; relayCa: string; button: [number, number]; steps: number; plays: Play[]; linkTo: string }
export async function appCopy(a: AppAsk): Promise<JsonObject> {
  putEvidence(a.evidence, a.piece.program.bytes);
  const s = new Script();
  s.present(a.piece.doc);
  s.add({ call: 'scope', panel: PANEL }, 0.2);
  s.add({ call: 'input', panel: PANEL, event: { type: 'down', pos: a.button } }, 0.2);
  s.add({ call: 'input', panel: PANEL, event: { type: 'up', pos: a.button } }, 0.06);
  const played = s.add({ call: 'play_match', panel: PANEL, steps: a.steps, plays: a.plays as unknown as JsonValue[], link_to: a.linkTo });
  const r = await runShow(a.bin, scenario({ evidence: a.evidence, doc: String(a.piece.doc['id']), calls: s.calls, relayCa: a.relayCa }), 'the app\'s copy');
  const reply = r[played]!;
  expect(reply['code'], `the app's copy plays its match: ${show(reply)}`).toBeUndefined();
  return reply;
}
export function linkIn(file: string, ms: number): Promise<string> {
  const read = (): string | null => { try { const t = readFileSync(file, 'utf8').trim(); return t.includes('#') ? t : null; } catch { return null; } };
  return within<string>(ms, `the app's copy writes the first player's link to ${file}`, (settle) => { // deadline: ms bounds the wait for the link
    const w = watch(dirname(file), () => { const t = read(); if (t) settle(t); });
    const t = read();
    if (t) settle(t);
    return () => w.close();
  });
}
export interface Replay { steps: JsonObject[]; check: JsonObject }
export async function replayAgainstWeb(bin: string, evidence: string, piece: Piece, track: JsonValue, steps: number, golden: JsonValue): Promise<Replay> {
  putEvidence(evidence, piece.program.bytes);
  const s = new Script();
  s.present(piece.doc);
  const l = s.add({ call: 'logic', doc: String(piece.doc['id']), steps, track, check: 'logic.determinism', compare: 'web', web: golden });
  const r = await runShow(bin, scenario({ evidence, doc: String(piece.doc['id']), calls: s.calls }), 'logic.determinism against the web copy');
  presented(r[0], 'the replayed piece');
  const reply = r[l]!;
  return { steps: arr(reply['steps'], 'logic: steps').map((x, i) => obj(x, `logic: steps[${i}]`)), check: obj(reply['check'], `logic: check (${show(reply)})`) };
}
export async function exportWeb(bin: string, evidence: string, piece: Piece, out: string, planted?: string): Promise<void> {
  putEvidence(evidence, piece.program.bytes);
  const s = new Script();
  s.present(piece.doc);
  const e = s.add({ call: 'export', doc: String(piece.doc['id']), out, video: { codec: 'web' } });
  const r = await runShow(bin, scenario({ evidence, doc: String(piece.doc['id']), calls: s.calls, ...(planted ? { planted } : {}) }), `the web export${planted ? ` (planted ${planted})` : ''}`);
  presented(r[0], 'the exported piece');
  expect(r[e]!['outcome'], `the web export delivers the bundle: ${show(r[e])}`).toBe('exported');
}
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css' };
export async function serve(root: string): Promise<{ origin: string; stop: () => Promise<void> }> {
  const base = resolve(root);
  const server: Server = createServer((q, r) => {
    const rel = decodeURIComponent((q.url ?? '/').split('?')[0]!).replace(/^\/+/, '') || 'index.html';
    const file = resolve(base, rel);
    let body: Buffer | null = null;
    if (file.startsWith(base + sep)) { try { body = readFileSync(file); } catch { body = null; } }
    if (!body) { r.statusCode = 404; r.end(); return; }
    r.setHeader('content-type', body.length >= 4 && body.readUInt32BE(0) === 0x0061736d ? 'application/wasm' : (TYPES[extname(file)] ?? 'application/octet-stream'));
    r.end(body);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
  const a = server.address();
  return { origin: `http://127.0.0.1:${typeof a === 'object' && a ? a.port : 0}`, stop: () => new Promise<void>((done) => { server.closeAllConnections(); server.close(() => done()); }) };
}

type Cdp = { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown>; error?: { message: string }; sessionId?: string };
export class Chrome {
  private n = 0;
  private readonly pending = new Map<number, { done: (r: Record<string, unknown>) => void; fail: (e: Error) => void }>();
  private readonly ws: WebSocket;
  private readonly profile: string;
  private constructor(ws: WebSocket, profile: string) {
    this.ws = ws;
    this.profile = profile;
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data)) as Cdp;
      if (m.id === undefined) return;
      const p = this.pending.get(m.id);
      this.pending.delete(m.id);
      if (m.error) p?.fail(Error(m.error.message)); else p?.done(m.result ?? {});
    });
  }
  static async open(pin: string): Promise<Chrome> {
    if (!existsSync(CHROME)) blocked(`no Google Chrome at ${CHROME}; the web player plays in headless Chrome with WebGPU. Unblock: install Chrome there or set CHROME_BIN`);
    const profile = mkdtempSync(join(tmpdir(), 'deep-277-chrome-'));
    const chrome = spawn(CHROME, [
      '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain', '--password-store=basic',
      '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', `--ignore-certificate-errors-spki-list=${pin}`,
      `--user-data-dir=${profile}`, 'about:blank',
    ], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
    if (chrome.pid) groups.add(chrome.pid);
    const url = await within<string>(120_000, `${CHROME} opens its DevTools port`, (settle, fail) => { // deadline: headless Chrome prints its DevTools address at start
      let text = '';
      const read = (d: string): void => { text += d; const m = text.match(/DevTools listening on (ws:\/\/\S+)/); if (m) settle(m[1]!); };
      chrome.stderr!.setEncoding('utf8').on('data', read);
      chrome.once('exit', (c) => fail(Error(`BLOCKED: ${CHROME} exited ${String(c)} before its DevTools port opened: ${text.slice(-800)}`)));
      return () => { chrome.stderr!.off('data', read); };
    });
    const ws = new WebSocket(url);
    await within<void>(30_000, 'the DevTools connection opens', (settle, fail) => { // deadline: a local socket opens at once or never
      ws.addEventListener('open', () => settle());
      ws.addEventListener('error', () => fail(Error(`BLOCKED: no DevTools connection at ${url}`)));
      return () => undefined;
    });
    return new Chrome(ws, profile);
  }
  send(method: string, params: Record<string, unknown> = {}, session = '', ms = 60_000): Promise<Record<string, unknown>> { // deadline: a DevTools call answers at once unless it awaits the page
    const id = ++this.n;
    return within<Record<string, unknown>>(ms, `DevTools ${method}`, (settle, fail) => { // deadline: ms bounds the call
      this.pending.set(id, { done: settle, fail });
      this.ws.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
      return () => { this.pending.delete(id); };
    });
  }
  async tab(url: string): Promise<Tab> {
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank' }) as { targetId: string };
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
    const tab = new Tab(this, sessionId, targetId);
    await this.send('Page.enable', {}, sessionId);
    await this.send('Runtime.enable', {}, sessionId);
    await this.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }, sessionId);
    await this.send('Page.navigate', { url }, sessionId);
    return tab;
  }
  async close(): Promise<void> {
    await this.send('Browser.close').catch(() => undefined);
    this.ws.close();
    rmSync(this.profile, { recursive: true, force: true });
  }
}
export class Tab {
  private readonly chrome: Chrome;
  private readonly session: string;
  readonly target: string;
  constructor(chrome: Chrome, session: string, target: string) { this.chrome = chrome; this.session = session; this.target = target; }
  async evaluate<T>(expression: string, ms = 60_000): Promise<T> { // deadline: a script in the page answers at once unless it waits
    const r = await this.chrome.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: false }, this.session, ms);
    const thrown = r['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (thrown) throw Error(`a script in the page threw: ${thrown.text ?? ''} ${thrown.exception?.description ?? ''}`);
    return (r['result'] as { value?: T } | undefined)?.value as T;
  }
  until<T>(condition: string, ms: number): Promise<T | null> {
    return this.evaluate<T | null>(`new Promise((done) => { const end = performance.now() + ${ms}; const look = async () => { let v = null; try { v = await (${condition}); } catch (e) { v = null; }
      if (v !== null && v !== undefined && v !== false) done(v); else if (performance.now() > end) done(null); else setTimeout(look, 10); }; look(); })`, ms + 30_000); // deadline: the page's own bound, and 30 s more
  }
  async ready(): Promise<void> {
    const ok = await this.until<boolean>(`(() => { const p = document.querySelector('deep-player'); return !!(p && p.ready === true); })()`, 180_000); // deadline: the player loads its bundle once
    if (ok) return;
    const gpu = await this.evaluate<string>(`(async () => !navigator.gpu ? 'no navigator.gpu' : (await navigator.gpu.requestAdapter()) ? '' : 'no adapter')()`).catch((e: Error) => e.message);
    if (gpu) blocked(`Chrome at ${CHROME} offers no WebGPU here (${gpu}). Unblock: run on a Mac whose headless Chrome gives a WebGPU adapter`);
    expect(ok, 'the web player (<deep-player>) is ready within 180 s').toBe(true);
  }
  async joinByClick(): Promise<void> {
    const b = await this.until<{ x: number; y: number; w: number; h: number }>(`(() => { const b = document.querySelector('[data-deep-join] button'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`, 60_000); // deadline: a ready player draws its prompt at once
    expect(b, 'the web player draws its own Join prompt with a button').not.toBeNull();
    const [x, y] = [b!.x + b!.w / 2, b!.y + b!.h / 2];
    await this.chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }, this.session);
    await this.chrome.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }, this.session);
    await this.chrome.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 }, this.session);
  }
  static readonly MATCH = `(async () => { const v = await document.querySelector('deep-player').probe(); return v && v.match ? JSON.parse(JSON.stringify(v.match)) : null; })()`;
  match(): Promise<JsonObject | null> { return this.evaluate<JsonObject | null>(Tab.MATCH); }
  matchWhen(test: string, ms: number): Promise<JsonObject | null> {
    return this.until<JsonObject>(`(async () => { const m = await ${Tab.MATCH}; return m && (${test}) ? m : null; })()`, ms);
  }
  private async window(state: 'minimized' | 'normal'): Promise<void> {
    const { windowId } = await this.chrome.send('Browser.getWindowForTarget', { targetId: this.target }) as { windowId: number };
    await this.chrome.send('Browser.setWindowBounds', { windowId, bounds: { windowState: state } });
  }
  async hide(): Promise<void> {
    await this.window('minimized');
    const hidden = await this.until<boolean>(`document.visibilityState === 'hidden'`, 5_000); // deadline: a minimized window's page is hidden at once
    if (!hidden) blocked('headless Chrome kept the web player\'s page visible with its window minimized, so this machine can\'t hide the tab');
  }
  async show(): Promise<void> {
    await this.window('normal');
    await this.chrome.send('Target.activateTarget', { targetId: this.target });
    const shown = await this.until<boolean>(`document.visibilityState === 'visible'`, 5_000); // deadline: a restored window's page is visible at once
    expect(shown, 'the web player\'s page is visible again once its window is restored').toBe(true);
  }
  pageWait(ms: number): Promise<void> {
    return this.evaluate<void>(`new Promise((done) => setTimeout(done, ${ms}))`, ms + 30_000); // deadline: the page's wait, and 30 s more
  }
  async close(): Promise<void> { await this.chrome.send('Target.closeTarget', { targetId: this.target }).catch(() => undefined); }
}
