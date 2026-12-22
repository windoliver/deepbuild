import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve, sep } from 'node:path';
import { crc32 } from 'node:zlib';
import { expect } from 'vitest';
import { SIZE, TRANSITION, type Obj } from './game.ts';
import { closers, none, once, redact, requireFile, same, show, stopped, tempDir, type Row } from './helpers.ts';

async function served(folder: string): Promise<string> {
  const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png' };
  const server = createServer((ask, answer) => {
    const file = resolve(folder, decodeURIComponent((ask.url ?? '/').split('?')[0]!).replace(/^\/+/, ''));
    if (!file.startsWith(folder + sep) || !existsSync(file)) { answer.writeHead(404).end(); return; }
    answer.writeHead(200, { 'content-type': types[file.slice(file.lastIndexOf('.'))] ?? 'application/octet-stream' });
    answer.end(readFileSync(file));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  closers.push(() => new Promise((done) => { server.closeAllConnections(); server.close(done); }));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/index.html`;
}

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
  static async connect(url: string): Promise<Protocol> {
    const ws = new WebSocket(url);
    await new Promise<void>((done, fail) => { ws.addEventListener('open', () => done()); ws.addEventListener('error', () => fail(Error(`no DevTools connection at ${url}`))); });
    return new Protocol(ws);
  }
  event(method: string, session: string): Promise<Params> {
    return new Promise((done, fail) => {
      const h: Hearing = { hear: (m) => { if (m.method === method && m.sessionId === session) { this.hearing.delete(h); done(m.params ?? {}); } }, fail };
      this.hearing.add(h);
    });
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
  requireFile(CHROME, 'Google Chrome, which plays the web player with WebGPU,');
  const child = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain', '--password-store=basic',
    '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', `--user-data-dir=${tempDir('chrome')}`, 'about:blank',
  ], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
  closers.push(() => stopped(child, true));
  const cdp = await Protocol.connect(await listening(child));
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
    child.once('exit', (code, signal) => fail(Error(`Chrome opened no DevTools port: it exited (${String(signal ?? code)}) first, saying ${redact(said.slice(-600))}`)));
  });
}

const PAGE_SHIM = `(() => {
  const real = { now: performance.now.bind(performance), raf: requestAnimationFrame.bind(window) };
  const s = { held: false, at: 0, queue: new Map(), next: 1 };
  const flush = (t) => { const due = [...s.queue.values()]; s.queue.clear(); for (const f of due) f(t); };
  const pump = () => real.raf((t) => { if (!s.held) flush(t); pump(); });
  pump();
  performance.now = () => (s.held ? s.at : real.now());
  window.requestAnimationFrame = (f) => { s.queue.set(s.next, f); return s.next++; };
  window.cancelAnimationFrame = (id) => { s.queue.delete(id); };
  const turn = () => new Promise((next) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); next(); }; c.port2.postMessage(0); });
  window.__deep6003 = {
    hold() { s.at = real.now(); s.held = true; },
    async frames(n) { for (let i = 0; i < n; i++) { s.at += 1000 / 120; flush(s.at); await (i % 60 === 59 ? new Promise((drawn) => real.raf(drawn)) : turn()); } },
  };
})();`;
const STARTED = `(async () => {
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
  return { ready: ready || document.querySelector('deep-player')?.ready === true, adapter: await adapter };
})()`;
const KEY_CODES: Record<string, [string, number]> = { ArrowDown: ['ArrowDown', 40], Enter: ['Enter', 13], KeyK: ['k', 75] };

export interface PagePlayed { rows: Row[]; inputs: Obj[]; size: [number, number] }
export class Player {
  private constructor(private readonly cdp: Protocol, private readonly session: string) {}

  static async open(folder: string): Promise<Player> {
    const cdp = await chrome();
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
    const player = new Player(cdp, sessionId);
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: SIZE[0], height: SIZE[1], deviceScaleFactor: 1, mobile: false }, sessionId);
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId);
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_SHIM }, sessionId);
    const loaded = cdp.event('Page.loadEventFired', sessionId);
    await cdp.send('Page.navigate', { url: await served(folder) }, sessionId);
    await loaded;
    const { ready, adapter } = await player.evaluate<{ ready: boolean; adapter: boolean }>(STARTED);
    if (!adapter) expect.fail(`BLOCKED: Chrome at ${CHROME} offers no WebGPU adapter; this is not a pass`);
    expect(ready, `the player is ready; it shows ${show(await player.notices())}`).toBe(true);
    await player.evaluate('window.__deep6003.hold()');
    await player.evaluate(`(() => { const p = document.querySelector('deep-player'); p.play(); p.querySelector('canvas').focus(); })()`);
    await player.until((row) => row.step >= 0, 'the shell runs its first step');
    return player;
  }
  private async evaluate<T>(expression: string): Promise<T> {
    const r = await this.cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }, this.session);
    const thrown = r['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (thrown) throw Error(`a script in the page threw: ${thrown.exception?.description ?? thrown.text ?? ''}`);
    return (r['result'] as { value: T }).value;
  }
  private notices(): Promise<string[]> {
    return this.evaluate<string[]>(`[...document.querySelectorAll('[data-deep-notice]')].map((e) => (e.textContent || '').trim())`);
  }
  private async probed(ask = ''): Promise<Obj> {
    const { shell } = await this.evaluate<Obj>(`(async () => JSON.parse(JSON.stringify(await document.querySelector('deep-player').probe(${ask}))))()`);
    expect(Array.isArray(shell?.['steps']) && Array.isArray(shell?.['inputs']), `probe().shell gives the game shell the web player plays: ${show(shell)}; notices ${show(await this.notices())}`).toBe(true);
    return shell as Obj;
  }
  async now(): Promise<Row> { return (await this.probed())['steps'][0] as Row; }
  private async until(test: (row: Row) => boolean, what: string, frames = 600): Promise<Row> {
    let row: Row | undefined = await this.now();
    for (let i = 0; i < frames && !(row && test(row)); i++) { await this.evaluate('window.__deep6003.frames(1)'); row = await this.now(); }
    expect(row && test(row), `${what} within ${frames} frames; the last step run is ${show(row)}, notices ${show(await this.notices())}`).toBe(true);
    return row!;
  }
  private async near(steps: number): Promise<void> { if (steps > 4) await this.evaluate(`window.__deep6003.frames(${2 * (steps - 4)})`); }
  async steps(n: number): Promise<Row> {
    const to = (await this.now()).step + n;
    await this.near(n);
    return this.until((row) => row.step >= to, `the shell reaches step ${to}`);
  }
  async toLevelStep(to: number): Promise<Row> {
    for (let jumps = 0; jumps < 6; jumps++) await this.near(to - (await this.now()).level_step);
    return this.until((row) => row.level_step >= to, `the level reaches its step ${to}`);
  }
  async press(code: string): Promise<Row> {
    const [key, windowsVirtualKeyCode] = KEY_CODES[code]!;
    const pressed = { key, code, windowsVirtualKeyCode };
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...pressed }, this.session);
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...pressed }, this.session);
    return this.steps(1);
  }
  async activate(control: string): Promise<Row> {
    let row = await this.now();
    for (let moves = 0; row.focus !== control && moves < 6; moves++) row = await this.press('ArrowDown');
    expect(row.focus, `the keys move focus to ${control}: ${show(row)}`).toBe(control);
    await this.press('Enter');
    return this.steps(TRANSITION + 8);
  }
  async enterLevel(): Promise<Row> {
    await this.activate('levels_button');
    return this.activate('level_button');
  }
  async screenshot(scale = 1): Promise<Buffer> {
    const [width, height] = SIZE;
    return Buffer.from(String((await this.cdp.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale } }, this.session))['data']), 'base64');
  }
  async played(): Promise<PagePlayed> {
    const shell = await this.probed(`{ shell: { from: 0, to: ${Number.MAX_SAFE_INTEGER} } }`);
    const [rows, inputs] = [shell['steps'] as Row[], shell['inputs'] as Obj[]];
    none(rows.flatMap((r, i) => (r.step === i ? [] : [`row ${i} is shell step ${r.step}`])), 'the web player gives every shell step it ran, in order, once');
    return { rows, inputs, size: shell['size'] as [number, number] };
  }
}

const COMPARED = ['screen', 'level', 'level_step', 'focus', 'replay', 'hash'] as const;
export const pageFailures = (page: readonly Row[], replica: readonly Row[]): string[] => page.flatMap((row, i) => COMPARED.filter((f) => row[f] === undefined || !same(row[f], replica[i]?.[f]))
  .map((f) => `shell step ${i}: ${f} is ${show(row[f])} in the web player and ${show(replica[i]?.[f])} in the replica`));
export const pictureFile = (name: string): string => join('target', 'evidence', '6003', name);

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
interface Chunk { type: string; data: Buffer }
function chunksOf(png: Buffer): Chunk[] {
  const chunks: Chunk[] = [];
  for (let at = PNG_SIGNATURE.length; at < png.length; at += 12 + png.readUInt32BE(at)) chunks.push({ type: png.toString('latin1', at + 4, at + 8), data: png.subarray(at + 8, at + 8 + png.readUInt32BE(at)) });
  return chunks;
}
const words = (...values: number[]): Buffer => { const b = Buffer.alloc(4 * values.length); values.forEach((v, i) => b.writeUInt32BE(v, 4 * i)); return b; };
function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  return Buffer.concat([words(data.length), body, words(crc32(body))]);
}
export function animated(pictures: readonly Buffer[], stepsEach: number): Buffer {
  const [head] = chunksOf(pictures[0]!);
  let sequence = 0;
  const frames = pictures.flatMap((png, i) => {
    const chunks = chunksOf(png);
    expect(chunks[0]!.data.equals(head!.data), `picture ${i} of the recording has the first one's size and colors`).toBe(true);
    const control = Buffer.concat([words(sequence++, head!.data.readUInt32BE(0), head!.data.readUInt32BE(4), 0, 0), Buffer.from([0, stepsEach, 0, 60, 0, 0])]);
    const data = chunks.filter((c) => c.type === 'IDAT').map((c) => (i === 0 ? chunk('IDAT', c.data) : chunk('fdAT', Buffer.concat([words(sequence++), c.data]))));
    return [chunk('fcTL', control), ...data];
  });
  return Buffer.concat([PNG_SIGNATURE, chunk('IHDR', head!.data), chunk('acTL', words(pictures.length, 0)), ...frames, chunk('IEND', Buffer.alloc(0))]);
}
