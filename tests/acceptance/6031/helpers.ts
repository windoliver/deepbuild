import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { DOC, DOC_SIZE, MOVES, TRANSITION, type Move, type Obj } from './shell.ts';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 3_600_000;
export const AC1 = 'AC1 #6031.64edff65';
export const SIZE: [number, number] = [1512, 982];
export const PLANT = 'controls-by-key-order';

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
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
function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-6031-${tag}-`)));
  folders.push(dir);
  return dir;
}
const gone = (child: ChildProcess): boolean => child.exitCode !== null || child.signalCode !== null;
async function stopped(child: ChildProcess, grace: number, group = false): Promise<void> {
  for (const until = Date.now() + grace; !gone(child) && Date.now() < until;) await sleep(50);
  if (gone(child) || !child.pid) return;
  try { process.kill(group ? -child.pid : child.pid, 'SIGKILL'); } catch { return; }
  for (const until = Date.now() + 5_000; !gone(child) && Date.now() < until;) await sleep(50);
}
afterAll(async () => {
  for (const close of closers.splice(0).reverse()) await close().catch(() => undefined);
  for (const child of children.splice(0)) await stopped(child, 0);
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}, TIMEOUT);
const once = <T>(make: () => T): (() => T) => { let made: { value: T } | undefined; return () => (made ??= { value: make() }).value; };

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
const showBin = once(() => built('deep-show', ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full']));

export interface Row { step: number; screen: unknown; layers: unknown[]; focus_stack: Obj[]; focus: unknown; hash: string }
const rowsOf = (steps: Obj[]): Row[] => steps.map((r) => ({
  step: Number(r['step']), screen: r['screen'], layers: Array.isArray(r['layers']) ? r['layers'] : [],
  focus_stack: Array.isArray(r['focus_stack']) ? r['focus_stack'] : [], focus: r['focus'] ?? null, hash: String(r['hash']),
}));

export async function replica(plant?: string): Promise<(document: Obj) => Promise<Row[]>> {
  const dir = tempDir('replica');
  mkdirSync(join(dir, 'home'));
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: join(dir, 'home') };
  delete env['DEEP_DRIVE_PLANT'];
  if (plant) env['DEEP_DRIVE_PLANT'] = plant;
  const child = spawn(driveBin(), ['--out', dir], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'ignore'] });
  children.push(child);
  const waiting: ((line: Obj) => void)[] = [];
  let buffer = '';
  child.stdout!.setEncoding('utf8').on('data', (d: string) => {
    buffer += d;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const text = buffer.slice(0, i);
      buffer = buffer.slice(i + 1);
      let line: Obj;
      try { line = JSON.parse(text) as Obj; } catch { line = { unparsed: text.slice(0, 400) }; }
      waiting.shift()?.(line);
    }
  });
  child.on('exit', () => { for (const wake of waiting.splice(0)) wake({ exited: true }); });
  const next = (): Promise<Obj> => new Promise((done) => {
    const late = setTimeout(() => done({ timed_out: true }), 900_000);
    waiting.push((line) => { clearTimeout(late); done(line); });
  });
  const ready = await next();
  expect(ready['ready'], `deep-drive starts${plant ? ` with DEEP_DRIVE_PLANT=${plant}` : ''}: ${show(ready)}`).toBe(true);
  return async (document: Obj): Promise<Row[]> => {
    const reply = next();
    child.stdin!.write(`${JSON.stringify({ call: 'play', document, assets: {}, seed: 6031, shell: { journey: 'moves', moves: MOVES, device: 'keys', size: SIZE } })}\n`);
    const shell = (await reply)['shell'] as Obj | undefined;
    expect(Array.isArray(shell?.['steps']) && (shell!['refused'] ?? null) === null, `the replica plays the moves with keys and refuses nothing: ${show(await reply)}`).toBe(true);
    return rowsOf(shell!['steps'] as Obj[]);
  };
}

const opener = (row: Row): string => {
  const top = row.focus_stack.at(-1);
  return String(top ? top['control'] : row.focus ?? 'no control');
};
export function hashFailures(asWritten: readonly Row[], reordered: readonly Row[]): string[] {
  if (asWritten.length !== reordered.length) return [`the run with the controls as written has ${asWritten.length} rows, the reordered one ${reordered.length}`];
  const i = asWritten.findIndex((row, k) => row.hash !== reordered[k]!.hash);
  if (i < 0) return [];
  const row = asWritten[i]!;
  return [`step ${row.step}: the full-state hash is ${row.hash} with the controls as written and ${reordered[i]!.hash} with them reordered; layers ${show(row.layers)}, opened by ${opener(row)}`];
}
export const firstModalStep = (rows: readonly Row[]): number | undefined => rows.find((r) => r.layers.length > 1)?.step;
export const deepest = (rows: readonly Row[]): number => Math.max(0, ...rows.map((r) => r.layers.length));

const SESSION = { id: 'sess-6031', thread: 'thread-6031', name: 'Test agent: the game shell', process: { pid: 4100, start: 1_000 } };
const PROCESSES = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
const served = once(() => tempDir('served'));
let exports = 0;
export function exported(document: Obj, what: string): string {
  const folder = join(served(), `bundle-${exports++}`);
  const scenario = {
    evidence: tempDir('evidence'), sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: SESSION.process } }, processes: PROCESSES,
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
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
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
      const late = setTimeout(() => { this.pending.delete(id); fail(Error(`${method}: no answer within ${ms} ms`)); }, ms);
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
  ], { detached: true, stdio: 'ignore' });
  closers.push(() => stopped(child, 5_000, true));
  const portFile = join(profile, 'DevToolsActivePort');
  const until = Date.now() + 180_000;
  while (!existsSync(portFile) || readFileSync(portFile, 'utf8').split('\n').length < 2) {
    if (Date.now() > until || gone(child)) blocked(`${CHROME} opened no DevTools port within 180 s`);
    await sleep(100);
  }
  const [port, path] = readFileSync(portFile, 'utf8').split('\n');
  const cdp = await Protocol.connect(`ws://127.0.0.1:${port!.trim()}${path!.trim()}`);
  closers.push(async () => { await cdp.send('Browser.close', {}, '', 5_000).catch(() => undefined); cdp.close(); });
  return cdp;
});

const HELD_CLOCK = `(() => {
  const real = { now: performance.now.bind(performance), raf: requestAnimationFrame.bind(window) };
  const s = { held: false, at: 0, queue: new Map(), next: 1 };
  const flush = (t) => { const due = [...s.queue.values()]; s.queue.clear(); for (const f of due) f(t); };
  const pump = () => real.raf((t) => { if (!s.held) flush(t); pump(); });
  pump();
  performance.now = () => (s.held ? s.at : real.now());
  window.requestAnimationFrame = (f) => { s.queue.set(s.next, f); return s.next++; };
  window.cancelAnimationFrame = (id) => { s.queue.delete(id); };
  window.__deep6031 = {
    hold() { s.at = real.now(); s.held = true; },
    async frames(n) { for (let i = 0; i < n; i++) { s.at += 1000 / 120; flush(s.at); await new Promise((next) => setTimeout(next, 0)); } },
  };
})();`;
const KEY_CODES: Record<string, [string, number]> = { ArrowDown: ['ArrowDown', 40], Enter: ['Enter', 13], Escape: ['Escape', 27] };

export interface PagePlayed { rows: Row[]; inputs: Obj[] }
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
    const ready = (): Promise<boolean> => this.evaluate<boolean>(`document.querySelector('deep-player')?.ready === true`).catch(() => false);
    for (const until = Date.now() + 300_000; Date.now() < until && !(await ready());) await sleep(100);
    if (!(await ready())) {
      const adapter = await this.evaluate<boolean>('(async () => !!(await navigator.gpu?.requestAdapter()))()').catch(() => false);
      if (!adapter) blocked(`Chrome at ${CHROME} offers no WebGPU adapter`);
      expect.fail(`the player is ready within 300 s`);
    }
    await this.shell();
    await this.evaluate('window.__deep6031.hold()');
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
  private async until(test: (rows: Obj[], inputs: Obj[]) => boolean, what: string, ms = 120_000): Promise<Obj> {
    const end = Date.now() + ms;
    let shell = await this.shell();
    while (!test(shell['steps'], shell['inputs']) && Date.now() < end) { await this.evaluate('window.__deep6031.frames(1)'); shell = await this.shell(); }
    expect(test(shell['steps'], shell['inputs']), `${what} within ${ms} ms; the last step run is ${show(shell['steps'])}`).toBe(true);
    return (shell['steps'] as Obj[])[0]!;
  }
  private now(): Promise<Obj> { return this.until((rows) => rows.length > 0, 'the shell holds a step'); }
  private async toStep(step: number): Promise<Obj> {
    const gap = step - Number((await this.now())['step']);
    if (gap > 4) await this.evaluate(`window.__deep6031.frames(${2 * (gap - 4)})`);
    return this.until(([row]) => Number(row!['step']) >= step, `the shell reaches step ${step}`, 120_000 + step * 20);
  }
  private async steps(n: number): Promise<Obj> { return this.toStep(Number((await this.now())['step']) + n); }
  private async send(key: string): Promise<Obj> {
    const { inputs: before } = await this.shell();
    const [name, windowsVirtualKeyCode] = KEY_CODES[key]!;
    const pressed = { key: name, code: key, windowsVirtualKeyCode };
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...pressed }, this.session);
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...pressed }, this.session);
    return this.until(([last], inputs) => inputs.length > before.length && Number(last!['step']) >= Number(inputs.at(-1)!['step']), `the shell takes ${key} and runs its step`);
  }
  async journey(moves: readonly Move[]): Promise<PagePlayed> {
    for (const move of moves) {
      if ('activate' in move) {
        let row = await this.now();
        for (let n = 0; row['focus'] !== move.activate && n < 8; n++) row = await this.send('ArrowDown');
        expect(row['focus'], `keys move focus to ${move.activate}: ${show(row)}`).toBe(move.activate);
        await this.send('Enter');
      } else await this.send('Escape');
      await this.steps(TRANSITION + 8);
    }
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
