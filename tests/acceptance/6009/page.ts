import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { expect } from 'vitest';
import { DOC_SIZE, GAME, KEYS, type Obj } from './game.ts';
import { REPO, built, closers, game, once, show, stopped, tempDir, type Clock, type Row } from './helpers.ts';

function within<T>(event: Promise<T>, ms: number, late: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  // deadline: bounds a wait on an event (a DevTools message, Chrome's own output or the player's ready event) and fails when it passes.
  const end = new Promise<never>((_, fail) => { timer = setTimeout(() => fail(Error(late)), ms); });
  return Promise.race([event, end]).finally(() => clearTimeout(timer));
}
const blocked = (why: string): never => expect.fail(`BLOCKED: ${why.replaceAll(homedir(), '~')}; this is not a pass`);
const showBin = once(() => built('deep-show', ['--no-default-features', '--features', 'full']));
const SESSION = { id: 'sess-6009', thread: 'thread-6009', name: 'Test agent: the seed of the day', process: { pid: 4100, start: 1_000 } };
const PROCESSES = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
const served = once(() => tempDir('served'));
export function exported(clock: Clock): string {
  const { document, files } = game();
  const evidence = tempDir('evidence');
  for (const [sha, bytes] of files) {
    mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
    writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  }
  const folder = join(served(), 'bundle');
  const scenario = {
    evidence, sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: SESSION.process } }, processes: PROCESSES,
    panels: { main: { rect: [0, 0, ...DOC_SIZE] } }, docs: { [GAME.doc]: { panel: 'main' } },
    calls: [
      { call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: GAME.doc, document, include: ['issues'] },
      { call: 'export', doc: GAME.doc, out: folder, video: { codec: 'web' }, track: [], clock },
    ],
  };
  const run = spawnSync(showBin(), ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 900_000, killSignal: 'SIGKILL' });
  const answer = JSON.parse((run.stdout ?? '').split('\n').find((l) => l !== '') ?? 'null') as Obj | null;
  expect(answer?.['ok'], `deep-show run takes the scenario: ${show(answer)} ${show((run.stderr ?? '').slice(-600))}`).toBe(true);
  const [presented, reply] = answer!['replies'] as Obj[];
  expect([presented?.['outcome'], reply?.['outcome']], `the game is presented and exports to the web player with its clock script: ${show(presented, 2000)} ${show(reply, 2000)}`).toEqual(['presented', 'exported']);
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
  private readonly hearing = new Set<(method: string, params: Params, session: string) => void>();
  private constructor(private readonly ws: WebSocket) {
    ws.addEventListener('message', (event) => {
      const m = JSON.parse(String(event.data)) as { id?: number; result?: Params; error?: { message: string }; method?: string; params?: Params; sessionId?: string };
      if (m.method !== undefined) for (const hear of [...this.hearing]) hear(m.method, m.params ?? {}, m.sessionId ?? '');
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
  send(method: string, params: Params = {}, session = '', ms = 120_000, late = `${method}: no answer within ${ms} ms`): Promise<Params> {
    const id = ++this.n;
    const answer = new Promise<Params>((done, fail) => {
      this.pending.set(id, { done, fail });
      this.ws.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
    return within(answer, ms, late).finally(() => this.pending.delete(id));
  }
  navigated(url: string, session: string, ms = 120_000): Promise<void> {
    const opened = new Promise<void>((done) => {
      const hear = (method: string, params: Params, from: string): void => {
        if (method !== 'Page.frameNavigated' || from !== session || (params['frame'] as { url: string }).url !== url) return;
        this.hearing.delete(hear);
        done();
      };
      this.hearing.add(hear);
    });
    return within(opened, ms, `Page.frameNavigated: Chrome did not open ${url} within ${ms} ms`);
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
  closers.push(() => stopped(child, true));
  let said = '';
  const listening = new Promise<string>((done, fail) => {
    child.stderr.setEncoding('utf8').on('data', (text: string) => {
      said = (said + text).slice(-4000);
      const url = /DevTools listening on (ws:\/\/\S+)\s/.exec(said)?.[1];
      if (url) done(url);
    });
    child.once('error', fail);
    child.once('exit', (code, signal) => fail(Error(`it exited first (${String(signal ?? code)})`)));
  });
  const url = await within(listening, 180_000, 'it printed no DevTools address within 180 s')
    .catch((e: Error) => blocked(`${CHROME} opened no DevTools port: ${e.message}; its last output is ${JSON.stringify(said.slice(-600))}`));
  const cdp = await Protocol.connect(url);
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
  window.__deep6009 = {
    hold() { s.at = real.now(); s.held = true; },
    async frames(n) { for (let i = 0; i < n; i++) { s.at += 1000 / 120; flush(s.at); await new Promise((next) => setTimeout(next, 0)); } },
  };
})();`;
const KEY_CODES: Record<string, [string, number]> = { ArrowDown: ['ArrowDown', 40], Enter: ['Enter', 13], [KEYS.hit]: ['h', 72], [KEYS.finish]: ['f', 70] };

const PLAYER_READY = `(async () => {
  const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
  if (!adapter) return false;
  await customElements.whenDefined('deep-player');
  const placed = () => document.querySelector('deep-player');
  if (!placed()) await new Promise((done) => new MutationObserver((_, seen) => { if (placed()) { seen.disconnect(); done(); } }).observe(document, { childList: true, subtree: true }));
  const player = placed();
  if (player.ready !== true) await new Promise((done) => player.addEventListener('ready', done, { once: true }));
  return true;
})()`;

export interface PagePlayed { rows: Row[]; inputs: Obj[]; size: [number, number]; arrays: Obj }
export class Page {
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
    const url = new URL(`${await web()}/${basename(folder)}/index.html`).href;
    await Promise.all([cdp.navigated(url, sessionId), cdp.send('Page.navigate', { url }, sessionId)]);
    await page.started();
    return page;
  }
  private async started(): Promise<void> {
    const ready = await this.evaluate<boolean>(PLAYER_READY, 300_000, 'the player is ready within 300 s: no ready event came');
    if (!ready) blocked(`Chrome at ${CHROME} offers no WebGPU adapter`);
    await this.shell();
    await this.evaluate('window.__deep6009.hold()');
    await this.evaluate(`(() => { const p = document.querySelector('deep-player'); p.play(); p.querySelector('canvas').focus(); })()`);
    await this.until((rows) => rows.length > 0, 'the shell runs its first step');
  }
  private async evaluate<T>(expression: string, ms = 900_000, late?: string): Promise<T> {
    const r = await this.cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }, this.session, ms, late);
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
    while (!test(shell['steps'], shell['inputs']) && Date.now() < end) { await this.evaluate('window.__deep6009.frames(1)'); shell = await this.shell(); }
    expect(test(shell['steps'], shell['inputs']), `${what} within ${ms} ms; the last step run is ${show(shell['steps'])}`).toBe(true);
    return (shell['steps'] as Obj[])[0]!;
  }
  private now(): Promise<Obj> { return this.until((rows) => rows.length > 0, 'the shell holds a step'); }
  async toStep(step: number): Promise<Obj> {
    const gap = step - Number((await this.now())['step']);
    if (gap > 4) await this.evaluate(`window.__deep6009.frames(${2 * (gap - 4)})`);
    return this.until(([row]) => Number(row!['step']) >= step, `the shell reaches step ${step}`, 120_000 + step * 20);
  }
  async steps(n: number): Promise<Obj> { return this.toStep(Number((await this.now())['step']) + n); }
  async press(key: string): Promise<Obj> {
    const { inputs: before } = await this.shell();
    const [name, windowsVirtualKeyCode] = KEY_CODES[key]!;
    const pressed = { key: name, code: key, windowsVirtualKeyCode };
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...pressed }, this.session);
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...pressed }, this.session);
    return this.until(([last], inputs) => inputs.length > before.length && Number(last!['step']) >= Number(inputs.at(-1)!['step']), `the shell takes ${key} and runs its step`);
  }
  async toLevelStep(steps: number): Promise<Obj> {
    return this.until(([row]) => Number(row!['level']) === 0 && Number(row!['level_step']) >= steps, `the daily level runs ${steps} steps`);
  }
  async played(): Promise<PagePlayed> {
    const shell = await this.shell(`{ shell: { from: 0, to: ${Number.MAX_SAFE_INTEGER} } }`);
    const rows = shell['steps'] as Row[];
    expect(rows.map((r) => r.step), 'the web player gives every shell step it ran, in order, once').toEqual(rows.map((_, i) => i));
    return { rows, inputs: shell['inputs'] as Obj[], size: shell['size'], arrays: shell['arrays'] };
  }
  async close(): Promise<void> { await this.cdp.send('Target.closeTarget', { targetId: this.target }); }
}

export async function onPage<T>(folder: string, use: (page: Page) => Promise<T>): Promise<T> {
  const page = await Page.open(folder);
  try { return await use(page); } finally { await page.close().catch(() => undefined); }
}
