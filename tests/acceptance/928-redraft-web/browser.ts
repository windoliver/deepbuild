import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { expect } from 'vitest';
import { blocked, isObject, show, tidy, type JsonObject, type JsonValue } from './helpers.ts';

const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHROME_ARGS = [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain',
  '--password-store=basic', '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required', '--mute-audio',
];
const START_MS = 60_000;
const READY_MS = 240_000;
const CALL_MS = 120_000;
const BLANK = '/blank-page-for-the-adapter';
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css', '.png': 'image/png' };

function serve(root: string): Promise<{ server: Server; origin: string }> {
  const server = createServer((asked, answer) => {
    const path = decodeURIComponent((asked.url ?? '/').split('?')[0]!);
    if (path === BLANK) {
      answer.setHeader('content-type', TYPES['.html']!);
      answer.end('<!doctype html><title>blank</title>');
      return;
    }
    const file = resolve(root, path === '/' ? 'index.html' : path.replace(/^\/+/, ''));
    if (!file.startsWith(resolve(root) + sep) || !existsSync(file)) {
      answer.statusCode = 404;
      answer.end();
      return;
    }
    const bytes = readFileSync(file);
    const isWasm = bytes.length >= 4 && bytes.readUInt32BE(0) === 0x0061736d;
    answer.setHeader('content-type', isWasm ? 'application/wasm' : TYPES[extname(file)] ?? 'application/octet-stream');
    answer.end(bytes);
  });
  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => done({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }));
  });
}

type Params = Record<string, unknown>;
interface Message { id?: number; method?: string; params?: Params; result?: Params; error?: { message: string } }

class Wire {
  private count = 0;
  private readonly pending = new Map<number, (message: Message) => void>();
  private readonly heard: { method: string; on: (params: Params) => void }[] = [];

  private constructor(private readonly socket: WebSocket) {
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data)) as Message;
      if (message.id !== undefined) this.pending.get(message.id)?.(message);
      else for (const listener of [...this.heard]) if (listener.method === message.method) listener.on(message.params ?? {});
    });
  }

  static connect(url: string): Promise<Wire> {
    const socket = new WebSocket(url);
    return new Promise((done, fail) => {
      socket.addEventListener('open', () => done(new Wire(socket)));
      socket.addEventListener('error', () => fail(Error('no DevTools connection')));
    });
  }

  send(method: string, params: Params = {}, session?: string, ms = CALL_MS): Promise<Params> {
    const id = ++this.count;
    return new Promise((done, fail) => {
      // deadline: a DevTools call that gets no answer fails its test, naming the call
      const timer = setTimeout(() => { this.pending.delete(id); fail(Error(`${method}: no answer within ${ms} ms`)); }, ms);
      this.pending.set(id, (message) => {
        clearTimeout(timer);
        this.pending.delete(id);
        if (message.error) fail(Error(message.error.message));
        else done(message.result ?? {});
      });
      this.socket.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
  }

  on(method: string, on: (params: Params) => void): void {
    this.heard.push({ method, on });
  }

  once(method: string, ms: number): Promise<boolean> {
    return new Promise((done) => {
      // deadline: a page that never loads is reported by the assertion that follows
      const timer = setTimeout(() => done(false), ms);
      this.heard.push({ method, on: () => { clearTimeout(timer); done(true); } });
    });
  }

  close(): void {
    this.socket.close();
  }
}

const WHEN_READY = `new Promise((done) => {
  const player = () => document.querySelector('deep-player');
  const notices = () => [...document.querySelectorAll('[data-deep-notice]')].map((e) => (e.textContent || '').trim());
  const now = () => ({ ready: !!player() && player().ready === true, page: location.pathname, player: !!player(), notices: notices() });
  const end = () => { clearTimeout(timer); window.removeEventListener('ready', end, true); done(JSON.stringify(now())); };
  const timer = setTimeout(end, ${READY_MS});
  window.addEventListener('ready', end, true);
  if (now().ready) end();
})`;

export class Player {
  private constructor(
    private readonly server: Server, private readonly chrome: ChildProcess, private readonly profile: string,
    private readonly wire: Wire, private readonly session: string, private readonly errors: string[],
  ) {}

  static async open(folder: string, what: string): Promise<Player> {
    if (!existsSync(CHROME)) blocked(`no Google Chrome at ${tidy(CHROME)}. Unblock: install Google Chrome there or set CHROME_BIN`);
    const { server, origin } = await serve(folder);
    const profile = mkdtempSync(join(tmpdir(), 'deep-928-web-chrome-'));
    const chrome = spawn(CHROME, [...CHROME_ARGS, `--user-data-dir=${profile}`, 'about:blank'], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let player: Player | undefined;
    try {
      const address = await devToolsOf(chrome);
      if (address === null) return blocked(`${tidy(CHROME)} opened no DevTools port within ${START_MS / 1000} s. Unblock: run where headless Chrome starts`);
      const wire = await Wire.connect(address);
      const { targetId } = await wire.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await wire.send('Target.attachToTarget', { targetId, flatten: true });
      const errors: string[] = [];
      wire.on('Runtime.exceptionThrown', (params) => { errors.push(tidy(JSON.stringify(params['exceptionDetails'] ?? params)).slice(0, 500)); });
      player = new Player(server, chrome, profile, wire, String(sessionId), errors);
      for (const domain of ['Page', 'Runtime']) await wire.send(`${domain}.enable`, {}, player.session);
      await player.visit(`${origin}${BLANK}`);
      const lacks = await player.evaluate(`(async () => !navigator.gpu ? 'no navigator.gpu' : (await navigator.gpu.requestAdapter()) ? '' : 'no adapter')()`);
      if (lacks !== '') blocked(`Chrome at ${tidy(CHROME)} offers no WebGPU here (${String(lacks)}), which the web player needs. Unblock: run on a Mac whose Chrome gives a WebGPU adapter headless`);
      await player.visit(`${origin}/index.html`);
      const state = await player.evaluate(WHEN_READY, READY_MS + CALL_MS).catch((error: Error) => tidy(error.message));
      const ready = typeof state === 'string' && state.startsWith('{') && (JSON.parse(state) as { ready: boolean }).ready;
      expect(ready, `${what}: the player is ready within ${READY_MS / 1000} s; the page says ${String(state)}, page errors ${JSON.stringify(errors.slice(0, 5))}`).toBe(true);
      return player;
    } catch (error) {
      if (player) await player.close();
      else end(server, chrome, profile);
      throw error;
    }
  }

  private async visit(url: string): Promise<void> {
    const loaded = this.wire.once('Page.domContentEventFired', START_MS);
    await this.wire.send('Page.navigate', { url }, this.session);
    await loaded;
  }

  private async evaluate(expression: string, ms = CALL_MS): Promise<unknown> {
    const answer = await this.wire.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, this.session, ms);
    const thrown = answer['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (thrown) throw Error(`${thrown.text ?? ''} ${thrown.exception?.description ?? ''}`);
    return (answer['result'] as { value?: unknown } | undefined)?.value;
  }

  async probe(ask: JsonObject, what: string): Promise<JsonObject> {
    const call = `probe(${JSON.stringify(ask)})`;
    const text = await this.evaluate(`(async () => JSON.stringify((await document.querySelector('deep-player').${call}) ?? null))()`)
      .catch((error: Error) => expect.fail(`${what}: ${call} failed in the page: ${tidy(error.message).slice(0, 600)}; page errors ${JSON.stringify(this.errors.slice(0, 3))}`));
    const answer = JSON.parse(String(text)) as JsonValue;
    expect(isObject(answer), `${what}: ${call} answers an object, got ${show(answer, 200)}`).toBe(true);
    return answer as JsonObject;
  }

  async close(): Promise<void> {
    await this.wire.send('Browser.close', {}, undefined, 5_000).catch(() => undefined);
    this.wire.close();
    end(this.server, this.chrome, this.profile);
  }
}

function devToolsOf(chrome: ChildProcess): Promise<string | null> {
  return new Promise((done) => {
    let said = '';
    // deadline: a Chrome that prints no DevTools address is BLOCKED, not waited on
    const timer = setTimeout(() => done(null), START_MS);
    const settle = (address: string | null): void => { clearTimeout(timer); done(address); };
    chrome.stderr!.on('data', (chunk: Buffer) => {
      if (said.length < 65_536) said += String(chunk);
      const found = /DevTools listening on (ws:\/\/\S+)/.exec(said);
      if (found) settle(found[1]!);
    });
    chrome.once('error', () => settle(null));
    chrome.once('exit', () => settle(null));
  });
}

function end(server: Server, chrome: ChildProcess, profile: string): void {
  server.closeAllConnections();
  server.close();
  if (chrome.pid && chrome.exitCode === null) {
    try {
      process.kill(-chrome.pid, 'SIGKILL');
    } catch {
      chrome.kill('SIGKILL');
    }
  }
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
