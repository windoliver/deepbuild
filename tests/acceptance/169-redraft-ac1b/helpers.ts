import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const TIMEOUT = 2_700_000;
const BUILD_TIMEOUT = 3_600_000;
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const SHOW = 'deep-show';
const FULL = 'full';
const FLICKS = 705_600_000;

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const show = (v: unknown, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v, 600)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}: ${failures.length} failures, the first: ${failures.slice(0, 12).join(' | ')}`).toEqual([]);
}
function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}

export function useShow(): () => string {
  let dir = '';
  let built = { bin: '', error: 'the build did not run' };
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-169-ac1b-bin-'));
    const args = ['build', '--locked', '--bin', SHOW, '--no-default-features', '--features', FULL];
    const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
    const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
    const bin = join(dir, SHOW);
    const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
    if (r.error) built = { bin, error: `cargo could not run: ${r.error.message}` };
    else if (r.status !== 0) built = { bin, error: `cargo ${args.join(' ')} failed:\n${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-4000)}` };
    else { copyFileSync(join(target, 'debug', SHOW), bin); built = { bin, error: '' }; }
  }, BUILD_TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(built.error, `${SHOW} builds with features ${FULL}`).toBe('');
    return built.bin;
  };
}

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-169-ac1b-')); made.push(d); return d; };
}

const DOC = '01JB169B0000000000000000A1';
const YOU_PEER: JsonObject = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];

export function runShow(bin: string, evidence: string, document: JsonObject, calls: JsonObject[], what: string): JsonObject[] {
  const all = [{ call: 'deep show', peer: YOU_PEER, doc: DOC, document, include: ['issues'] }, ...calls];
  const sc = { evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } }, calls: all };
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: TIMEOUT - 600_000, killSignal: 'SIGKILL' });
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  expect(timedOut, `${what}: deep-show run finished within its timeout`).toBe(false);
  expect(r.error?.message ?? '', `${what}: deep-show run ran`).toBe('');
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0; stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  let answer: JsonValue = null;
  try { answer = JSON.parse(lines[0]!) as JsonValue; } catch { answer = lines[0]!; }
  const out = obj(answer, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run takes the scenario: ${show(out)}`).toBe(true);
  const replies = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(all.length);
  expect(replies[0]!['outcome'], `${what}: the walkthrough is presented: ${show(replies[0])}`).toBe('presented');
  return replies.slice(1);
}

export type Controls = { stage: string; explode: boolean; color: string };
export const STAGES = ['s1', 's2', 's3', 's4'] as const;
export const COLORS = ['amber', 'teal', 'plum'] as const;
const STAGE_KEYS: Record<string, string> = { '1': 's1', '2': 's2', '3': 's3', '4': 's4' };
const EXPLODE_KEY = 'x';
const COLOR_KEYS: Record<string, string> = { a: 'amber', t: 'teal', p: 'plum' };
const COLOR_ROLES: Record<string, string> = { amber: 'accent', teal: 'session_readout', plum: 'term_magenta' };
const PROGRESS: Record<string, number> = { s1: 70, s2: 140, s3: 210, s4: 280 };
const SIZE = [320, 180];
const RATE = [30, 1];
export const comboName = (c: Controls): string => `stage=${c.stage} explode=${c.explode} color=${c.color}`;
export const ALL_COMBOS: Controls[] = STAGES.flatMap((stage) => [false, true].flatMap((explode) => COLORS.map((color) => ({ stage, explode, color }))));

const rect = (id: string, box: number[], role: string, k: number, itemRole: string): JsonObject =>
  ({ id, kind: 'rect@1', name: id, role: itemRole, order: `a${String(k).padStart(4, '0')}`, params: { box, paint: { fill: { role } } }, at: { pos: [0, 0, 0] } });
const keyOf = (keys: Record<string, string>, value: string): string => Object.keys(keys).find((k) => keys[k] === value)!;

export function walkthroughDoc(): JsonObject {
  const [w, h] = SIZE as [number, number];
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000cam', params: { projection: 'orthographic', target: [w / 2, h / 2, 0], view_width: w } },
    rect('back', [0, 0, w, h], 'ground', 1, 'decoration'),
    rect('progress', [20, 160, PROGRESS['s1']!, 8], 'muted', 2, 'part'),
    rect('part_l', [110, 60, 50, 60], COLOR_ROLES['amber']!, 3, 'part'),
    rect('part_r', [160, 60, 50, 60], COLOR_ROLES['amber']!, 4, 'part'),
    ...STAGES.map((s, i) => rect(`tab_${s}`, [20 + 75 * i, 8, 55, 22], 'raised', 10 + i, 'part')),
    rect('open_btn', [10, 50, 40, 30], 'ink', 20, 'part'),
    rect('close_btn', [10, 95, 40, 30], 'muted', 21, 'part'),
    ...COLORS.map((c, i) => rect(`swatch_${c}`, [270, 45 + 35 * i, 40, 25], COLOR_ROLES[c]!, 30 + i, 'part')),
  ];
  const patch = (c: string): JsonObject[] => ['part_l', 'part_r'].map((p) => ({ op: 'set', path: `items/${p}/params/paint/fill/role`, value: COLOR_ROLES[c]! }));
  const follow = (control: string, values: JsonObject, span: string): JsonObject => ({ source: { control, values }, model: { transition: { span, interp: { ease: { name: 'linear' } } } } });
  return {
    format: 1, id: DOC, profile: 'film', title: 'A product walkthrough', description: 'Four stages, an explode toggle and three colors: the #169 AC1 redraft b walkthrough.',
    size: SIZE, camera: 'cam', transport: { span: '60s', frame_rate: RATE },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    controls: {
      stage: {
        kind: 'stages', class: 'document', label: 'Stage', role: 'tablist', default: 's1',
        stages: Object.fromEntries(STAGES.map((s, i) => [s, { label: `Stage ${i + 1}` }])),
        targets: Object.fromEntries(STAGES.map((s) => [s, `tab_${s}`])),
        keys: { ...STAGE_KEYS },
      },
      explode: { kind: 'toggle', class: 'document', label: 'Explode', role: 'switch', default: false, targets: { true: 'open_btn', false: 'close_btn' }, keys: { [EXPLODE_KEY]: 'toggle' } },
      color: {
        kind: 'choice', class: 'document', label: 'Color', role: 'radiogroup', variant: 'color',
        targets: Object.fromEntries(COLORS.map((c) => [c, `swatch_${c}`])), keys: { ...COLOR_KEYS },
      },
    },
    variants: { color: { default: 'amber', options: COLORS.map((c) => ({ name: c, label: c[0]!.toUpperCase() + c.slice(1), patch: patch(c) })) } },
    channels: {
      progress: { target: 'items/progress/params/box/2', type: 'f32', follow: follow('stage', { ...PROGRESS }, '0.3s') },
      explode_l: { target: 'items/part_l/params/box/0', type: 'f32', follow: follow('explode', { false: 110, true: 80 }, '0.5s') },
      explode_r: { target: 'items/part_r/params/box/0', type: 'f32', follow: follow('explode', { false: 160, true: 190 }, '0.5s') },
    },
  };
}

export function pageExport(out: string): JsonObject {
  return { call: 'export', doc: DOC, out, video: { codec: 'page' }, size: SIZE, frame_rate: RATE };
}
export function appStillExport(out: string, c: Controls): JsonObject {
  const entry = (seq: number, control: string, value: JsonValue): JsonObject => ({ t: 0, seq, control, value, writer: 'you', player: 1 });
  return {
    call: 'export', doc: DOC, out, video: { codec: 'png_seq' }, size: SIZE, frame_rate: RATE, range: { still: { t: FLICKS } },
    track: [entry(0, 'stage', c.stage), entry(1, 'explode', c.explode), entry(2, 'color', c.color)],
  };
}
export function exportedReceipt(reply: JsonObject, what: string): JsonObject {
  expect(reply['outcome'], `${what} is exported: ${show(reply)}`).toBe('exported');
  return obj(reply['receipt'], `${what}: its receipt`);
}
export function firstFrameHash(reply: JsonObject, what: string): string {
  const hashes = arr(exportedReceipt(reply, what)['frame_hashes'], `${what}: frame_hashes`);
  expect(hashes.length, `${what}: one frame`).toBe(1);
  expect(typeof hashes[0], `${what}: frame_hashes[0] is a hex string`).toBe('string');
  return String(hashes[0]).toLowerCase();
}

export interface PageState { id: string; controls: Controls }
export function manifestStates(folder: string): { start: string; states: PageState[] } {
  const file = join(folder, 'manifest.json');
  expect(existsSync(file), `the page folder holds manifest.json`).toBe(true);
  const m = obj(JSON.parse(readFileSync(file, 'utf8')) as JsonValue, 'manifest.json');
  const states = arr(m['states'], 'manifest.json states').map((v, i) => {
    const s = obj(v, `manifest state ${i}`);
    const c = obj(s['controls'], `manifest state ${String(s['id'])} controls`);
    return { id: String(s['id']), controls: { stage: c['stage'] as string, explode: c['explode'] as boolean, color: c['color'] as string } };
  });
  return { start: String(m['start']), states };
}

export type Step = { how: 'click' | 'key'; name: string; expect: Controls };
export function walkSteps(): Step[] {
  const steps: Step[] = [];
  let now: Controls = { stage: 's1', explode: false, color: 'amber' };
  const targetOf = (control: keyof Controls, value: string | boolean): string => `${control}/${String(value)}`;
  const keyFor = (control: keyof Controls, value: string | boolean): string =>
    control === 'stage' ? keyOf(STAGE_KEYS, String(value)) : control === 'color' ? keyOf(COLOR_KEYS, String(value)) : EXPLODE_KEY;
  const move = (control: keyof Controls, value: string | boolean): void => {
    const before = now;
    const after = { ...now, [control]: value } as Controls;
    steps.push({ how: 'click', name: targetOf(control, value), expect: after });
    steps.push({ how: 'key', name: keyFor(control, before[control]), expect: before });
    steps.push({ how: 'key', name: keyFor(control, value), expect: after });
    now = after;
  };
  STAGES.forEach((stage, i) => {
    if (i > 0) move('stage', stage);
    move('color', 'teal');
    move('color', 'plum');
    move('explode', !now.explode);
    move('color', 'teal');
    move('color', 'amber');
  });
  steps.push({ how: 'click', name: targetOf('stage', 's1'), expect: { ...now, stage: 's1' } });
  return steps;
}
export const ALL_KEYS = [...Object.keys(STAGE_KEYS), EXPLODE_KEY, ...Object.keys(COLOR_KEYS)];
export const ALL_TARGETS = [...STAGES.map((s) => `stage/${s}`), 'explode/true', 'explode/false', ...COLORS.map((c) => `color/${c}`)];

const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHROME_ARGS = [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain',
  '--password-store=basic', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--autoplay-policy=no-user-gesture-required',
];
const RECORDER = `(() => {
  const seen = [];
  window.__walk = { seen };
  new MutationObserver((records) => {
    for (const r of records) seen.push({ attr: r.attributeName, old: r.oldValue });
  }).observe(document, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['data-deep-state', 'data-deep-edge'] });
})();`;

type Message = { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown>; error?: { message: string }; sessionId?: string };

export class OfflinePage {
  readonly requests: string[] = [];
  readonly errors: string[] = [];
  private n = 0;
  private session = '';
  private readonly pending = new Map<number, { done: (r: Record<string, unknown>) => void; fail: (e: Error) => void }>();
  private constructor(private readonly chrome: ChildProcess, private readonly profile: string, private readonly ws: WebSocket) {
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data)) as Message;
      if (m.id !== undefined) {
        const p = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) p?.fail(Error(m.error.message)); else p?.done(m.result ?? {});
      } else if (m.method === 'Network.requestWillBeSent') {
        this.requests.push(String((m.params?.['request'] as { url?: string } | undefined)?.url ?? ''));
      } else if (m.method === 'Runtime.exceptionThrown') {
        this.errors.push(show(m.params?.['exceptionDetails'] ?? m.params, 400));
      }
    });
  }

  static async open(indexHtml: string): Promise<OfflinePage> {
    if (!existsSync(CHROME)) blocked(`no Google Chrome at ${CHROME}; set CHROME_BIN`);
    const profile = mkdtempSync(join(tmpdir(), 'deep-169-ac1b-chrome-'));
    const chrome = spawn(CHROME, [...CHROME_ARGS, `--user-data-dir=${profile}`, 'about:blank'], { detached: true, stdio: 'ignore' });
    const portFile = join(profile, 'DevToolsActivePort');
    const until = Date.now() + 180_000;
    while (!existsSync(portFile) || readFileSync(portFile, 'utf8').split('\n').length < 2) {
      if (Date.now() > until || chrome.exitCode !== null) { stopChrome(chrome, profile); blocked(`${CHROME} opened no DevTools port within 180 s`); }
      await sleep(100);
    }
    const [port, path] = readFileSync(portFile, 'utf8').split('\n');
    const ws = new WebSocket(`ws://127.0.0.1:${port!.trim()}${path!.trim()}`);
    await new Promise<void>((done, fail) => { ws.addEventListener('open', () => done()); ws.addEventListener('error', () => fail(Error('no DevTools connection'))); });
    const page = new OfflinePage(chrome, profile, ws);
    const { targetId } = await page.send('Target.createTarget', { url: 'about:blank' }) as { targetId: string };
    const { sessionId } = await page.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
    page.session = sessionId;
    await page.send('Network.enable');
    await page.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await page.send('Network.setCacheDisabled', { cacheDisabled: true });
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORDER });
    await page.send('Page.navigate', { url: pathToFileURL(indexHtml).href });
    return page;
  }

  private send(method: string, params: Record<string, unknown> = {}, timeoutMs = 60_000): Promise<Record<string, unknown>> {
    const id = ++this.n;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => { this.pending.delete(id); fail(Error(`${method}: no answer within ${timeoutMs} ms`)); }, timeoutMs);
      this.pending.set(id, { done: (r) => { clearTimeout(timer); done(r); }, fail: (e) => { clearTimeout(timer); fail(e); } });
      this.ws.send(JSON.stringify({ id, method, params, ...(this.session && !/^(Target|Browser)\./.test(method) ? { sessionId: this.session } : {}) }));
    });
  }

  async read<T>(expression: string): Promise<T> {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r['exceptionDetails']) throw Error(`the page threw on ${expression.slice(0, 120)}: ${show(r['exceptionDetails'], 400)}`);
    return (r['result'] as { value: T }).value;
  }

  async now(): Promise<{ state: string | null; edge: string | null; seen: number }> {
    return this.read(`({ state: document.documentElement.getAttribute('data-deep-state'), edge: document.documentElement.getAttribute('data-deep-edge'), seen: window.__walk ? window.__walk.seen.length : 0 })`);
  }

  async shown(): Promise<string | null> {
    const deadline = Date.now() + 60_000;
    for (;;) {
      const s = await this.now();
      if (s.state !== null && s.edge === null) return s.state;
      if (Date.now() > deadline) return null;
      await sleep(100);
    }
  }

  async click(target: string): Promise<string | null> {
    const at = await this.read<{ x: number; y: number } | null>(`(() => {
      const e = document.querySelector('[data-deep-target="' + CSS.escape(${JSON.stringify(target)}) + '"]');
      if (!e) return null;
      e.scrollIntoView({ block: 'center', inline: 'center' });
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
    })()`);
    if (!at) return `no visible [data-deep-target="${target}"] on the page`;
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', buttons: 1, clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', buttons: 0, clickCount: 1 });
    return null;
  }

  async press(key: string): Promise<void> {
    await this.read(`(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); return true; })()`);
    const digit = /^[0-9]$/.test(key);
    const code = digit ? `Digit${key}` : `Key${key.toUpperCase()}`;
    const vk = key.toUpperCase().charCodeAt(0);
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, text: key, unmodifiedText: key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  }

  async landing(seenBefore: number): Promise<{ state: string | null; problem: string | null }> {
    const deadline = Date.now() + 30_000;
    for (;;) {
      const s = await this.now();
      const started = await this.read<boolean>(`window.__walk.seen.slice(${seenBefore}).some((x) => x.attr === 'data-deep-edge' && x.old === null)`);
      if (started && s.edge === null && s.state !== null) return { state: s.state, problem: null };
      if (Date.now() > deadline) return { state: s.state, problem: `no edge played and landed within 30 s (shows ${String(s.state)}, edge ${String(s.edge)}, an edge started: ${started})` };
      await sleep(50);
    }
  }

  async stillShown(): Promise<string | null> {
    return this.read<string | null>(`(() => {
      const shown = [...document.images].filter((i) => !i.hidden && getComputedStyle(i).display !== 'none' && getComputedStyle(i).visibility !== 'hidden' && i.getBoundingClientRect().width > 0 && i.getAttribute('src'));
      shown.sort((a, b) => b.getBoundingClientRect().width * b.getBoundingClientRect().height - a.getBoundingClientRect().width * a.getBoundingClientRect().height);
      return shown.length ? new URL(shown[0].getAttribute('src'), document.baseURI).href : null;
    })()`);
  }

  async close(): Promise<void> {
    await this.send('Browser.close', {}, 5_000).catch(() => undefined);
    this.ws.close();
    stopChrome(this.chrome, this.profile);
  }
}
function stopChrome(chrome: ChildProcess, profile: string): void {
  if (chrome.pid && chrome.exitCode === null) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch (e) { void e; } }
  rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}

export function requestsOutside(requests: readonly string[], folder: string): string[] {
  const root = resolve(folder) + sep;
  return requests.filter((url) => {
    if (!url.startsWith('file:')) return true;
    return !resolve(fileURLToPath(url)).startsWith(root);
  });
}
export const fileOf = (url: string): string => fileURLToPath(url);

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
export function pngAsBgra(file: Buffer): { width: number; height: number; bgra: Buffer } {
  if (!file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('not a PNG');
  let p = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (p < file.length) {
    const len = file.readUInt32BE(p); const type = file.toString('latin1', p + 4, p + 8); const body = file.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; } else if (type === 'IDAT') data.push(body); else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}`);
  const ch = color === 6 ? 4 : 3; const stride = width * ch;
  const raw = inflateSync(Buffer.concat(data));
  const bgra = Buffer.alloc(width * height * 4);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? line[i - ch]! : 0; const b = prev[i]!; const c = i >= ch ? prev[i - ch]! : 0; const x = line[i]!;
      line[i] = (f === 0 ? x : f === 1 ? x + a : f === 2 ? x + b : f === 3 ? x + ((a + b) >> 1) : x + paeth(a, b, c)) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      bgra[o] = line[x * ch + 2]!; bgra[o + 1] = line[x * ch + 1]!; bgra[o + 2] = line[x * ch]!; bgra[o + 3] = ch === 4 ? line[x * ch + 3]! : 255;
    }
    prev = line;
  }
  return { width, height, bgra };
}

const BLAKE3_NOTICE = "BLAKE3 hash mode, ported from BLAKE3's reference implementation (BLAKE3-team/BLAKE3, Jack O'Connor and Samuel Neves; CC0-1.0 OR Apache-2.0)";
const IV = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const PERM = [2, 6, 3, 10, 7, 0, 4, 13, 1, 11, 12, 5, 9, 14, 15, 8];
const CHUNK_START = 1; const CHUNK_END = 2; const PARENT = 4; const ROOT = 8;
const rotr = (x: number, k: number): number => ((x >>> k) | (x << (32 - k))) >>> 0;
function g(s: number[], a: number, b: number, c: number, d: number, x: number, y: number): void {
  s[a] = (s[a]! + s[b]! + x) >>> 0; s[d] = rotr(s[d]! ^ s[a]!, 16);
  s[c] = (s[c]! + s[d]!) >>> 0; s[b] = rotr(s[b]! ^ s[c]!, 12);
  s[a] = (s[a]! + s[b]! + y) >>> 0; s[d] = rotr(s[d]! ^ s[a]!, 8);
  s[c] = (s[c]! + s[d]!) >>> 0; s[b] = rotr(s[b]! ^ s[c]!, 7);
}
function compress(cv: number[], m: number[], counter: number, len: number, flags: number): number[] {
  const s = [...cv, IV[0]!, IV[1]!, IV[2]!, IV[3]!, counter >>> 0, Math.floor(counter / 2 ** 32) >>> 0, len, flags];
  let w = [...m];
  for (let r = 0; r < 7; r++) {
    g(s, 0, 4, 8, 12, w[0]!, w[1]!); g(s, 1, 5, 9, 13, w[2]!, w[3]!); g(s, 2, 6, 10, 14, w[4]!, w[5]!); g(s, 3, 7, 11, 15, w[6]!, w[7]!);
    g(s, 0, 5, 10, 15, w[8]!, w[9]!); g(s, 1, 6, 11, 12, w[10]!, w[11]!); g(s, 2, 7, 8, 13, w[12]!, w[13]!); g(s, 3, 4, 9, 14, w[14]!, w[15]!);
    if (r < 6) w = PERM.map((p) => w[p]!);
  }
  for (let i = 0; i < 8; i++) { s[i] = (s[i]! ^ s[i + 8]!) >>> 0; s[i + 8] = (s[i + 8]! ^ cv[i]!) >>> 0; }
  return s;
}
const blockWords = (b: Uint8Array): number[] => Array.from({ length: 16 }, (_, i) => (b[4 * i]! | (b[4 * i + 1]! << 8) | (b[4 * i + 2]! << 16) | (b[4 * i + 3]! << 24)) >>> 0);
interface Out { cv: number[]; m: number[]; counter: number; len: number; flags: number }
const chaining = (o: Out): number[] => compress(o.cv, o.m, o.counter, o.len, o.flags).slice(0, 8);
function blake3Raw(input: Uint8Array): string {
  const stack: number[][] = [];
  const chunks = Math.max(1, Math.ceil(input.length / 1024));
  let last: Out | null = null;
  for (let c = 0; c < chunks; c++) {
    const start = c * 1024; const end = Math.min(input.length, start + 1024);
    const blocks = Math.max(1, Math.ceil((end - start) / 64));
    let cv = IV; let out: Out | null = null;
    for (let b = 0; b < blocks; b++) {
      const o = start + 64 * b; const len = Math.min(64, end - o);
      const block = new Uint8Array(64); block.set(input.subarray(o, o + len));
      const flags = (b === 0 ? CHUNK_START : 0) | (b === blocks - 1 ? CHUNK_END : 0);
      if (b === blocks - 1) out = { cv, m: blockWords(block), counter: c, len, flags };
      else cv = compress(cv, blockWords(block), c, 64, flags).slice(0, 8);
    }
    if (c === chunks - 1) { last = out; break; }
    let chunkCv = chaining(out!);
    let total = c + 1;
    while ((total & 1) === 0) { chunkCv = compress(IV, [...stack.pop()!, ...chunkCv], 0, 64, PARENT).slice(0, 8); total >>= 1; }
    stack.push(chunkCv);
  }
  let out = last!;
  for (let i = stack.length - 1; i >= 0; i--) out = { cv: IV, m: [...stack[i]!, ...chaining(out)], counter: 0, len: 64, flags: PARENT };
  const s = compress(out.cv, out.m, 0, out.len, out.flags | ROOT);
  const bytes = Buffer.alloc(32);
  for (let i = 0; i < 8; i++) bytes.writeUInt32LE(s[i]!, 4 * i);
  return bytes.toString('hex');
}
const VECTORS = [
  { bytes: 0, digest: 'af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262' },
  { bytes: 1024, digest: '42214739f095a406f3fc83deb889744ac00df831c10daa55189b5d121c855af7' },
  { bytes: 4096, digest: '015094013f57a5277b59d8475c0501042c0b642e531b0a1c8f58d2163229e969' },
  { bytes: 102400, digest: 'bc3e3d41a1146b069abffad3c0d44860cf664390afce4d9661f7902e7943e085' },
];
let checked = false;
export function rawFrameHash(png: Buffer): string {
  if (!checked) {
    for (const v of VECTORS) {
      const got = blake3Raw(Buffer.from(Array.from({ length: v.bytes }, (_, i) => i % 251)));
      if (got !== v.digest) throw Error(`${BLAKE3_NOTICE}: gives ${got} for the ${v.bytes}-byte published vector, not ${v.digest}`);
    }
    checked = true;
  }
  return blake3Raw(pngAsBgra(png).bgra);
}
