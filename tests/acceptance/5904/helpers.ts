import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import {
  DOC_SIZE, GAME, KEYS, LEVEL_NAMES, PADS, PROBE, TRANSITION, controlBox, gameOf, layoutProbe, pauseButton, zoneCentre, type Action, type Game, type Obj, type Offsets,
} from './game.ts';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 3_600_000;
export const AC = {
  1: 'AC1 #5904.e244fa22', 2: 'AC2 #5904.bbf220e8', 3: 'AC3 #5904.ccbdad90', 4: 'AC4 #5904.1e5a574e',
  5: 'AC5 #5904.12d3710f', 6: 'AC6 #5904.3b49d531', 7: 'AC7 #5904.7b9ceaf1', 8: 'AC8 #5904.bd33debf',
} as const;

const redact = (s: string): string => s.replaceAll(homedir(), '~');
export const show = (v: unknown, n = 1200): string => redact((JSON.stringify(v) ?? 'undefined').slice(0, n));
export const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
const blocked = (why: string): never => expect.fail(`BLOCKED: ${redact(why)}; this is not a pass`);

export function none(failures: readonly string[], what: string): void {
  expect(failures.slice(0, 12), `${what}: ${failures.length} failures`).toEqual([]);
}
export function failsNaming(failures: readonly string[], named: readonly string[], what: string): void {
  expect(failures.length, `${what}: the criterion's judgement fails the planted program`).toBeGreaterThan(0);
  expect(failures.some((f) => named.every((n) => f.includes(n))), `${what}: a failure names ${named.join(' and ')}; the failures:\n  ${failures.slice(0, 8).join('\n  ')}`).toBe(true);
}

const folders: string[] = [];
const children: ChildProcess[] = [];
const closers: (() => Promise<unknown>)[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-5904-${tag}-`)));
  folders.push(dir);
  return dir;
}
const gone = (child: ChildProcess): boolean => child.exitCode !== null || child.signalCode !== null;
async function stopped(child: ChildProcess, group = false): Promise<void> {
  if (gone(child) || !child.pid) return;
  const exited = new Promise((done) => child.once('exit', done));
  try { process.kill(group ? -child.pid : child.pid, 'SIGKILL'); } catch { return; }
  await exited;
}
afterAll(async () => {
  for (const close of closers.splice(0).reverse()) await close().catch(() => undefined);
  for (const child of children.splice(0)) await stopped(child);
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}, TIMEOUT);
const once = <T>(make: () => T): (() => T) => { let made: { value: T } | undefined; return () => (made ??= { value: make() }).value; };

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const TOOLCHAIN = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
function built(name: string, args: string[]): string {
  const env = { ...process.env, PATH: `${TOOLCHAIN}:${process.env['PATH'] ?? ''}`, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const run = spawnSync('cargo', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  expect(run.status, `cargo ${args.join(' ')} builds ${name}: ${redact(run.error?.message ?? (run.stderr ?? '').split('\n').filter((l) => /error/.test(l)).slice(0, 12).join('\n'))}`).toBe(0);
  const bin = join(tempDir('bin'), name);
  copyFileSync(join(TARGET, 'debug', name), bin);
  return bin;
}
const showBin = once(() => built('deep-show', ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full']));
const driveBin = once(() => built('deep-drive', ['build', '--locked', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants']));

const SESSION = { id: 'sess-5904', thread: 'thread-5904', name: 'Test agent: the game shell', process: { pid: 4100, start: 1_000 } };
const PROCESSES = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
function runShow(doc: string, files: Map<string, Buffer>, calls: Obj[], what: string, planted?: string): Obj[] {
  const evidence = tempDir('evidence');
  for (const [sha, bytes] of files) {
    mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
    writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  }
  const scenario = {
    evidence, sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: SESSION.process } }, processes: PROCESSES,
    panels: { main: { rect: [0, 0, ...DOC_SIZE] } }, docs: { [doc]: { panel: 'main' } }, ...(planted ? { planted } : {}), calls,
  };
  const run = spawnSync(showBin(), ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 900_000, killSignal: 'SIGKILL' });
  const answer = JSON.parse((run.stdout ?? '').split('\n').find((l) => l !== '') ?? 'null') as Obj | null;
  expect(answer?.['ok'], `${what}: deep-show run takes the scenario${planted ? `, planted ${planted}` : ''}: ${show(answer)} ${redact((run.stderr ?? '').slice(-600))}`).toBe(true);
  return answer!['replies'] as Obj[];
}
const present = (document: Obj): Obj => ({ call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: document['id'], document, include: ['issues'] });
function presented(reply: Obj, what: string): void {
  expect(reply['outcome'], `${what} is presented: ${show(reply, 2000)}`).toBe('presented');
}

export const game = once((): Game => {
  const { document, files, items } = layoutProbe();
  const [, queried] = runShow(PROBE, files, [
    { call: 'deep_show', session: SESSION.id, doc: PROBE, document, include: ['issues'] },
    { call: 'deep_query', session: SESSION.id, doc: PROBE, what: 'logic', items, steps: [] },
  ], 'the layout probe');
  return gameOf(Object.fromEntries(items.map((id): [string, Offsets] => [id, (region, name) => {
    const entries = (queried?.['logic']?.[id]?.['region_map']?.['entries'] ?? []) as Obj[];
    const entry = entries.find((e) => e['region'] === region && e['name'] === name);
    expect(entry, `${id}'s region map has ${region} ${name}: ${show(queried)}`).toBeDefined();
    return Number(entry!['offset']);
  }])));
});

const served = once(() => tempDir('served'));
let exports = 0;
export interface Exported { reply: Obj; folder: string }
export function exported(planted?: string): Exported {
  const { document, files } = game();
  const folder = join(served(), `bundle-${exports++}`);
  const replies = runShow(GAME.doc, files, [present(document), { call: 'export', doc: GAME.doc, out: folder, video: { codec: 'web' }, track: [] }], 'the fixture game\'s web export', planted);
  presented(replies[0]!, 'the fixture game');
  return { reply: replies[1]!, folder };
}
export const shipped = once(() => exported());
function bundle(planted?: string): string {
  const { reply, folder } = planted ? exported(planted) : shipped();
  expect(reply['outcome'], `the fixture game exports to the web player: ${show(reply, 2000)}`).toBe('exported');
  return folder;
}

export function determinism(inputs: Obj[], size: readonly number[], calls: { steps: number; golden: (string | null)[] }[]): Obj[] {
  const { document, files } = game();
  const replies = runShow(GAME.doc, files, [present(document), ...calls.map(({ steps, golden }) => ({
    call: 'logic', doc: GAME.doc, steps, inputs, size, check: 'logic.determinism', compare: 'web', web: { step_hashes: { [GAME.item]: golden } },
  }))], 'logic.determinism on the fixture game');
  presented(replies[0]!, 'the fixture game');
  return replies.slice(1).map((reply) => {
    expect(reply['check']?.['kind'], `logic.determinism with compare: web reads the fixture game's shell and answers its check: ${show(reply)}`).toBe('logic.determinism');
    return reply['check'] as Obj;
  });
}

const replica = once(async () => {
  const dir = tempDir('replica');
  mkdirSync(join(dir, 'home'));
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: join(dir, 'home') };
  delete env['DEEP_DRIVE_PLANT'];
  const child = spawn(driveBin(), ['--out', dir], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'ignore'] });
  children.push(child);
  const waiting: ((line: Obj) => void)[] = [];
  let ended: Obj | undefined;
  let buffer = '';
  child.stdout!.setEncoding('utf8').on('data', (d: string) => {
    buffer += d;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) { waiting.shift()?.(JSON.parse(buffer.slice(0, i)) as Obj); buffer = buffer.slice(i + 1); }
  });
  const end = (why: Obj): void => { ended ??= why; for (const wake of waiting.splice(0)) wake(ended); };
  child.on('exit', (code, signal) => end({ exited: signal ?? code }));
  child.on('error', (e) => end({ exited: e.message }));
  const next = (): Promise<Obj> => new Promise((done) => { if (ended) done(ended); else waiting.push(done); });
  const ready = await next();
  expect(ready['ready'], `the replica starts: ${show(ready)}`).toBe(true);
  return (call: Obj): Promise<Obj> => { const reply = next(); child.stdin!.write(`${JSON.stringify(call)}\n`); return reply; };
});

export interface Row { step: number; screen: string | null; level: number; level_step: number; paused: boolean; unlocked: boolean[]; done: boolean[]; focus: string | null; layers: string[]; focus_stack: Obj[]; hash: string }
export interface Played { rows: Row[]; track: Obj[]; entered: Obj[]; carry: Obj[]; refusals: Obj[] }
export interface PagePlayed extends Played { inputs: Obj[]; size: [number, number]; arrays: Record<string, unknown> }
const playedOf = (shell: Obj): Played => ({ rows: shell['steps'] as Row[], track: shell['track'] as Obj[], entered: shell['entered'] as Obj[], carry: shell['carry'] as Obj[], refusals: shell['refusals'] as Obj[] });

export async function inReplica(inputs: Obj[], size: readonly number[], steps: number): Promise<Played> {
  const { document, files } = game();
  const assets = Object.fromEntries([...files].map(([sha, bytes]) => [sha, bytes.toString('base64')]));
  const reply = await (await replica())({ call: 'play', document, assets, seed: 5904, shell: { journey: 'inputs', inputs, steps, size } });
  const shell = reply['shell'] as Obj | undefined;
  expect(Array.isArray(shell?.['steps']), `the replica plays the inputs the page recorded: ${show(reply)}`).toBe(true);
  expect([shell!['refused'] ?? null, shell!['steps'].length], `the replica refuses nothing and runs ${steps} shell steps: ${show(shell!['refused'])}`).toEqual([null, steps]);
  return playedOf(shell!);
}

const COMPARED = ['screen', 'level', 'level_step', 'focus', 'hash'] as const;
const levelName = (level: number): string => LEVEL_NAMES[level] ?? 'no level';
export function rowFailures(page: readonly Row[], theirs: readonly Row[]): string[] {
  return page.flatMap((row, i) => COMPARED.filter((f) => !same(row[f], theirs[i]?.[f])).map((f) => {
    const on = theirs[i]!.level >= 0 ? `in ${levelName(theirs[i]!.level)}` : `on the ${String(theirs[i]!.screen)} screen`;
    return `${on}, step ${i}: ${f} is ${show(row[f])} in the web player and ${show(theirs[i]?.[f])} in the replica`;
  }));
}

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
interface Message { id?: number; result?: Params; error?: { message: string }; method?: string; params?: Params; sessionId?: string }
interface Hearing { hear: (m: Message) => void; fail: (e: Error) => void }
class Protocol {
  private n = 0;
  private readonly pending = new Map<number, { done: (r: Params) => void; fail: (e: Error) => void }>();
  private readonly hearing = new Set<Hearing>();
  private constructor(private readonly ws: WebSocket) {
    ws.addEventListener('message', (event) => {
      const m = JSON.parse(String(event.data)) as Message;
      if (m.id === undefined) { for (const h of [...this.hearing]) h.hear(m); return; }
      const asked = this.pending.get(m.id);
      this.pending.delete(m.id);
      if (m.error) asked?.fail(Error(m.error.message)); else asked?.done(m.result ?? {});
    });
    ws.addEventListener('close', () => {
      const closed = Error('the DevTools connection closed');
      for (const asked of this.pending.values()) asked.fail(closed);
      for (const h of this.hearing) h.fail(closed);
      this.pending.clear();
      this.hearing.clear();
    });
  }
  event(method: string, session: string): Promise<Params> {
    return new Promise((done, fail) => {
      const h: Hearing = { hear: (m) => { if (m.method === method && m.sessionId === session) { this.hearing.delete(h); done(m.params ?? {}); } }, fail };
      this.hearing.add(h);
    });
  }
  static async connect(url: string): Promise<Protocol> {
    const ws = new WebSocket(url);
    await new Promise<void>((done, fail) => { ws.addEventListener('open', () => done()); ws.addEventListener('error', () => fail(Error(`no DevTools connection at ${url}`))); });
    return new Protocol(ws);
  }
  send(method: string, params: Params = {}, session = ''): Promise<Params> {
    const id = ++this.n;
    return new Promise((done, fail) => {
      this.pending.set(id, { done, fail: (e) => fail(Error(`${method}: ${e.message}`)) });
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
    '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', `--user-data-dir=${profile}`, 'about:blank',
  ], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
  closers.push(() => stopped(child, true));
  const url = await listening(child).catch((e: Error) => blocked(`${CHROME} opened no DevTools port: ${e.message}`));
  const cdp = await Protocol.connect(url);
  closers.push(async () => cdp.close());
  return cdp;
});
function listening(child: ChildProcess): Promise<string> {
  return new Promise((done, fail) => {
    let said = '';
    child.stderr!.setEncoding('utf8').on('data', (d: string) => {
      said = (said + d).slice(-4000);
      const url = /DevTools listening on (ws:\/\/\S+)/.exec(said)?.[1];
      if (url) done(url);
    });
    child.once('error', fail);
    child.once('exit', (code, signal) => fail(Error(`it exited (${String(signal ?? code)}) first, saying ${said.slice(-600)}`)));
  });
}

const PAGE_SHIM = `(() => {
  const real = { now: performance.now.bind(performance), raf: requestAnimationFrame.bind(window) };
  const s = { held: false, at: 0, queue: new Map(), next: 1, buttons: new Array(17).fill(0) };
  const flush = (t) => { const due = [...s.queue.values()]; s.queue.clear(); for (const f of due) f(t); };
  const pump = () => real.raf((t) => { if (!s.held) flush(t); pump(); });
  pump();
  performance.now = () => (s.held ? s.at : real.now());
  window.requestAnimationFrame = (f) => { s.queue.set(s.next, f); return s.next++; };
  window.cancelAnimationFrame = (id) => { s.queue.delete(id); };
  const pad = () => ({ id: 'Test pad', index: 0, connected: true, mapping: 'standard', timestamp: performance.now(), vibrationActuator: null,
    buttons: s.buttons.map((v) => ({ pressed: v > 0, touched: v > 0, value: v })), axes: [0, 0, 0, 0] });
  Object.defineProperty(Navigator.prototype, 'getGamepads', { configurable: true, value: () => [pad(), null, null, null] });
  const turn = () => new Promise((next) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); next(); }; c.port2.postMessage(0); });
  window.__deep5904 = {
    press(button, value) { s.buttons[button] = value; },
    hold() { s.at = real.now(); s.held = true; },
    async frames(n) { for (let i = 0; i < n; i++) { s.at += 1000 / 120; flush(s.at); await turn(); } },
  };
})();`;
const STARTED = `(async () => {
  const notices = () => [...document.querySelectorAll('[data-deep-notice]')].map((e) => (e.textContent || '').trim());
  const adapter = navigator.gpu ? navigator.gpu.requestAdapter().then((a) => !!a, () => false) : Promise.resolve(false);
  const ready = await new Promise((done) => {
    adapter.then((a) => { if (!a) done(false); });
    const failed = () => { if (document.querySelector('[data-deep-notice=""],[data-deep-notice="gpu_error"],[data-deep-notice="stopped"]')) done(false); };
    new MutationObserver(failed).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-deep-notice'] });
    failed();
    customElements.whenDefined('deep-player').then(() => {
      const p = document.querySelector('deep-player');
      p.addEventListener('ready', () => done(true), { once: true });
      if (p.ready === true) done(true);
    });
  });
  return { ready: ready || document.querySelector('deep-player')?.ready === true, adapter: await adapter, notices: notices() };
})()`;
const PAD_BUTTONS = ['south', 'east', 'west', 'north', 'l1', 'r1', 'l2', 'r2', 'select', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'];
const KEY_CODES: Record<string, [string, number]> = { ArrowDown: ['ArrowDown', 40], Enter: ['Enter', 13], Escape: ['Escape', 27], KeyC: ['c', 67], KeyF: ['f', 70], KeyX: ['x', 88] };
const CONFIRM = { keys: 'Enter', pad: 'south' } as const;
const DOWN = { keys: 'ArrowDown', pad: 'down' } as const;

export type Device = 'keys' | 'pad' | 'touch';
export class Player {
  private readonly sent: Obj[] = [];
  private constructor(private readonly cdp: Protocol, private readonly session: string, private readonly target: string, private readonly device: Device, private readonly held: boolean) {}

  static async open(folder: string, device: Device = 'keys', held = false): Promise<Player> {
    const cdp = await chrome();
    const { browserContextId } = await cdp.send('Target.createBrowserContext');
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId }) as { targetId: string };
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
    const player = new Player(cdp, sessionId, targetId, device, held);
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: DOC_SIZE[0], height: DOC_SIZE[1], deviceScaleFactor: 1, mobile: false }, sessionId);
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId);
    if (device === 'touch') await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true }, sessionId);
    if (device === 'pad' || held) await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_SHIM }, sessionId);
    const loaded = cdp.event('Page.loadEventFired', sessionId);
    await cdp.send('Page.navigate', { url: `${await web()}/${basename(folder)}/index.html` }, sessionId);
    await loaded;
    await player.started();
    return player;
  }
  async reload(): Promise<void> {
    this.sent.length = 0;
    const loaded = this.cdp.event('Page.loadEventFired', this.session);
    await this.cdp.send('Page.reload', {}, this.session);
    await loaded;
    await this.started();
  }
  private async started(): Promise<void> {
    const state = await this.evaluate<{ ready: boolean; adapter: boolean; notices: string[] }>(STARTED);
    if (!state.ready) {
      if (!state.adapter) blocked(`Chrome at ${CHROME} offers no WebGPU adapter`);
      expect.fail(`the player is ready; it shows ${show(state.notices)}`);
    }
    await this.probed();
    if (this.held) await this.evaluate('window.__deep5904.hold()');
    await this.evaluate(`(() => { const p = document.querySelector('deep-player'); p.play(); p.querySelector('canvas').focus(); })()`);
    await this.until((rows) => rows.length > 0, 'the shell runs its first step');
  }
  private async evaluate<T>(expression: string): Promise<T> {
    const r = await this.cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }, this.session);
    const thrown = r['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (thrown) throw Error(`a script in the page threw: ${thrown.exception?.description ?? thrown.text ?? ''}`);
    return (r['result'] as { value: T }).value;
  }
  private notices(): Promise<string[]> {
    return this.evaluate<string[]>(`[...document.querySelectorAll('[data-deep-notice]')].map((e) => (e.textContent || '').trim())`).catch(() => []);
  }
  private async probe(ask = ''): Promise<Obj> {
    return this.evaluate<Obj>(`(async () => JSON.parse(JSON.stringify(await document.querySelector('deep-player').probe(${ask}))))()`);
  }
  private async probed(ask = ''): Promise<Obj> {
    const shell = (await this.probe(ask))['shell'] as Obj | undefined;
    expect(Array.isArray(shell?.['steps']) && Array.isArray(shell?.['inputs']), `probe().shell gives the game shell the web player plays: ${show(shell)}; notices ${show(await this.notices())}`).toBe(true);
    return shell!;
  }
  private async pass(): Promise<void> {
    await this.evaluate(this.held ? 'window.__deep5904.frames(1)' : 'new Promise((done) => requestAnimationFrame(() => done()))');
  }
  async until(test: (rows: Row[], inputs: Obj[]) => boolean, what: string, ms = 120_000): Promise<Row> {
    const end = Date.now() + ms;
    let shell = await this.probed();
    while (!test(shell['steps'], shell['inputs']) && Date.now() < end) { await this.pass(); shell = await this.probed(); }
    expect(test(shell['steps'], shell['inputs']), `${what} within ${ms} ms; the last step run is ${show(shell['steps'])}, notices ${show(await this.notices())}`).toBe(true);
    return (shell['steps'] as Row[])[0]!;
  }
  private now(): Promise<Row> { return this.until((rows) => rows.length > 0, 'the shell holds a step'); }
  private async skip(steps: number): Promise<void> {
    if (this.held && steps > 4) await this.evaluate(`window.__deep5904.frames(${2 * (steps - 4)})`);
  }
  async toStep(step: number): Promise<Row> {
    await this.skip(step - (await this.now()).step);
    return this.until(([row]) => row!.step >= step, `the shell reaches step ${step}`, 120_000 + step * 20);
  }
  async steps(n: number): Promise<Row> { return this.toStep((await this.now()).step + n); }
  async toLevelStep(step: number): Promise<Row> {
    await this.skip(step - (await this.now()).level_step);
    return this.until(([row]) => row!.level_step >= step, `the level reaches its step ${step}`);
  }
  private async taps([x, y]: [number, number], size: [number, number]): Promise<void> {
    const box = await this.evaluate<{ left: number; top: number; width: number; height: number }>(`document.querySelector('deep-player canvas').getBoundingClientRect().toJSON()`);
    const k = Math.min(box.width / size[0], box.height / size[1]);
    const point = { x: box.left + (box.width - size[0] * k) / 2 + x * k, y: box.top + (box.height - size[1] * k) / 2 + y * k };
    await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] }, this.session);
    await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }, this.session);
  }
  async send(input: { key: string } | { pad: string } | { tap: [number, number] }): Promise<Row> {
    const { size, inputs: before } = await this.probed();
    this.sent.push(input);
    if ('key' in input) {
      const [key, windowsVirtualKeyCode] = KEY_CODES[input.key]!;
      const pressed = { key, code: input.key, windowsVirtualKeyCode };
      await this.cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...pressed }, this.session);
      await this.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...pressed }, this.session);
    } else if ('pad' in input) await this.evaluate(`window.__deep5904.press(${PAD_BUTTONS.indexOf(input.pad)}, 1)`);
    else await this.taps(input.tap, size as [number, number]);
    const row = await this.until(([last], inputs) => inputs.length > before.length && last!.step >= inputs.at(-1)!['step'], `the shell takes ${show(input)} and runs its step`);
    if (!('pad' in input)) return row;
    await this.evaluate(`window.__deep5904.press(${PAD_BUTTONS.indexOf(input.pad)}, 0)`);
    return this.steps(3);
  }
  async activate(control: string): Promise<Row> {
    if (this.device === 'touch') {
      const [w, h] = (await this.probed())['size'] as [number, number];
      const k = Math.min(w / DOC_SIZE[0], h / DOC_SIZE[1]);
      const [x, y, bw, bh] = controlBox(control);
      await this.send({ tap: [(w - DOC_SIZE[0] * k) / 2 + (x + bw / 2) * k, (h - DOC_SIZE[1] * k) / 2 + (y + bh / 2) * k] });
    } else {
      let row = await this.now();
      for (let moves = 0; row.focus !== control && moves < 8; moves++) row = await this.send(this.device === 'pad' ? { pad: DOWN.pad } : { key: DOWN.keys });
      expect(row.focus, `${this.device} move focus to ${control}: ${show(row)}`).toBe(control);
      await this.send(this.device === 'pad' ? { pad: CONFIRM.pad } : { key: CONFIRM.keys });
    }
    return this.steps(TRANSITION + 8);
  }
  async pause(): Promise<Row> {
    const size = (await this.probed())['size'] as [number, number];
    return this.send(this.device === 'pad' ? { pad: 'start' } : this.device === 'keys' ? { key: 'Escape' } : { tap: pauseButton(size) });
  }
  async act(action: Action): Promise<Row> {
    const size = (await this.probed())['size'] as [number, number];
    return this.send(this.device === 'pad' ? { pad: PADS[action] } : this.device === 'keys' ? { key: KEYS[action] } : { tap: zoneCentre(action, size) });
  }
  async seek(lastStep: number): Promise<Row> {
    await this.evaluate(`(() => { const p = document.querySelector('deep-player'); p.pause(); p.currentTime = ${(lastStep + 1) / 60}; })()`);
    return this.until(([row]) => row?.step === lastStep, `a seek to ${(lastStep + 1) / 60} s leaves step ${lastStep} the last one run`);
  }
  async records(): Promise<string[]> { return ((await this.probe())['records'] as Obj[]).map((r) => String(r['hash'])); }
  async screenshot(): Promise<Buffer> {
    return Buffer.from(String((await this.cdp.send('Page.captureScreenshot', { format: 'png' }, this.session))['data']), 'base64');
  }
  async played(): Promise<PagePlayed> {
    const shell = await this.probed(`{ shell: { from: 0, to: ${Number.MAX_SAFE_INTEGER} } }`);
    const inputs = shell['inputs'] as Obj[];
    const { rows, ...rest } = playedOf(shell);
    expect(rows.map((r) => r.step), 'the web player gives every shell step it ran, in order, once').toEqual(rows.map((_, i) => i));
    none([
      ...(inputs.length === this.sent.length ? [] : [`${inputs.length} inputs recorded, ${this.sent.length} sent`]),
      ...this.sent.flatMap((sent, i) => {
        const { step: _step, ...got } = inputs[i] ?? {};
        const near = Array.isArray(sent['tap']) && Array.isArray(got['tap']) && sent['tap'].every((v: number, j: number) => Math.abs(v - got['tap'][j]) <= 1);
        return near || same(got, sent) ? [] : [`input ${i} is ${show(got)}, the test sent ${show(sent)}`];
      }),
    ], 'the inputs the web player recorded are the ones the test sent');
    return { ...rest, rows, inputs, size: shell['size'], arrays: shell['arrays'] };
  }
  async close(): Promise<void> { await this.cdp.send('Target.closeTarget', { targetId: this.target }); }
}

export async function playing<T>(o: { planted?: string; device?: Device; held?: boolean }, use: (player: Player) => Promise<T>): Promise<T> {
  const player = await Player.open(bundle(o.planted), o.device, o.held);
  try { return await use(player); } finally { await player.close().catch(() => undefined); }
}
