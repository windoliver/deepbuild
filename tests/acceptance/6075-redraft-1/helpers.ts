import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { createInterface } from 'node:readline';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import {
  DOC, DOC_SIZE, EXPECTED, KEYS, LEVEL_ITEM, PLAY_SPAN, PRESSES, START, TRANSITION, actionOfKey, type ActionName, type Game, type Obj,
} from './level.ts';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 3_600_000;
export const AC1 = 'AC1 #6075.e05b13e6';
export const AC2 = 'AC2 #6075.f101d52b';
export const SIZE: [number, number] = [1512, 982];
export const PLANT = 'actions-as-written';
export const CORPUS_PLANT = 'corpus_plays_nothing';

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
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-6075r-${tag}-`)));
  folders.push(dir);
  return dir;
}
const gone = (child: ChildProcess): boolean => child.exitCode !== null || child.signalCode !== null;
const exited = (child: ChildProcess, ms: number): Promise<boolean> => new Promise((done) => {
  if (gone(child)) { done(true); return; }
  const late = setTimeout(() => done(false), ms); // deadline: a child that never exits must not hold the cleanup
  child.once('exit', () => { clearTimeout(late); done(true); });
});
async function stopped(child: ChildProcess, grace: number, group = false): Promise<void> {
  if (await exited(child, grace) || !child.pid) return;
  try { process.kill(group ? -child.pid : child.pid, 'SIGKILL'); } catch { return; }
  await exited(child, 5_000);
}
afterAll(async () => {
  for (const close of closers.splice(0).reverse()) await close().catch(() => undefined);
  for (const child of children.splice(0)) await stopped(child, 0);
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}, TIMEOUT);
const memo = <T>(make: () => T): (() => T) => { let made: { value: T } | undefined; return () => (made ??= { value: make() }).value; };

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
const driveBin = memo(() => built('deep-drive', ['build', '--locked', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants']));
const showBin = memo(() => built('deep-show', ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full']));

export interface Row { step: number; level: unknown; levelStep: number; values: Obj | null; hash: string }
const rowsOf = (steps: Obj[]): Row[] => steps.map((r) => ({
  step: Number(r['step']), level: r['level'] ?? null, levelStep: Number(r['level_step'] ?? 0),
  values: r['values'] && typeof r['values'] === 'object' ? r['values'] as Obj : null, hash: String(r['hash']),
}));
const playing = (row: Row): boolean => row.level !== null && row.level !== -1 && row.levelStep > 0;

export const POLICY: Obj = {
  actions: Object.fromEntries((['jump', 'crouch'] as ActionName[]).map((a) => [a, PRESSES.filter(([n]) => n === a).map(([, k]) => k)])),
  span: PLAY_SPAN + 10,
};
export const MOVES: Obj[] = [{ activate: START }, { play: PLAY_SPAN }];
const assets = (game: Game): Obj => Object.fromEntries([...game.files].map(([sha, bytes]) => [sha, bytes.toString('base64')]));

export type Shell = Obj;
export interface Replica { play: (game: Game, shell: Shell) => Promise<Row[]> }
export async function replica(plant?: string): Promise<Replica> {
  const dir = tempDir('replica');
  mkdirSync(join(dir, 'home'));
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: join(dir, 'home') };
  delete env['DEEP_DRIVE_PLANT'];
  if (plant) env['DEEP_DRIVE_PLANT'] = plant;
  const child = spawn(driveBin(), ['--out', dir], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'ignore'] });
  children.push(child);
  const waiting: ((line: Obj) => void)[] = [];
  const lines = createInterface({ input: child.stdout! });
  lines.on('line', (text) => {
    let line: Obj;
    try { line = JSON.parse(text) as Obj; } catch { line = { unparsed: text.slice(0, 400) }; }
    waiting.shift()?.(line);
  });
  child.on('exit', () => { for (const wake of waiting.splice(0)) wake({ exited: true }); });
  const next = (): Promise<Obj> => new Promise((done) => {
    const late = setTimeout(() => done({ timed_out: true }), 900_000); // deadline: a replica that never answers fails the test instead of hanging it
    waiting.push((line) => { clearTimeout(late); done(line); });
  });
  const ready = await next();
  expect(ready['ready'], `deep-drive starts${plant ? ` with DEEP_DRIVE_PLANT=${plant}` : ''}: ${show(ready)}`).toBe(true);
  return {
    play: async (game, shell) => {
      const reply = next();
      child.stdin!.write(`${JSON.stringify({ call: 'play', document: game.document, assets: assets(game), seed: 6075, shell: { device: 'keys', size: SIZE, ...shell } })}\n`);
      const answer = await reply;
      const played = answer['shell'] as Obj | undefined;
      expect(Array.isArray(played?.['steps']) && (played!['refused'] ?? null) === null && (played!['stopped'] ?? null) === null,
        `the replica plays the ${String(shell['journey'])} journey and refuses or stops nothing: ${show(answer, 2000)}`).toBe(true);
      return rowsOf(played!['steps'] as Obj[]);
    },
  };
}
export const movesJourney: Shell = { journey: 'moves', moves: MOVES, level: POLICY };
export const inputsJourney = (inputs: readonly Obj[], steps: number): Shell => ({ journey: 'inputs', inputs, steps });

export type Pressed = (row: Row) => ActionName | undefined;
export const pressedByPolicy: Pressed = (row) => [...PRESSES].reverse().find(([, k]) => k < row.levelStep)?.[0];
export const pressedByInputs = (inputs: readonly Obj[]): Pressed => (row) =>
  [...inputs].reverse().map((i) => ({ step: Number(i['step']), action: actionOfKey(String(i['key'])) })).find((i) => i.action && i.step <= row.step)?.action;

export function hashFailures(a: readonly Row[], b: readonly Row[], pressed: Pressed, [left, right] = ['with the actions as written', 'with them reordered']): string[] {
  if (a.length !== b.length) return [`the run ${left} has ${a.length} rows, the one ${right} ${b.length}`];
  const i = a.findIndex((row, k) => row.hash !== b[k]!.hash);
  if (i < 0) return [];
  const row = a[i]!;
  return [`step ${row.step} (level step ${row.levelStep}): the full-state hash is ${row.hash} ${left} and ${b[i]!.hash} ${right}, after the action ${pressed(row) ?? 'none'}`];
}

export function levelFailures(rows: readonly Row[], what: string): string[] {
  const failures: string[] = [];
  if (!rows.some(playing)) failures.push(`${what}: no row shows level 1 playing`);
  const last = [...rows].reverse().find((r) => r.values && `${LEVEL_ITEM}.jumps` in r.values);
  if (!last) return [...failures, `${what}: no row gives the level's values`];
  const value = (name: string): unknown => (last.values![`${LEVEL_ITEM}.${name}`] as unknown[] | undefined)?.[0];
  for (const [name, want] of Object.entries(EXPECTED)) {
    if (value(name) !== want) failures.push(`${what}: ${LEVEL_ITEM}.${name} is ${show(value(name))} at step ${last.step}, not ${want}`);
  }
  return failures;
}
export const firstPressStep = (rows: readonly Row[]): number | undefined => rows.find((r) => r.level !== null && r.levelStep > PRESSES[0]![1])?.step;

const SESSION = { id: 'sess-6075', thread: 'thread-6075', name: 'Test agent: the logic level', process: { pid: 4100, start: 1_000 } };
const PROCESSES = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
export function runShow(calls: Obj[], what: string, options: { files?: Map<string, Buffer>; planted?: string } = {}): Obj[] {
  const evidence = tempDir('evidence');
  for (const [sha, bytes] of options.files ?? new Map<string, Buffer>()) {
    mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
    writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  }
  const home = tempDir('home');
  const scenario = {
    evidence, sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: SESSION.process } }, processes: PROCESSES,
    panels: { main: { rect: [0, 0, ...DOC_SIZE] } }, docs: { [DOC]: { panel: 'main' } }, calls,
  };
  const args = ['run', ...(options.planted ? ['--planted', options.planted] : [])];
  const run = spawnSync(showBin(), args, { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL', env: { ...process.env, HOME: home } });
  const answer = JSON.parse((run.stdout ?? '').split('\n').find((l) => l !== '') ?? 'null') as Obj | null;
  expect(answer?.['ok'], `${what}: deep-show ${args.join(' ')} takes the scenario: ${show(answer)} ${redact((run.stderr ?? '').slice(-600))}`).toBe(true);
  return answer!['replies'] as Obj[];
}

const served = memo(() => tempDir('served'));
let exports = 0;
export function exported(game: Game, what: string): string {
  const folder = join(served(), `bundle-${exports++}`);
  const [presented, exportedReply] = runShow([
    { call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: DOC, document: game.document, include: ['issues'] },
    { call: 'export', doc: DOC, out: folder, video: { codec: 'web' }, track: [] },
  ], what, { files: game.files });
  expect(presented?.['outcome'], `${what} is presented: ${show(presented, 2000)}`).toBe('presented');
  expect(exportedReply?.['outcome'], `${what} exports to the web player: ${show(exportedReply, 2000)}`).toBe('exported');
  return folder;
}

const web = memo(async () => {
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
  private readonly listeners: { method: string; session: string; wake: () => void }[] = [];
  private constructor(private readonly ws: WebSocket) {
    ws.addEventListener('message', (event) => {
      const m = JSON.parse(String(event.data)) as { id?: number; method?: string; sessionId?: string; result?: Params; error?: { message: string } };
      if (m.id === undefined) {
        const k = this.listeners.findIndex((l) => l.method === m.method && l.session === (m.sessionId ?? ''));
        if (k >= 0) this.listeners.splice(k, 1)[0]!.wake();
        return;
      }
      const asked = this.pending.get(m.id);
      this.pending.delete(m.id);
      if (m.error) asked?.fail(Error(m.error.message)); else asked?.done(m.result ?? {});
    });
  }
  static async connect(url: string): Promise<Protocol> {
    const ws = new WebSocket(url);
    await new Promise<void>((done, fail) => { ws.addEventListener('open', () => done()); ws.addEventListener('error', () => fail(Error(`no DevTools connection at ${url}`))); });
    return new Protocol(ws);
  }
  event(method: string, session: string, ms: number): Promise<boolean> {
    return new Promise((done) => {
      const listener = { method, session, wake: () => { clearTimeout(late); done(true); } };
      const late = setTimeout(() => { this.listeners.splice(this.listeners.indexOf(listener), 1); done(false); }, ms); // deadline: a page that never loads fails the test instead of hanging it
      this.listeners.push(listener);
    });
  }
  send(method: string, params: Params = {}, session = '', ms = 120_000): Promise<Params> {
    const id = ++this.n;
    return new Promise((done, fail) => {
      const late = setTimeout(() => { this.pending.delete(id); fail(Error(`${method}: no answer within ${ms} ms`)); }, ms); // deadline: a browser that never answers fails the test instead of hanging it
      this.pending.set(id, { done: (r) => { clearTimeout(late); done(r); }, fail: (e) => { clearTimeout(late); fail(e); } });
      this.ws.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
  }
  close(): void { this.ws.close(); }
}

const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
function devtoolsUrl(child: ChildProcess, ms: number): Promise<string | undefined> {
  return new Promise((done) => {
    const lines = createInterface({ input: child.stderr! });
    const finish = (url: string | undefined): void => { clearTimeout(late); lines.close(); done(url); };
    const late = setTimeout(() => finish(undefined), ms); // deadline: a browser that never opens its DevTools port ends BLOCKED instead of hanging
    lines.on('line', (line) => { const m = /DevTools listening on (ws:\/\/\S+)/.exec(line); if (m) finish(m[1]); });
    child.once('exit', () => finish(undefined));
  });
}
const chrome = memo(async (): Promise<Protocol> => {
  if (!existsSync(CHROME)) blocked(`no Google Chrome at ${CHROME}; the player plays in headless Chrome with WebGPU`);
  const profile = tempDir('chrome');
  const child = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain', '--password-store=basic',
    '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', `--user-data-dir=${profile}`, 'about:blank',
  ], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
  closers.push(() => stopped(child, 5_000, true));
  const url = await devtoolsUrl(child, 180_000);
  if (!url) blocked(`${CHROME} opened no DevTools port within 180 s`);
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
    ready: () => new Promise((done) => { const look = () => { if (document.querySelector('deep-player')?.ready === true) done(true); else window.requestAnimationFrame(look); }; look(); }),
    hold() { s.at = real.now(); s.held = true; },
    async frames(n) { for (let i = 0; i < n; i++) { s.at += 1000 / 120; flush(s.at); await turn(); } },
  };
})();`;
const KEY_CODES: Record<string, [string, number]> = { ArrowDown: ['ArrowDown', 40], Enter: ['Enter', 13], KeyC: ['c', 67], KeyJ: ['j', 74] };
const FRAMES_PER_WAIT = 2400;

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
    const loaded = cdp.event('Page.loadEventFired', sessionId, 300_000);
    await cdp.send('Page.navigate', { url: `${await web()}/${basename(folder)}/index.html` }, sessionId);
    expect(await loaded, 'the exported page loads within 300 s').toBe(true);
    await page.started();
    return page;
  }
  private async started(): Promise<void> {
    const ready = await this.evaluate<boolean>('window.__deep6075.ready()', 300_000).catch(() => false);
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
  private async evaluate<T>(expression: string, ms = 900_000): Promise<T> {
    const r = await this.cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }, this.session, ms);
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
  private async until(test: (rows: Obj[], inputs: Obj[]) => boolean, what: string, frames = FRAMES_PER_WAIT): Promise<Obj> {
    let shell = await this.shell();
    for (let n = 0; n < frames && !test(shell['steps'], shell['inputs']); n++) { await this.evaluate('window.__deep6075.frames(1)'); shell = await this.shell(); }
    expect(test(shell['steps'], shell['inputs']), `${what} within ${frames} frames of the held clock; the last step run is ${show(shell['steps'])}`).toBe(true);
    return (shell['steps'] as Obj[])[0]!;
  }
  private now(): Promise<Obj> { return this.until((rows) => rows.length > 0, 'the shell holds a step'); }
  private async toStep(step: number): Promise<Obj> {
    const gap = step - Number((await this.now())['step']);
    if (gap > 4) await this.evaluate(`window.__deep6075.frames(${2 * (gap - 4)})`);
    return this.until(([row]) => Number(row!['step']) >= step, `the shell reaches step ${step}`, FRAMES_PER_WAIT + step * 4);
  }
  private async toLevelStep(levelStep: number): Promise<Obj> {
    return this.until(([row]) => row!['level'] !== null && row!['level'] !== -1 && Number(row!['level_step']) >= levelStep, `level 1 reaches its step ${levelStep}`);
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
    for (let n = 0; row['focus'] !== START && n < 4; n++) row = await this.send('ArrowDown');
    expect(row['focus'], `keys move focus to ${START}: ${show(row)}`).toBe(START);
    await this.send('Enter');
    await this.toLevelStep(1);
    for (const [action, levelStep] of PRESSES) {
      await this.toLevelStep(levelStep - 1);
      await this.send(KEYS[action]);
    }
    await this.toLevelStep(PLAY_SPAN);
    await this.toStep(Number((await this.now())['step']) + TRANSITION);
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

export interface StoredGame { file: string; hash: string; step: number; deep_hash: Record<string, string> }
export const STORED = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'stored-hashes.json'), 'utf8')) as Record<string, StoredGame>;
const GALLERY = join(REPO, 'crates', 'deep-show', 'gallery', 'gallery.json');

export function galleryFailures(): string[] {
  const listed = (JSON.parse(readFileSync(GALLERY, 'utf8')) as { examples: Obj[] }).examples;
  const failures: string[] = [];
  for (const [name, stored] of Object.entries(STORED)) {
    const entry = listed.find((e) => e['name'] === name);
    if (!entry) { failures.push(`${name}: the gallery no longer lists this logic game`); continue; }
    const golden = entry['golden'] as Obj | undefined;
    if (golden?.['step'] !== stored.step || JSON.stringify(golden?.['deep_hash']) !== JSON.stringify(stored.deep_hash)) {
      failures.push(`${name}: the gallery stores ${show({ step: golden?.['step'], deep_hash: golden?.['deep_hash'] })} as its golden, not ${show({ step: stored.step, deep_hash: stored.deep_hash })}`);
    }
  }
  return failures;
}

export function corpusFailures(planted?: string): string[] {
  const [reply] = runShow([{ call: 'corpus_run' }], `the shipped gallery's corpus run${planted ? ` planted ${planted}` : ''}`, planted ? { planted } : {});
  const runs = (reply?.['runs'] ?? []) as Obj[];
  expect(Array.isArray(reply?.['runs']), `corpus_run answers its runs: ${show(reply)}`).toBe(true);
  const failures: string[] = [];
  for (const [name, stored] of Object.entries(STORED)) {
    const run = runs.find((r) => r['name'] === name);
    if (!run) { failures.push(`${name}: the corpus run holds no run of this logic game`); continue; }
    const golden = (run['golden'] ?? {}) as Obj;
    if (!(Number(run['played']) > 0)) failures.push(`${name}: the corpus run played ${show(run['played'])} steps of it, so no hash of it was taken`);
    if (golden['step'] !== stored.step || JSON.stringify(golden['deep_hash']) !== JSON.stringify(stored.deep_hash)) {
      failures.push(`${name}: its deep hash at step ${show(golden['step'])} is ${show(golden['deep_hash'])}, not the stored ${show(stored.deep_hash)} at step ${stored.step}`);
    }
  }
  return failures;
}
