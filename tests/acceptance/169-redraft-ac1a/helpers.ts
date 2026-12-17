import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';
import { bgra, blake3, decodePng } from '../501/helpers.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const ID = 'AC1 #169.b1f34a83';
export const TIMEOUT = 7_200_000;

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  PATH: `/opt/homebrew/opt/rustup/bin:${process.env['PATH'] ?? ''}`,
};
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export const show = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v)}`).toBe(true);
  return v as JsonValue[];
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${show(v)}`).toBe('string');
  return v as string;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}

export const FLICKS = 705_600_000;
export const fl = (s: number): number => Math.round(s * FLICKS);

export function useShow(): () => string {
  let dir = '';
  let built = { bin: '', error: 'the build did not run' };
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-169-ac1a-bin-'));
    const args = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
    const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...CARGO_ENV } });
    if (r.error) { built = { bin: '', error: `cargo could not run: ${r.error.message}` }; return; }
    if (r.status !== 0) {
      const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l));
      built = { bin: '', error: `cargo ${args.join(' ')} failed:\n${lines.join('\n').slice(-4000)}` };
      return;
    }
    const bin = join(dir, 'deep-show');
    copyFileSync(join(TARGET, 'debug', 'deep-show'), bin);
    built = { bin, error: '' };
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(built.error, 'deep-show builds: cargo build --locked --bin deep-show --no-default-features --features full').toBe('');
    return built.bin;
  };
}

export function useTemp(): () => string {
  const made: string[] = [];
  afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-169-ac1a-')); made.push(d); return d; };
}

export function runShow(bin: string, scenario: JsonObject, what: string): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 3_600_000, killSignal: 'SIGKILL' });
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  expect(timedOut, `${what}: deep-show run finished within its timeout`).toBe(false);
  expect(r.error?.message ?? '', `${what}: deep-show run ran`).toBe('');
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0; stdout: ${stdout.slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: deep-show run writes one answer line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  expect(answer['ok'], `${what}: deep-show run takes the scenario: ${show(answer, 3000)}`).toBe(true);
  const replies = arr(answer['replies'], `${what}: replies`).map((v, i) => obj(v, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(arr(scenario['calls'], 'calls').length);
  return replies;
}

const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
];
const YOU_PEER: JsonObject = { pid: 3002, start: 3_000 };
export const DOC = '01JB169A000000000000000001';

export function scenario(evidence: string, calls: JsonObject[]): JsonObject {
  return { evidence, sessions: {}, processes: PROCESSES, panels: { p0: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'p0' } }, calls };
}
export const presentCall = (document: JsonObject): JsonObject =>
  ({ call: 'deep show', peer: YOU_PEER, doc: DOC, document, include: ['issues'] });
export function presented(reply: JsonObject, what: string): void {
  expect(reply['outcome'], `${what} is presented: ${show(reply, 3000)}`).toBe('presented');
}

export const SIZE: [number, number] = [480, 270];
export const RATE: [number, number] = [30, 1];
export const STAGES = { intro: 'Intro', lid: 'Lid', body: 'Body', base: 'Base' } as const;
export const COLORS = { sand: { label: 'Sand', role: 'muted' }, sea: { label: 'Sea', role: 'session_readout' }, plum: { label: 'Plum', role: 'session_line' } } as const;
export type Stage = keyof typeof STAGES;
export type Color = keyof typeof COLORS;
export const STAGE_IDS = Object.keys(STAGES) as Stage[];
export const COLOR_IDS = Object.keys(COLORS) as Color[];
export const EXPLODE = [false, true] as const;
export const CONTROL_KEYS = ['ArrowDown', 'ArrowUp', 'e', '1', '2', '3'];
export const TARGET_LABELS = [...Object.values(STAGES), ...Object.values(COLORS).map((c) => c.label)];

const rect = (id: string, box: [number, number, number, number], role: string, k: number): JsonObject =>
  ({ id, kind: 'rect@1', name: id, order: `a${String(k).padStart(3, '0')}`, params: { box, paint: { fill: { role } } }, at: { pos: [0, 0, 0] } });

const apart = (part: string, by: number): JsonObject => ({
  target: `items/${part}/at/pos/1`, type: 'f32', follow: { source: { control: 'explode', values: { false: 0, true: by } }, model: { transition: { span: '0s' } } },
});

export function walkthrough(): JsonObject {
  const stages: JsonObject = {};
  STAGE_IDS.forEach((s, k) => { stages[s] = { label: STAGES[s], set: { 'data/focus': k } }; });
  const items = [
    { id: 'cam', kind: 'camera@1', name: 'cam', order: 'a000', params: { projection: 'orthographic', target: [SIZE[0] / 2, SIZE[1] / 2, 0], view_width: SIZE[0] } },
    rect('back', [0, 0, SIZE[0], SIZE[1]], 'ground', 1),
    rect('band', [0, 210, SIZE[0], 60], 'muted', 2),
    rect('lid', [180, 60, 120, 30], 'raised', 3),
    rect('body', [180, 95, 120, 70], COLORS.sand.role, 4),
    rect('base', [180, 170, 120, 20], 'raised', 5),
    rect('pointer', [320, -6, 30, 12], 'ink', 6),
    ...STAGE_IDS.map((s, k) => rect(`tab_${s}`, [20, 30 + 45 * k, 90, 32], 'raised', 10 + k)),
    ...COLOR_IDS.map((c, k) => rect(`swatch_${c}`, [400, 40 + 55 * k, 50, 40], COLORS[c].role, 20 + k)),
  ];
  return {
    format: 1, id: DOC, profile: 'figure', title: 'A product walkthrough', description: 'Four stages, an explode toggle and three colors.',
    size: SIZE, camera: 'cam',
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    requires: { modules: { motion: '^1', input: '^1' } },
    transport: { span: '4s', frame_rate: RATE },
    data: { focus: 0 },
    variants: { color: { default: 'sand', options: COLOR_IDS.map((c) => ({ name: c, label: COLORS[c].label, patch: [{ op: 'set', id: 'body', path: 'items/body/params/paint/fill', value: { role: COLORS[c].role } }] })) } },
    controls: {
      stage: { kind: 'stages', class: 'document', label: 'Walkthrough', role: 'tablist', default: 'intro', stages, keys: { ArrowDown: 1, ArrowUp: -1 }, targets: Object.fromEntries(STAGE_IDS.map((s) => [s, `tab_${s}`])) },
      explode: { kind: 'toggle', class: 'document', label: 'Explode', role: 'switch', default: false, keys: { e: 'toggle' } },
      color: { kind: 'choice', class: 'document', label: 'Color', role: 'radiogroup', variant: 'color', options: [...COLOR_IDS], default: 'sand', keys: { 1: 'sand', 2: 'sea', 3: 'plum' }, targets: Object.fromEntries(COLOR_IDS.map((c) => [c, `swatch_${c}`])) },
    },
    drivers: { pointer: { target: 'items/pointer/at/pos/1', expr: '75 + 45 * f', vars: { f: 'data/focus' } } },
    channels: { lid_y: apart('lid', -30), base_y: apart('base', 20) },
  };
}

export const pageExport = (out: string): JsonObject =>
  ({ call: 'export', doc: DOC, out, video: { codec: 'page' }, size: SIZE, frame_rate: RATE });

export interface Combo { stage: Stage; explode: boolean; color: Color }
export const comboName = (c: Combo): string => `${c.stage}/${c.explode ? 'exploded' : 'closed'}/${c.color}`;
export const ALL_COMBOS: Combo[] = STAGE_IDS.flatMap((stage) => EXPLODE.flatMap((explode) => COLOR_IDS.map((color) => ({ stage, explode, color }))));

const entry = (seconds: number, seq: number, control: string, value: JsonValue): JsonObject =>
  ({ t: fl(seconds), seq, control, value, writer: 'you', player: 1 });
export const stillExport = (out: string, c: Combo): JsonObject => ({
  call: 'export', doc: DOC, out, video: { codec: 'png_seq' }, size: SIZE, frame_rate: RATE, range: { still: { t: fl(2) } },
  track: [entry(1, 0, 'stage', c.stage), entry(1, 1, 'explode', c.explode), entry(1, 2, 'color', c.color)],
});

export function exportedHashes(reply: JsonObject, what: string): string[] {
  expect(reply['outcome'], `${what} is exported: ${show(reply, 2000)}`).toBe('exported');
  return arr(obj(reply['receipt'], `${what}: receipt`)['frame_hashes'], `${what}: receipt.frame_hashes`).map((h, i) => str(h, `${what}: frame_hashes[${i}]`));
}

export const rawFrameHashOf = (png: string): string => blake3(bgra(decodePng(readFileSync(png))));

export interface PageState { id: string; controls: JsonObject; still: string }
export interface Manifest { start: string; states: PageState[]; edges: JsonObject[] }
export function manifestOf(folder: string, what: string): Manifest {
  const file = join(folder, 'manifest.json');
  expect(existsSync(file), `${what}: the page folder holds manifest.json`).toBe(true);
  const m = obj(JSON.parse(readFileSync(file, 'utf8')) as JsonValue, `${what}: manifest.json`);
  const states = arr(m['states'], `${what}: manifest.states`).map((v, i) => {
    const s = obj(v, `${what}: manifest.states[${i}]`);
    return { id: str(s['id'], `${what}: states[${i}].id`), controls: obj(s['controls'], `${what}: states[${i}].controls`), still: str(s['still'], `${what}: states[${i}].still`) };
  });
  return { start: str(m['start'], `${what}: manifest.start`), states, edges: arr(m['edges'], `${what}: manifest.edges`).map((e, i) => obj(e, `${what}: edges[${i}]`)) };
}
export function comboOf(s: PageState): Combo | null {
  const { stage, explode, color } = s.controls;
  if (typeof stage !== 'string' || !(stage in STAGES) || typeof explode !== 'boolean' || typeof color !== 'string' || !(color in COLORS)) return null;
  return { stage: stage as Stage, explode, color: color as Color };
}

type Listener = (params: JsonObject, sessionId?: string) => void;
class Cdp {
  private next = 1;
  private readonly waiting = new Map<number, { ok: (v: JsonObject) => void; fail: (e: Error) => void }>();
  private readonly listeners = new Map<string, Listener[]>();
  private readonly ws: WebSocket;
  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener('message', (m: MessageEvent) => {
      const msg = JSON.parse(String(m.data)) as { id?: number; result?: JsonObject; error?: { message: string }; method?: string; params?: JsonObject; sessionId?: string };
      if (msg.id !== undefined) {
        const w = this.waiting.get(msg.id);
        this.waiting.delete(msg.id);
        if (msg.error) w?.fail(Error(msg.error.message)); else w?.ok(msg.result ?? {});
      } else if (msg.method) for (const l of this.listeners.get(msg.method) ?? []) l(msg.params ?? {}, msg.sessionId);
    });
  }
  static async connect(url: string): Promise<Cdp> {
    const ws = new WebSocket(url);
    await new Promise<void>((ok, fail) => { ws.addEventListener('open', () => ok()); ws.addEventListener('error', () => fail(Error(`no DevTools connection at ${url}`))); });
    return new Cdp(ws);
  }
  send(method: string, params: JsonObject = {}, sessionId?: string): Promise<JsonObject> {
    const id = this.next++;
    this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise((ok, fail) => this.waiting.set(id, { ok, fail }));
  }
  on(method: string, l: Listener): void { this.listeners.set(method, [...(this.listeners.get(method) ?? []), l]); }
  close(): void { this.ws.close(); }
}

const pause = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));

export interface Target { id: string; name: string }
export type Action = { click: string; name: string } | { key: string };
export const actionName = (a: Action): string => ('click' in a ? `a click on ${a.name}` : `the key ${JSON.stringify(a.key)}`);

const NAMED_KEYS: Record<string, [string, number]> = {
  ArrowLeft: ['ArrowLeft', 37], ArrowUp: ['ArrowUp', 38], ArrowRight: ['ArrowRight', 39], ArrowDown: ['ArrowDown', 40],
  PageUp: ['PageUp', 33], PageDown: ['PageDown', 34], Home: ['Home', 36], End: ['End', 35], Enter: ['Enter', 13], ' ': ['Space', 32],
};
function keyOf(key: string): { key: string; code: string; windowsVirtualKeyCode: number; text?: string } {
  const named = NAMED_KEYS[key];
  if (named) return { key, code: named[0], windowsVirtualKeyCode: named[1], ...(key === ' ' ? { text: ' ' } : key === 'Enter' ? { text: '\r' } : {}) };
  if (/^[a-z]$/i.test(key)) return { key, code: `Key${key.toUpperCase()}`, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0), text: key };
  if (/^[0-9]$/.test(key)) return { key, code: `Digit${key}`, windowsVirtualKeyCode: key.charCodeAt(0), text: key };
  return expect.fail(`the page binds the key ${JSON.stringify(key)}, which this test has no key code for`);
}

export class Browser {
  readonly requests: string[] = [];
  private readonly proc: ChildProcess;
  private readonly profile: string;
  private readonly cdp: Cdp;
  private readonly session: string;
  private constructor(proc: ChildProcess, profile: string, cdp: Cdp, session: string) {
    this.proc = proc;
    this.profile = profile;
    this.cdp = cdp;
    this.session = session;
  }

  static async offline(): Promise<Browser> {
    if (!existsSync(CHROME)) blocked(`Google Chrome is not at ${CHROME}`);
    const profile = mkdtempSync(join(tmpdir(), 'deep-169-ac1a-chrome-'));
    const proc = spawn(CHROME, [
      '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
      '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions', 'about:blank',
    ], { stdio: 'ignore' });
    const portFile = join(profile, 'DevToolsActivePort');
    for (let k = 0; k < 300 && !existsSync(portFile); k++) await pause(100);
    if (!existsSync(portFile)) { proc.kill('SIGKILL'); rmSync(profile, { recursive: true, force: true }); return blocked('Google Chrome wrote no DevToolsActivePort within 30 s'); }
    await pause(100);
    const [port, path] = readFileSync(portFile, 'utf8').split('\n');
    const cdp = await Cdp.connect(`ws://127.0.0.1:${port}${path}`);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: String(targetId), flatten: true });
    const browser = new Browser(proc, profile, cdp, String(sessionId));
    cdp.on('Network.requestWillBeSent', (p, s) => { if (s === browser.session) browser.requests.push(String(obj(p['request'], 'request')['url'])); });
    await browser.tab('Page.enable');
    await browser.tab('Network.enable');
    await browser.tab('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await browser.tab('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    return browser;
  }

  private tab(method: string, params: JsonObject = {}): Promise<JsonObject> { return this.cdp.send(method, params, this.session); }

  async evaluate<T>(expression: string): Promise<T> {
    const r = await this.tab('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r['exceptionDetails']) throw Error(`${expression.slice(0, 120)} threw: ${show(r['exceptionDetails'], 600)}`);
    return obj(r['result'], 'Runtime.evaluate result')['value'] as T;
  }

  async load(url: string): Promise<string> {
    await this.tab('Page.navigate', { url });
    for (let k = 0; k < 600; k++) {
      const ready = await this.evaluate<boolean>(`document.readyState === 'complete' && location.href === ${JSON.stringify(url)} && document.documentElement.hasAttribute('data-deep-state')`).catch(() => false);
      if (ready) return this.settled();
      await pause(50);
    }
    return expect.fail(`the page at ${url} names no state (<html data-deep-state>) within 30 s of loading`);
  }

  async settled(): Promise<string> {
    let calm = 0;
    let state = '';
    for (let k = 0; k < 1500 && calm < 3; k++) {
      const [edge, now] = await this.evaluate<[string | null, string | null]>(`[document.documentElement.getAttribute('data-deep-edge'), document.documentElement.getAttribute('data-deep-state')]`);
      calm = edge === null && now !== null && now === state ? calm + 1 : 0;
      state = now ?? '';
      if (calm < 3) await pause(20);
    }
    expect(calm, `the page settles on a state, with no edge playing, within 30 s (last state ${state})`).toBe(3);
    return state;
  }

  targets(): Promise<Target[]> {
    return this.evaluate<Target[]>(`[...document.querySelectorAll('[data-deep-target]')].map((b) => ({ id: b.getAttribute('data-deep-target'), name: b.getAttribute('aria-label') ?? b.textContent.trim() }))`);
  }

  async act(a: Action): Promise<string> {
    if ('click' in a) {
      const at = await this.evaluate<[number, number] | null>(`(() => { const b = [...document.querySelectorAll('[data-deep-target]')].find((e) => e.getAttribute('data-deep-target') === ${JSON.stringify(a.click)}); if (!b) return null; b.scrollIntoView({ block: 'center', inline: 'center' }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
      expect(at, `the target ${a.name} (${a.click}) is on the page to click`).not.toBeNull();
      const [x, y] = at!;
      await this.tab('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await this.tab('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await this.tab('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    } else {
      await this.evaluate(`document.activeElement && document.activeElement !== document.body && document.activeElement.blur()`);
      const k = keyOf(a.key);
      await this.tab('Input.dispatchKeyEvent', { type: 'keyDown', ...k });
      await this.tab('Input.dispatchKeyEvent', { type: 'keyUp', key: k.key, code: k.code, windowsVirtualKeyCode: k.windowsVirtualKeyCode });
    }
    return this.settled();
  }

  async close(): Promise<void> {
    await this.cdp.send('Browser.close').catch(() => undefined);
    this.cdp.close();
    const exited = new Promise<void>((ok) => { if (this.proc.exitCode !== null || this.proc.signalCode !== null) ok(); else this.proc.once('exit', () => ok()); });
    await Promise.race([exited, pause(10_000)]);
    if (this.proc.exitCode === null && this.proc.signalCode === null) this.proc.kill('SIGKILL');
    rmSync(this.profile, { recursive: true, force: true });
  }
}
