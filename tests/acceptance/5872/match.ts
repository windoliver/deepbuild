import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, unwatchFile, watchFile, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { FIXTURES, REPO, closers, redact, tempDir, type FreshHost, type Line } from './helpers.ts';

const SHOW = join(REPO, 'target/debug/deep-show');
const CHROME = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const FLICKS = 705_600_000;
const LIVE_MS = 15 * 60_000;
const PLAYED = 640;
const JUDGED = 600;
const STEPS_A_KEY = 18;
const PANEL = 'main';
const YOU = { pid: 3002, start: 3_000 };
const AGENT = { thread: 'thread-5872', name: 'A relay on a host you named', process: { pid: 4100, start: 1_000 } };
const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 }];
const KEYS = ['1', '2', '3', '4', '5', '6', '7'];
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css' };

class Script {
  readonly calls: Line[] = [];
  private t = 0;
  add(call: Line, gap = 0.05): number { this.t += Math.round(gap * FLICKS); return this.calls.push({ ...call, at: this.t }) - 1; }
  present(document: Line): number { return this.add({ call: 'deep show', peer: YOU, doc: document.id, document, include: ['issues'] }, 0.001); }
  scope(): number { return this.add({ call: 'scope', panel: PANEL }, 0.2); }
  click(pos: [number, number]): void { for (const type of ['down', 'up']) this.add({ call: 'input', panel: PANEL, event: { type, pos } }, type === 'down' ? 0.2 : 0.06); }
}
const children = new Set<ChildProcess>();
closers.push(async () => { for (const child of children) try { child.kill('SIGKILL'); } catch { continue; } });
function show(evidence: string, document: Line, calls: Line[], ca?: string): Promise<Line[]> {
  const scenario = {
    evidence, sessions: { 'sess-5872': AGENT }, processes: PROCESSES, panels: { [PANEL]: { rect: [0, 0, 640, 360] } }, docs: { [String(document.id)]: { panel: PANEL } },
    clock: { refresh_hz: 60, lead: 0, check: 0 }, ...(ca ? { relay_ca: ca } : {}), calls,
  };
  return new Promise((done, fail) => {
    const child = spawn(SHOW, ['run'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'], timeout: LIVE_MS, killSignal: 'SIGKILL' });
    children.add(child);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => { stdout += d; });
    child.stderr.setEncoding('utf8').on('data', (d: string) => { stderr = (stderr + d).slice(-4000); });
    child.once('error', (error) => fail(Error(`BLOCKED: deep-show could not run: ${error.message}`)));
    child.once('close', (code) => {
      children.delete(child);
      let answer: Line | undefined;
      try { answer = JSON.parse(stdout.trim().split('\n').at(-1) ?? '') as Line; } catch { answer = undefined; }
      if (code === 0 && answer?.ok && Array.isArray(answer.replies)) done(answer.replies as Line[]);
      else fail(Error(`deep-show run answered ${redact(stdout.slice(-600))} (exit ${code}); ${redact(stderr.slice(-800))}`));
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(`${JSON.stringify(scenario)}\n`);
  });
}
function watchForWrite(path: string): Promise<{ written: Promise<void> }> {
  return new Promise((watching) => {
    const written = new Promise<void>((done) => {
      const look = (): void => {
        watching({ written });
        if (existsSync(path) && statSync(path).size > 0) { unwatchFile(path, look); done(); }
      };
      watchFile(path, { interval: 100 }, look);
    });
  });
}
function evidenceWith(program: Buffer): string {
  const { dir } = tempDir();
  const digest = createHash('sha256').update(program).digest('hex');
  mkdirSync(join(dir, digest.slice(0, 2)), { recursive: true });
  writeFileSync(join(dir, digest.slice(0, 2), digest.slice(2)), program);
  return dir;
}
async function serve(dir: string): Promise<string> {
  const base = resolve(dir);
  const server = createServer((request, response) => {
    const path = decodeURIComponent((request.url ?? '/').split('?')[0]!);
    const file = resolve(base, path === '/' ? 'index.html' : path.replace(/^\/+/, ''));
    if (!file.startsWith(base + sep) || !existsSync(file)) { response.statusCode = 404; response.end(); return; }
    const body = readFileSync(file);
    response.setHeader('content-type', body.length >= 4 && body.readUInt32BE(0) === 0x0061736d ? 'application/wasm' : TYPES[extname(file)] ?? 'application/octet-stream');
    response.end(body);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
  closers.push(async () => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}

class Tab {
  private n = 0;
  private session = '';
  private readonly pending = new Map<number, { done: (r: Line) => void; fail: (e: Error) => void }>();
  private readonly heard = new Map<string, ((params: Line) => void)[]>();
  private loaded: Promise<Line> = Promise.resolve({});
  private readonly ws: WebSocket;
  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data)) as Line;
      if (typeof message.method === 'string') {
        if (message.sessionId === this.session) for (const done of this.heard.get(message.method)?.splice(0) ?? []) done((message.params ?? {}) as Line);
        return;
      }
      const waiting = this.pending.get(message.id as number);
      this.pending.delete(message.id as number);
      if (message.error) waiting?.fail(Error(String(message.error.message))); else waiting?.done((message.result ?? {}) as Line);
    });
    ws.addEventListener('close', () => {
      for (const [id, waiting] of this.pending) { this.pending.delete(id); waiting.fail(Error('the DevTools connection to headless Chrome closed')); }
    });
  }
  private next(method: string): Promise<Line> {
    return new Promise((done) => this.heard.set(method, [...(this.heard.get(method) ?? []), done]));
  }
  static async open(url: string, pin: string): Promise<Tab> {
    if (!existsSync(CHROME)) throw Error('BLOCKED: no Google Chrome here; the web player plays in headless Chrome with WebGPU');
    const { dir: profile } = tempDir();
    const chrome = spawn(CHROME, [
      '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain', '--password-store=basic', '--disable-background-networking',
      '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', `--ignore-certificate-errors-spki-list=${pin}`, `--user-data-dir=${profile}`, 'about:blank',
    ], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
    closers.push(async () => { if (chrome.pid && chrome.exitCode === null) try { process.kill(-chrome.pid, 'SIGKILL'); } catch { return; } });
    const browser = await new Promise<string>((done, fail) => {
      createInterface({ input: chrome.stderr! }).on('line', (line) => { const at = /DevTools listening on (ws:\/\/\S+)/.exec(line); if (at) done(at[1]!); });
      chrome.once('error', (error) => fail(Error(`BLOCKED: headless Chrome could not run: ${error.message}`)));
      chrome.once('exit', () => fail(Error('BLOCKED: headless Chrome exited before it opened a DevTools port')));
    });
    const ws = new WebSocket(browser);
    await new Promise<void>((done, fail) => { ws.addEventListener('open', () => done()); ws.addEventListener('error', () => fail(Error('BLOCKED: no DevTools connection to headless Chrome'))); });
    const tab = new Tab(ws);
    const { targetId } = await tab.send('Target.createTarget', { url: 'about:blank' });
    tab.session = String((await tab.send('Target.attachToTarget', { targetId, flatten: true })).sessionId);
    await tab.send('Page.enable');
    await tab.send('Runtime.enable');
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    tab.loaded = tab.next('Page.loadEventFired');
    await tab.send('Page.navigate', { url });
    return tab;
  }
  private send(method: string, params: Line = {}): Promise<Line> {
    const id = ++this.n;
    return new Promise((done, fail) => {
      this.pending.set(id, { done, fail });
      this.ws.send(JSON.stringify({ id, method, params, ...(this.session ? { sessionId: this.session } : {}) }));
    });
  }
  private async evaluate(expression: string): Promise<any> {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: false });
    if (r.exceptionDetails) throw Error(`a script in the page threw: ${JSON.stringify(r.exceptionDetails).slice(0, 600)}`);
    return r.result?.value;
  }
  async ready(): Promise<void> {
    await this.loaded;
    await this.evaluate(`new Promise((done) => {
      const ready = () => { const p = document.querySelector('deep-player'); if (!p) return false; if (p.ready) done(true); else p.addEventListener('ready', () => done(true), { once: true }); return true; };
      if (!ready()) { const seen = new MutationObserver(() => { if (ready()) seen.disconnect(); }); seen.observe(document, { childList: true, subtree: true }); }
    })`);
  }
  private until(test: string): Promise<any> {
    return this.evaluate(`new Promise((done, fail) => {
      const p = document.querySelector('deep-player');
      const test = (${test});
      const look = async () => { try { const v = await test(p); if (v) done(v); else requestAnimationFrame(look); } catch (e) { fail(e); } };
      look();
    })`);
  }
  prompt(): Promise<{ state: string; text: string; button: { x: number; y: number } | null } | null> {
    return this.evaluate(`(() => { const p = document.querySelector('[data-deep-join]'); if (!p) return null; const b = p.querySelector('button'); const r = b && !b.hidden ? b.getBoundingClientRect() : null;
      return { state: p.getAttribute('data-deep-join') || '', text: (p.textContent || '').trim(), button: r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null }; })()`);
  }
  joined(): Promise<{ refused: boolean; text: string }> {
    return this.until(`async (p) => {
      const v = await p.probe();
      if (Number(v && v.match ? v.match.ran : 0) >= 1) return { refused: false, text: '' };
      const j = document.querySelector('[data-deep-join]');
      return j && j.getAttribute('data-deep-join') === 'refused' ? { refused: true, text: (j.textContent || '').trim() } : null;
    }`);
  }
  stepsOn(steps: number): Promise<unknown> {
    return this.until(`(() => { let from = null; return async (p) => { const v = await p.probe(); const ran = Number(v && v.match ? v.match.ran : 0); if (from === null) from = ran; return ran >= from + ${steps}; }; })()`);
  }
  async settled(judged: number): Promise<Line | null> {
    const got = await this.until(`async (p) => {
      const v = await p.probe();
      const m = v && v.match !== undefined ? v.match : null;
      if (!m) return null;
      const held = new Set((m.hashes || []).map((x) => Number(x.step)));
      const all = Array.from({ length: ${judged} }, (_, step) => step).every((step) => held.has(step));
      return (m.end !== null && m.end !== undefined) || (Number(m.ran) >= ${judged} && all) ? { match: JSON.parse(JSON.stringify(m)) } : null;
    }`);
    return got.match as Line;
  }
  async click(at: { x: number; y: number }): Promise<void> {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at, button: 'none' });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at, button: 'left', buttons: 1, clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at, button: 'left', buttons: 0, clickCount: 1 });
  }
  async key(key: string): Promise<void> {
    const about = { key, code: `Digit${key}`, windowsVirtualKeyCode: key.charCodeAt(0) };
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', text: key, ...about });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...about });
  }
}

async function playBoth(h: FreshHost, port: number): Promise<{ app: Line; web: Line | null }> {
  const fixture = JSON.parse(readFileSync(join(FIXTURES, 'paddle.json'), 'utf8')) as { net: string; document: Line; program: string; plays: Line[] };
  const document = fixture.document;
  document.items[fixture.net].params.relay = `https://${h.name}${port === 443 ? '' : `:${port}`}`;
  const program = Buffer.from(fixture.program, 'base64');
  const [appStore, webStore] = [evidenceWith(program), evidenceWith(program)];
  const bundle = join(tempDir().dir, 'bundle');
  const out = new Script();
  out.present(document);
  const exported = out.add({ call: 'export', doc: document.id, out: bundle, video: { codec: 'web' } });
  const sent = await show(webStore, document, out.calls);
  if (!existsSync(join(bundle, 'index.html'))) throw Error(`the web export delivered no bundle: ${redact(JSON.stringify([sent[0]?.issues, sent[exported]]).slice(0, 1200))}`);
  const origin = await serve(bundle);
  const look = new Script();
  look.present(document);
  const seen = look.scope();
  const button = (await show(appStore, document, look.calls, h.certs.ca))[seen]?.state?.join?.button as number[] | undefined;
  if (!Array.isArray(button)) throw Error('the app shows no Join prompt for the piece');
  const linkFile = join(tempDir().dir, 'link');
  const play = new Script();
  play.present(document);
  play.scope();
  play.click([button[0]! + button[2]! / 2, button[1]! + button[3]! / 2]);
  const played = play.add({ call: 'play_match', panel: PANEL, steps: PLAYED, plays: fixture.plays, link_to: linkFile });
  const { written } = await watchForWrite(linkFile);
  let over = false;
  const app = show(appStore, document, play.calls, h.certs.ca).finally(() => { over = true; });
  app.catch(() => undefined);
  const ended = app.then(() => null, () => null);
  await Promise.race([written, ended.then(async () => {
    unwatchFile(linkFile);
    if (existsSync(linkFile) && statSync(linkFile).size > 0) return;
    throw Error(`the app's copy ended before it wrote the first player's link: ${redact(JSON.stringify((await app)[played]).slice(0, 1200))}`);
  })]);
  const link = readFileSync(linkFile, 'utf8').trim();
  const tab = await Tab.open(`${origin}/index.html${link.slice(link.indexOf('#'))}`, h.certs.pin);
  await tab.ready();
  const prompt = await tab.prompt();
  if (!prompt?.button) throw Error(`the web player draws no Join prompt with a button: ${JSON.stringify(prompt)}`);
  if (!prompt.text.includes(h.name)) throw Error(`the web player's Join prompt doesn't name ${h.name}: ${prompt.text}`);
  await tab.click(prompt.button);
  const joined = await Promise.race([tab.joined(), ended]);
  if (joined?.refused) throw Error(`the web player's Join was refused: ${joined.text}`);
  for (let i = 0; !over; i++) {
    await tab.key(KEYS[(i * 3) % KEYS.length]!);
    await Promise.race([tab.stepsOn(STEPS_A_KEY), ended]);
  }
  const reply = (await app)[played]!;
  const web = await tab.settled(JUDGED);
  return { app: reply, web };
}

export async function judgeMatch(h: FreshHost, port: number): Promise<string[]> {
  if (!existsSync(SHOW)) throw Error('BLOCKED: deep-show isn\'t built at <checkout>/target/debug/deep-show (README: Run it)');
  const { app, web } = await playBoth(h, port);
  const failures: string[] = [];
  const hashes = (copy: Line | null): Map<number, string> => new Map(((copy?.hashes ?? []) as Line[]).map((x) => [Number(x.step), String(x.hash)]));
  const [a, b] = [hashes(app), hashes(web)];
  const steps = Array.from({ length: JUDGED }, (_, step) => step);
  for (const [whose, copy, held] of [['the app\'s', app, a], ['the web player\'s', web, b]] as const) {
    if (!(Number(copy?.ran ?? 0) >= JUDGED)) failures.push(`${whose} copy ran ${String(copy?.ran ?? 0)} match steps, not ${JUDGED}: ${redact(JSON.stringify(copy?.code ? copy : copy?.fault ?? copy?.desync ?? copy?.end ?? null).slice(0, 600))}`);
    const missing = steps.filter((step) => !held.has(step));
    if (missing.length) failures.push(`${whose} copy holds no full-state hash for ${missing.length} of ${JUDGED} steps, the first ${missing[0]}`);
  }
  const parted = steps.find((step) => a.has(step) && b.has(step) && a.get(step) !== b.get(step));
  if (parted !== undefined) failures.push(`the copies' full-state hashes part at match step ${parted}: ${a.get(parted)} in the app, ${b.get(parted)} in the web player`);
  const inputs = ((app.record?.track ?? []) as Line[]).filter((e) => e.player === 2 && Number(e.t) < JUDGED * (FLICKS / 60)).length;
  if (inputs === 0) failures.push('no input of the web player reached the app\'s copy');
  return failures;
}
