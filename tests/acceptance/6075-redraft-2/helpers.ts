import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { once as onceEvent } from 'node:events';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { DOC, DOC_SIZE, KEYS, LEVEL_POLICY, MOVES_SCRIPT, PRESSES, PROGRAM, PROGRAM_SHA, actionOfKey, pressAt, type Obj } from './level.ts';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 3_600_000;
export const AC1 = 'AC1 #6075.e05b13e6';
export const AC2 = 'AC2 #6075.f101d52b';
export const SIZE: [number, number] = [1512, 982];
export const PLANT = 'actions-as-written';

const redact = (s: string): string => s.replaceAll(homedir(), '~');
export const show = (v: unknown, n = 1200): string => redact((JSON.stringify(v) ?? 'undefined').slice(0, n));
const blocked = (why: string): never => expect.fail(`BLOCKED: ${redact(why)}; this is not a pass`);

export function none(failures: readonly string[], what: string): void {
  expect(failures.slice(0, 12), `${what}: ${failures.length} failures`).toEqual([]);
}
const word = (text: string): RegExp => new RegExp(`(^|[^0-9A-Za-z_])${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^0-9A-Za-z_])`);
export function failsNaming(failures: readonly string[], named: readonly string[], what: string): void {
  expect(failures.length, `${what}: the criterion's judgement fails the planted program`).toBeGreaterThan(0);
  expect(failures.some((f) => named.every((n) => word(n).test(f))), `${what}: a failure names ${named.join(' and ')}; the failures:\n  ${failures.slice(0, 8).join('\n  ')}`).toBe(true);
}

const folders: string[] = [];
const children: ChildProcess[] = [];
const closers: (() => Promise<unknown>)[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-6075r2-${tag}-`)));
  folders.push(dir);
  return dir;
}
const gone = (child: ChildProcess): boolean => child.exitCode !== null || child.signalCode !== null;
function bounded<T>(wait: Promise<T>, ms: number, otherwise: T): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<T>((done) => { timer = setTimeout(() => done(otherwise), ms); }); // deadline: turns a wait that never ends into a failure
  return Promise.race([wait, late]).finally(() => clearTimeout(timer));
}
async function stopped(child: ChildProcess, grace: number, group = false): Promise<void> {
  if (gone(child)) return;
  const exited = onceEvent(child, 'exit').then(() => true);
  if (grace > 0 && await bounded(exited, grace, false)) return;
  if (gone(child) || !child.pid) return;
  try { process.kill(group ? -child.pid : child.pid, 'SIGKILL'); } catch { return; }
  await bounded(exited, 5_000, false);
}
afterAll(async () => {
  for (const close of closers.splice(0).reverse()) await close().catch(() => undefined);
  for (const child of children.splice(0)) await stopped(child, 0);
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}, TIMEOUT);
export const once = <T>(make: () => T): (() => T) => { let made: { value: T } | undefined; return () => (made ??= { value: make() }).value; };

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const TOOLCHAIN = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
function built(name: string, args: string[]): string {
  const path = existsSync(TOOLCHAIN) ? `${TOOLCHAIN}:${process.env['PATH'] ?? ''}` : process.env['PATH'] ?? '';
  const env = { ...process.env, PATH: path, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const run = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...args], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  expect(run.status, `scripts/lease cargo ${args.join(' ')} builds ${name}: ${redact(run.error?.message ?? (run.stderr ?? '').split('\n').filter((l) => /error/.test(l)).slice(0, 12).join('\n'))}`).toBe(0);
  const bin = join(tempDir('bin'), name);
  copyFileSync(join(TARGET, 'debug', name), bin);
  return bin;
}
const driveBin = once(() => built('deep-drive', ['build', '--locked', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants']));
export const showBin = once(() => built('deep-show', ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full']));

export interface Row { step: number; screen: unknown; level: number; levelStep: number; hash: string }
const rowsOf = (steps: Obj[]): Row[] => steps.map((r) => ({
  step: Number(r['step']), screen: r['screen'] ?? null,
  level: r['level'] === null || r['level'] === undefined ? -1 : Number(r['level']),
  levelStep: r['level_step'] === null || r['level_step'] === undefined ? -1 : Number(r['level_step']),
  hash: String(r['hash']),
}));

export interface Played { rows: Row[]; reply: Obj }
export async function replica(plant?: string): Promise<(document: Obj) => Promise<Played>> {
  const dir = tempDir('replica');
  mkdirSync(join(dir, 'home'));
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: join(dir, 'home') };
  delete env['DEEP_DRIVE_PLANT'];
  if (plant) env['DEEP_DRIVE_PLANT'] = plant;
  const child = spawn(driveBin(), ['--out', dir], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'ignore'] });
  children.push(child);
  const lines = createInterface({ input: child.stdout! })[Symbol.asyncIterator]();
  const exited = onceEvent(child, 'exit').then((): Obj => ({ exited: true }));
  const next = async (): Promise<Obj> => {
    const line = lines.next().then((r): Obj => {
      if (r.done) return { exited: true };
      try { return JSON.parse(r.value) as Obj; } catch { return { unparsed: String(r.value).slice(0, 400) }; }
    });
    return bounded(Promise.race([line, exited]), 900_000, { timed_out: true });
  };
  const ready = await next();
  expect(ready['ready'], `deep-drive starts${plant ? ` with DEEP_DRIVE_PLANT=${plant}` : ''}: ${show(ready)}`).toBe(true);
  return async (document: Obj): Promise<Played> => {
    const reply = next();
    child.stdin!.write(`${JSON.stringify({
      call: 'play', document, assets: { [PROGRAM_SHA]: PROGRAM.toString('base64') }, seed: 6075,
      shell: { journey: 'moves', moves: MOVES_SCRIPT, device: 'keys', size: SIZE, level: LEVEL_POLICY },
    })}\n`);
    const answer = await reply;
    const shell = answer['shell'] as Obj | undefined;
    expect(Array.isArray(shell?.['steps']) && (shell!['refused'] ?? null) === null && (shell!['stopped'] ?? null) === null, `the replica plays the journey with keys, refusing and stopping nothing: ${show(answer, 2400)}`).toBe(true);
    return { rows: rowsOf(shell!['steps'] as Obj[]), reply: shell! };
  };
}

export const levelRows = (rows: readonly Row[]): Row[] => rows.filter((r) => r.level === 0);
export const lastLevelStep = (rows: readonly Row[]): number => Math.max(-1, ...levelRows(rows).map((r) => r.levelStep));
export const leftLevel = (rows: readonly Row[]): boolean => {
  const i = rows.findIndex((r) => r.level === 0);
  return i >= 0 && rows.slice(i).some((r) => r.level !== 0);
};

export function hashFailures(asWritten: readonly Row[], reordered: readonly Row[], actionAt: (row: Row) => string = (row) => pressAt(row.levelStep)?.action ?? 'no action'): string[] {
  const n = Math.min(asWritten.length, reordered.length);
  const i = asWritten.slice(0, n).findIndex((row, k) => row.hash !== reordered[k]!.hash);
  if (i >= 0) {
    const row = asWritten[i]!;
    return [`step ${row.step} (level step ${row.levelStep}): the full-state hash is ${row.hash} with the actions as written and ${reordered[i]!.hash} with them reordered; the action pressed last: ${actionAt(row)}`];
  }
  if (asWritten.length !== reordered.length) {
    const row = (asWritten.length > n ? asWritten : reordered)[n]!;
    return [`step ${row.step} (level step ${row.levelStep}): only one run reaches it; the run with the actions as written has ${asWritten.length} rows, the reordered one ${reordered.length}; the action pressed last: ${actionAt(row)}`];
  }
  return [];
}

const SESSION = { id: 'sess-6075', thread: 'thread-6075', name: 'Test agent: the logic level', process: { pid: 4100, start: 1_000 } };
const PROCESSES = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
const served = once(() => tempDir('served'));
let exports = 0;
export function exported(document: Obj, what: string): string {
  const folder = join(served(), `bundle-${exports++}`);
  const evidence = tempDir('evidence');
  const stored = join(evidence, PROGRAM_SHA.slice(0, 2), PROGRAM_SHA.slice(2));
  mkdirSync(dirname(stored), { recursive: true });
  writeFileSync(stored, PROGRAM);
  const scenario = {
    evidence, sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: SESSION.process } }, processes: PROCESSES,
    panels: { main: { rect: [0, 0, ...DOC_SIZE] } }, docs: { [DOC]: { panel: 'main' } },
    calls: [
      { call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: DOC, document, include: ['issues'] },
      { call: 'export', doc: DOC, out: folder, video: { codec: 'web' }, track: [] },
    ],
  };
  const run = spawnSync(showBin(), ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 900_000, killSignal: 'SIGKILL' });
  const answer = JSON.parse((run.stdout ?? '').split('\n').find((l) => l !== '') ?? 'null') as Obj | null;
  expect(answer?.['ok'], `${what}: deep-show run takes the scenario: ${show(answer)} ${redact((run.stderr ?? '').slice(-600))}`).toBe(true);
  const [presented, exportedReply] = answer!['replies'] as Obj[];
  expect(presented?.['outcome'], `${what} is presented: ${show(presented, 2000)}`).toBe('presented');
  expect(exportedReply?.['outcome'], `${what} exports to the web player: ${show(exportedReply, 2000)}`).toBe('exported');
  return folder;
}

const web = once(async () => {
  const root = served();
  const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png' };
  const server: Server = createServer((ask, answer) => {
    const file = resolve(root, decodeURIComponent((ask.url ?? '/').split('?')[0]!).replace(/^\/+/, ''));
    if (!file.startsWith(root + sep) || !existsSync(file)) { answer.writeHead(404).end(); return; }
    answer.writeHead(200, { 'content-type': types[file.slice(file.lastIndexOf('.'))] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    answer.end(readFileSync(file));
  });
  server.listen(0, '127.0.0.1');
  await onceEvent(server, 'listening');
  closers.push(() => new Promise((done) => { server.closeAllConnections(); server.close(done); }));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

type Params = Record<string, unknown>;
class Protocol {
  private n = 0;
  private readonly pending = new Map<number, { done: (r: Params) => void; fail: (e: Error) => void }>();
  private constructor(private readonly ws: WebSocket) {
    ws.addEventListener('message', (event) => {
      const m = JSON.parse(String(event.data)) as { id?: number; result?: Params; error?: { message: string } };
      const asked = m.id === undefined ? undefined : this.pending.get(m.id);
      if (m.id !== undefined) this.pending.delete(m.id);
      if (m.error) asked?.fail(Error(m.error.message)); else asked?.done(m.result ?? {});
    });
  }
  static async connect(url: string): Promise<Protocol> {
    const ws = new WebSocket(url);
    await new Promise<void>((done, fail) => { ws.addEventListener('open', () => done()); ws.addEventListener('error', () => fail(Error(`no DevTools connection at ${url}`))); });
    return new Protocol(ws);
  }
  send(method: string, params: Params = {}, session = '', ms = 120_000): Promise<Params> {
    const id = ++this.n;
    return new Promise((done, fail) => {
      const late = setTimeout(() => { this.pending.delete(id); fail(Error(`${method}: no answer within ${ms} ms`)); }, ms); // deadline: a DevTools reply that never comes fails the call
      this.pending.set(id, { done: (r) => { clearTimeout(late); done(r); }, fail: (e) => { clearTimeout(late); fail(e); } });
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
    '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', `--user-data-dir=${profile}`, 'about:blank',
  ], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
  closers.push(() => stopped(child, 5_000, true));
  const listening = (async (): Promise<string | undefined> => {
    for await (const line of createInterface({ input: child.stderr! })) {
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(String(line));
      if (m) return m[1];
    }
    return undefined;
  })();
  const url = await bounded(listening, 180_000, undefined);
  if (!url) blocked(`${CHROME} announced no DevTools endpoint within 180 s`);
  const cdp = await Protocol.connect(url!);
  closers.push(async () => { await cdp.send('Browser.close', {}, '', 5_000).catch(() => undefined); cdp.close(); });
  return cdp;
});

const HELD_CLOCK = `(() => {
  const real = { now: performance.now.bind(performance), raf: requestAnimationFrame.bind(window) };
  const s = { held: false, at: 0, queue: new Map(), next: 1 };
  const flush = (t) => { const due = [...s.queue.values()]; s.queue.clear(); for (const f of due) f(t); };
  const pump = () => real.raf((t) => { if (!s.held) flush(t); pump(); });
  pump();
  const turn = () => new Promise((next) => { const c = new MessageChannel(); c.port1.onmessage = () => next(); c.port2.postMessage(0); });
  performance.now = () => (s.held ? s.at : real.now());
  window.requestAnimationFrame = (f) => { s.queue.set(s.next, f); return s.next++; };
  window.cancelAnimationFrame = (id) => { s.queue.delete(id); };
  window.__deep6075 = {
    hold() { s.at = real.now(); s.held = true; },
    async frames(n) { for (let i = 0; i < n; i++) { s.at += 1000 / 120; flush(s.at); await turn(); } },
    async ready(ms) {
      const end = real.now() + ms;
      await customElements.whenDefined('deep-player');
      const p = document.querySelector('deep-player');
      while (p && p.ready !== true && real.now() < end) await new Promise((next) => real.raf(next));
      return p?.ready === true;
    },
  };
})();`;
const KEY_CODES: Record<string, [string, number]> = {
  ArrowDown: ['ArrowDown', 40], Enter: ['Enter', 13], KeyA: ['a', 65], KeyD: ['d', 68], KeyF: ['f', 70],
};

export interface PagePlayed { rows: Row[]; inputs: Obj[] }
const LEVEL_WAIT = Math.max(...PRESSES.map((p) => p.at)) + 240;
class Page {
  private constructor(private readonly cdp: Protocol, private readonly session: string, private readonly target: string) {}

  static async open(folder: string): Promise<Page> {
    const cdp = await chrome();
    const { browserContextId } = await cdp.send('Target.createBrowserContext');
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId }) as { targetId: string };
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
    const page = new Page(cdp, sessionId, targetId);
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: DOC_SIZE[0], height: DOC_SIZE[1], deviceScaleFactor: 1, mobile: false }, sessionId);
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId);
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: HELD_CLOCK }, sessionId);
    await cdp.send('Page.navigate', { url: `${await web()}/${basename(folder)}/index.html` }, sessionId);
    await page.started();
    return page;
  }
  private async started(): Promise<void> {
    const ready = await this.evaluate<boolean>('window.__deep6075.ready(300000)').catch(() => false);
    if (!ready) {
      const adapter = await this.evaluate<boolean>('(async () => !!(await navigator.gpu?.requestAdapter()))()').catch(() => false);
      if (!adapter) blocked(`Chrome at ${CHROME} offers no WebGPU adapter`);
      expect.fail('the player is ready within 300 s');
    }
    await this.shell();
    await this.evaluate('window.__deep6075.hold()');
    await this.evaluate(`(() => { const p = document.querySelector('deep-player'); p.play(); p.querySelector('canvas').focus(); })()`);
    await this.until((rows) => rows.length > 0, 'the shell runs its first step');
  }
  private async evaluate<T>(expression: string): Promise<T> {
    const r = await this.cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }, this.session, 900_000);
    const thrown = r['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (thrown) throw Error(`a script in the page threw: ${thrown.exception?.description ?? thrown.text ?? ''}`);
    return (r['result'] as { value: T }).value;
  }
  private async shell(ask = ''): Promise<Obj> {
    const probed = await this.evaluate<Obj>(`(async () => JSON.parse(JSON.stringify(await document.querySelector('deep-player').probe(${ask}))))()`);
    const shell = probed['shell'] as Obj | undefined;
    expect(Array.isArray(shell?.['steps']) && Array.isArray(shell?.['inputs']), `probe().shell gives the game shell the web player plays: ${show(shell)}`).toBe(true);
    return shell!;
  }
  private async until(test: (rows: Obj[], inputs: Obj[]) => boolean, what: string, frames = 2_000): Promise<Obj> {
    let shell = await this.shell();
    for (let n = 0; !test(shell['steps'], shell['inputs']) && n < frames; n++) { await this.evaluate('window.__deep6075.frames(1)'); shell = await this.shell(); }
    expect(test(shell['steps'], shell['inputs']), `${what} within ${frames} frames; the last step run is ${show(shell['steps'])}`).toBe(true);
    return (shell['steps'] as Obj[])[0]!;
  }
  private now(): Promise<Obj> { return this.until((rows) => rows.length > 0, 'the shell holds a step'); }
  private toStep(step: number): Promise<Obj> {
    return this.until(([row]) => Number(row!['step']) >= step, `the shell reaches step ${step}`, 4 * step + 2_000);
  }
  private toLevelStep(k: number): Promise<Obj> {
    return this.until(([row]) => Number(row!['level']) === 0 && Number(row!['level_step']) >= k, `level 1 reaches its step ${k}`, 4 * k + 2_000);
  }
  private async send(key: string): Promise<Obj> {
    const { inputs: before } = await this.shell();
    const [name, windowsVirtualKeyCode] = KEY_CODES[key]!;
    const pressed = { key: name, code: key, windowsVirtualKeyCode };
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...pressed }, this.session);
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...pressed }, this.session);
    return this.until(([last], inputs) => inputs.length > before.length && Number(last!['step']) >= Number(inputs.at(-1)!['step']), `the shell takes ${key} and runs its step`);
  }
  async journey(): Promise<PagePlayed> {
    let row = await this.now();
    for (let n = 0; row['focus'] !== 'start_button' && n < 4; n++) row = await this.send('ArrowDown');
    expect(row['focus'], `keys move focus to start_button: ${show(row)}`).toBe('start_button');
    await this.send('Enter');
    for (const press of PRESSES) {
      await this.toLevelStep(press.at - 1);
      await this.send(KEYS[press.action]);
    }
    await this.until(([last]) => Number(last!['level']) !== 0, 'level 1 is done and left', 4 * LEVEL_WAIT);
    await this.toStep(Number((await this.now())['step']) + 8);
    return this.played();
  }
  async replay(inputs: readonly Obj[], rows: number): Promise<PagePlayed> {
    for (const input of inputs) {
      await this.toStep(Number(input['step']) - 1);
      await this.send(String(input['key']));
    }
    await this.toStep(rows - 1);
    return this.played();
  }
  private async played(): Promise<PagePlayed> {
    const shell = await this.shell(`{ shell: { from: 0, to: ${Number.MAX_SAFE_INTEGER} } }`);
    const rows = rowsOf(shell['steps'] as Obj[]);
    expect(rows.map((r) => r.step), 'the web player gives every shell step it ran, in order, once').toEqual(rows.map((_, i) => i));
    return { rows, inputs: shell['inputs'] as Obj[] };
  }
  async close(): Promise<void> { await this.cdp.send('Target.closeTarget', { targetId: this.target }); }
}

export async function onPage<T>(folder: string, use: (page: Page) => Promise<T>): Promise<T> {
  const page = await Page.open(folder);
  try { return await use(page); } finally { await page.close().catch(() => undefined); }
}

export function lastKeyBefore(inputs: readonly Obj[]): (row: Row) => string {
  return (row) => {
    const pressed = [...inputs].reverse().find((i) => Number(i['step']) <= row.step && actionOfKey(String(i['key'])) !== undefined);
    return pressed ? actionOfKey(String(pressed['key']))! : 'no action';
  };
}
