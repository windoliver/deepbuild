import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { expect } from 'vitest';
import { type Image, blocked, decodePng, inconclusive } from '../464/helpers.ts';

const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const FLAGS = [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain', '--password-store=basic',
  '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb',
];
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css', '.png': 'image/png' };
const READY_MS = 180_000;

async function served(folder: string): Promise<{ server: Server; origin: string }> {
  const root = resolve(folder);
  const server = createServer((request, response) => {
    const path = decodeURIComponent((request.url ?? '/').split(/[?#]/)[0]!);
    const file = resolve(root, `.${path.endsWith('/') ? `${path}index.html` : path}`);
    if (!file.startsWith(root + sep) || !existsSync(file)) return void response.writeHead(404).end();
    const body = readFileSync(file);
    const type = body.subarray(0, 4).toString('latin1') === '\0asm' ? 'application/wasm' : TYPES[extname(file)] ?? 'application/octet-stream';
    response.writeHead(200, { 'content-type': type }).end(body);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return { server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

async function opened(profile: string): Promise<{ chrome: ChildProcess; port: string }> {
  if (!existsSync(CHROME)) inconclusive(`no Google Chrome at ${CHROME} to open the page in`);
  const chrome = spawn(CHROME, [...FLAGS, `--user-data-dir=${profile}`, 'about:blank'], { detached: true, stdio: 'ignore' });
  const file = join(profile, 'DevToolsActivePort');
  for (let waited = 0; waited < 60_000 && chrome.exitCode === null; waited += 100) {
    const port = existsSync(file) ? readFileSync(file, 'utf8').split('\n')[0]!.trim() : '';
    if (port !== '') return { chrome, port };
    await pause(100);
  }
  ended(chrome);
  return inconclusive(`${CHROME} opened no DevTools port within 60 s`);
}
function ended(chrome: ChildProcess): void {
  if (!chrome.pid || chrome.exitCode !== null) return;
  try { process.kill(-chrome.pid, 'SIGKILL'); } catch { chrome.kill('SIGKILL'); }
}

type Evaluate = <T>(expression: string) => Promise<T>;
interface Answer { id?: number; error?: { message: string }; result?: { result?: { value?: unknown }; exceptionDetails?: { text?: string; exception?: { description?: string } } } }
async function page(port: string, url: string): Promise<{ evaluate: Evaluate; close: () => void }> {
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json() as { webSocketDebuggerUrl: string };
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise<void>((done, fail) => { socket.addEventListener('open', () => done()); socket.addEventListener('error', () => fail(Error('no DevTools connection to the page'))); });
  let calls = 0;
  const evaluate: Evaluate = <T>(expression: string) => new Promise<T>((done, fail) => {
    const id = ++calls;
    const timer = setTimeout(() => fail(Error('the page answered nothing within 120 s')), 120_000);
    const heard = (event: MessageEvent): void => {
      const m = JSON.parse(String(event.data)) as Answer;
      if (m.id !== id) return;
      clearTimeout(timer);
      socket.removeEventListener('message', heard);
      const thrown = m.error?.message ?? m.result?.exceptionDetails?.exception?.description ?? m.result?.exceptionDetails?.text;
      if (thrown) fail(Error(`the page's script threw: ${thrown}`)); else done(m.result?.result?.value as T);
    };
    socket.addEventListener('message', heard);
    socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
  });
  return { evaluate, close: () => socket.close() };
}

const STATE = `(() => ({ ready: document.querySelector('deep-player')?.ready === true, notices: [...document.querySelectorAll('[data-deep-notice]')].map((e) => e.textContent.trim()).join('; ') }))()`;
const FIRST_FRAME = `(() => { const player = document.querySelector('deep-player'); const canvas = player.querySelector('canvas'); if (!canvas) return '';
  player.currentTime = 1; player.currentTime = 0; return canvas.toDataURL('image/png'); })()`;
const ADAPTER = `(async () => !!(navigator.gpu && await navigator.gpu.requestAdapter()))()`;

async function playerReady(evaluate: Evaluate): Promise<void> {
  let state = { ready: false, notices: '' };
  for (const until = Date.now() + READY_MS; !state.ready && Date.now() < until; await pause(200)) state = await evaluate<typeof state>(STATE).catch(() => state);
  if (state.ready) return;
  if (!await evaluate<boolean>(ADAPTER).catch(() => false)) inconclusive('headless Chrome offers no WebGPU adapter here');
  expect.fail(`the page's player isn't ready within ${READY_MS / 1000} s; its notices: ${state.notices || 'none'}`);
}

export async function pageFrame(folder: string): Promise<Image> {
  const profile = mkdtempSync(join(tmpdir(), 'deep-5685-chrome-'));
  const { server, origin } = await served(folder);
  let chrome: ChildProcess | undefined;
  try {
    const browser = await opened(profile);
    chrome = browser.chrome;
    const { evaluate, close } = await page(browser.port, `${origin}/index.html`);
    await playerReady(evaluate);
    const url = await evaluate<string>(FIRST_FRAME);
    close();
    if (!url) blocked('the page has no deep-player canvas');
    return decodePng(Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
  } finally {
    if (chrome) { const gone = new Promise((done) => chrome!.once('exit', done)); ended(chrome); if (chrome.exitCode === null) await Promise.race([gone, pause(10_000)]); }
    server.closeAllConnections();
    server.close();
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
