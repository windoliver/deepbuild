import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { accessSync, constants, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, homedir, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, expect } from 'vitest';
import {
  FULL, REPO, blocked, bundleFailures, failsNaming, filesUnder, inconclusive, none, present, putEvidence, referenceMacProblem, scenarioOf,
  useFileTemp, useShow as useBuiltShow, useTemp, webReceiptOf, type JsonObject, type JsonValue, type WebReceipt,
} from '../172/helpers.ts';
import {
  MIX_CHANNELS, RATE, brief, carrierOf, isMap, sha256, storedFiles, type Clock, type Frame, type Json, type Named, type Settled,
} from './judges.ts';

export { REPO, blocked, bundleFailures, failsNaming, filesUnder, inconclusive, none, putEvidence, useFileTemp, useTemp };
export type { JsonObject, JsonValue, WebReceipt };

export const AC = {
  1: 'AC1 #294.9a61bd29',
  2: 'AC2 #294.ad473bb4',
  3: 'AC3 #294.1a029479',
  4: 'AC4 #294.982a1a26',
  5: 'AC5 #294.b679d4dc',
  6: 'AC6 #294.f2675e3f',
  7: 'AC7 #294.c08e4074',
  8: 'AC8 #294.d3745add',
} as const;

export const PLANTED = {
  decodesWithBrowser: 'web_decodes_with_browser',
  workerOpusArithmetic: 'opus_other_arithmetic',
  playerOpusArithmetic: 'web_opus_other_arithmetic',
  countsCompressedBytes: 'web_counts_compressed_bytes',
  passesMp3: 'web_passes_mp3',
  decodesOnFirstPlay: 'web_decodes_on_first_play',
  skipsWorkerDecode: 'web_skips_worker_decode',
  shipsOpusDecoded: 'web_ships_opus_decoded',
  mixesInFrameLoop: 'web_mixes_in_frame_loop',
} as const;

export const EXPORT_MS = 900_000;
export const PLAY_MS = 900_000;
const RUN_MS = 840_000;
const READY_MS = 240_000;
const CALL_MS = 60_000;

const places: [string, string][] = [];
for (const [path, word] of [[tmpdir(), '<tmp>'], [REPO, '<checkout>'], [homedir(), '~']] as const) {
  for (const form of new Set([path, existsSync(path) ? realpathSync(path) : path])) places.push([form.replace(/\/+$/, ''), word]);
}
export const tidy = (text: string): string => places.reduce((said, [path, word]) => said.split(path).join(word), text);
const shown = (value: Json | undefined, most = 800): string => tidy(brief(value, most));

export function shared<T>(make: () => Promise<T> | T): () => Promise<T> {
  let made: Promise<T> | undefined;
  return () => (made ??= Promise.resolve().then(make));
}

const SUPPLIED_BIN_DIR = process.env['DEEP_BIN_DIR'];

export function useShow(): () => string {
  if (SUPPLIED_BIN_DIR === undefined) {
    const built = useBuiltShow([FULL]);
    return () => built(FULL);
  }
  const path = join(resolve(SUPPLIED_BIN_DIR), 'deep-show');
  return () => {
    try {
      accessSync(path, constants.X_OK);
    } catch {
      blocked(`DEEP_BIN_DIR holds no deep-show to run (${tidy(path)}). Unblock: build deep-show there, or unset DEEP_BIN_DIR so the file builds it`);
    }
    return path;
  };
}

export interface Ran { replies: JsonObject[]; show: number }

export function run(bin: string, calls: JsonObject[], evidence: string, docs: string[], what: string, planted?: string): Ran {
  const scenario = scenarioOf({ evidence, docs, calls, ...(planted === undefined ? {} : { planted }) });
  const ran = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: RUN_MS, killSignal: 'SIGKILL' });
  expect(ran.error?.message ?? '', `${what}: deep-show run started and ended within ${RUN_MS / 60_000} minutes`).toBe('');
  const stdout = ran.stdout ?? '';
  expect(ran.status, `${what}: deep-show run exits 0; stdout: ${tidy(stdout.slice(0, 1200))}; stderr: ${tidy((ran.stderr ?? '').slice(-1200))}`).toBe(0);
  const lines = stdout.split('\n').filter((line) => line !== '');
  expect(lines.length, `${what}: deep-show run writes one answer line`).toBe(1);
  let answer: Json = null;
  try {
    answer = JSON.parse(lines[0]!) as Json;
  } catch {
    expect.fail(`${what}: deep-show run's answer line is not JSON: ${tidy(lines[0]!.slice(0, 400))}`);
  }
  if (!isMap(answer)) return expect.fail(`${what}: deep-show run's answer is not an object: ${shown(answer)}`);
  if (planted !== undefined) expect(answer['ok'], `${what}: deep-show knows the planted program ${planted} (README: Planted programs); it answers ${shown(answer, 400)}`).toBe(true);
  expect(answer['ok'], `${what}: deep-show run takes the scenario; it answers ${shown(answer, 1200)}`).toBe(true);
  const replies = Array.isArray(answer['replies']) ? answer['replies'].filter(isMap) : [];
  expect(replies.length, `${what}: deep-show run answers one reply a call`).toBe(calls.length);
  return { replies: replies as JsonObject[], show: ran.pid };
}

export const stored = (evidence: string, file: string): string => join(evidence, file.slice(0, 2), file.slice(2));

export interface Decoded { pcm: Buffer; frames: number; channels: number; sample_rate: number }

export function decodedOf(reply: JsonObject, out: string, show: number, what: string): Decoded {
  const decoded = reply['decoded'];
  const streams = isMap(decoded) && Array.isArray(decoded['streams']) ? decoded['streams'].filter(isMap).filter((stream) => stream['type'] === 'audio') : [];
  expect(streams.length, `${what}: the decode worker decodes its one audio stream; media_decode answers ${shown(reply, 500)}`).toBe(1);
  const stream = streams[0]!;
  const worker = isMap(decoded) && isMap(decoded['worker']) ? decoded['worker']['pid'] : undefined;
  expect(typeof worker === 'number' && worker > 0 && worker !== show, `${what}: a decode worker apart from deep-show (pid ${show}) decoded it; the reply names pid ${shown(worker)}`).toBe(true);
  const [frames, channels, rate, file] = [stream['samples'], stream['channels'], stream['sample_rate'], stream['file']];
  expect([typeof frames, typeof channels, typeof rate, typeof file], `${what}: the decoded stream gives samples, channels, sample_rate and file: ${shown(stream, 400)}`).toEqual(['number', 'number', 'number', 'string']);
  const pcm = readFileSync(join(out, file as string));
  expect(pcm.length, `${what}: the worker wrote ${String(frames)} frames of ${String(channels)} channels as f32 little-endian`).toBe((frames as number) * (channels as number) * 4);
  return { pcm, frames: frames as number, channels: channels as number, sample_rate: rate as number };
}

export function decodeAll(bin: string, evidence: string, sounds: readonly Named[], outs: readonly string[], what: string, planted?: string): Decoded[] {
  const calls = sounds.map((sound, at) => ({ call: 'media_decode', path: stored(evidence, sound.file), out: outs[at]!, video_frames: 0 }));
  const { replies, show } = run(bin, calls, evidence, [], what, planted);
  return sounds.map((sound, at) => decodedOf(replies[at]!, outs[at]!, show, `${what}: ${sound.name} (${sound.file})`));
}

export interface Span { from: number; frames: number }

export function appMix(bin: string, evidence: string, document: JsonObject, spans: readonly Span[], what: string): Buffer[] {
  const flicks = (frame: number): number => frame * (705_600_000 / RATE);
  const segments = spans.map((span) => ({ from: flicks(span.from), to: flicks(span.from + span.frames), write: true }));
  const { replies } = run(bin, [{ call: 'media_mix', doc: document, segments }], evidence, [], what);
  const mix = replies[0]!['mix'];
  const answered = isMap(mix) && Array.isArray(mix['segments']) ? mix['segments'].filter(isMap) : [];
  expect(isMap(mix) && mix['sample_rate'] === RATE && mix['channels'] === MIX_CHANNELS && answered.length === spans.length, `${what}: media_mix answers the app's mix of each span at ${RATE} Hz in ${MIX_CHANNELS} channels: ${shown(replies[0], 600)}`).toBe(true);
  return spans.map((span, at) => {
    const segment = answered[at]!;
    expect([segment['first'], segment['frames']], `${what}: the app's segment ${at} is frames ${span.from} to ${span.from + span.frames}`).toEqual([span.from, span.frames]);
    const wav = readFileSync(stored(evidence, String(segment['wav'])));
    const pcm = wav.subarray(wav.length - span.frames * MIX_CHANNELS * 4);
    expect(sha256(pcm), `${what}: the app's segment ${at}, read from its WAV, hashes to the SHA-256 media_mix answers`).toBe(segment['sha256']);
    return Buffer.from(pcm);
  });
}

export interface Exported { reply: JsonObject; workers: Json; show: number; out: string }

export function exportPiece(bin: string, evidence: string, document: JsonObject, out: string, what: string, o: { planted?: string; audioMax?: number } = {}): Exported {
  const doc = String(document['id']);
  const video = { codec: 'web', ...(o.audioMax === undefined ? {} : { web: { audio_max: o.audioMax } }) };
  const { replies, show } = run(bin, [present(doc, document), { call: 'export', doc, out, video }, { call: 'workers' }], evidence, [doc], what, o.planted);
  expect(replies[0]!['outcome'], `${what}: the piece is presented: ${shown(replies[0], 1500)}`).toBe('presented');
  return { reply: replies[1]!, workers: replies[2]!['workers'] ?? null, show, out };
}

export function receiptOf(exported: Exported, what: string): WebReceipt {
  expect(exported.reply['outcome'], `${what} is exported to the web; the export answers ${shown(exported.reply, 1500)}`).toBe('exported');
  return webReceiptOf(exported.reply, what);
}

export function unwrittenFailures(exported: Exported, what: string): string[] {
  const written = [...filesUnder(dirname(exported.out)).keys()];
  return written.length ? [`${what}: the refused export wrote ${written.slice(0, 5).join(', ')}`] : [];
}

const GZIP = Buffer.from([0x1f, 0x8b, 0x08]);
const inflatedIfStored = (bytes: Buffer): Buffer => {
  if (!bytes.subarray(0, 3).equals(GZIP)) return bytes;
  try {
    return gunzipSync(bytes);
  } catch {
    return bytes;
  }
};

export function carried(out: string, receipt: JsonObject, sound: Named, what: string): { failures: string[]; path: string | null; bytes: number } {
  const carrier = carrierOf(storedFiles(receipt), sound.file);
  if (!carrier) return { failures: [`${what}: no file of the bundle carries ${sound.name} (${sound.file}) by hash`], path: null, bytes: 0 };
  const at = join(out, carrier.path);
  if (!existsSync(at)) return { failures: [`${what}: the bundle lacks ${carrier.path}, which its receipt names as ${sound.name} (${sound.file})`], path: carrier.path, bytes: 0 };
  const disk = readFileSync(at);
  const failures: string[] = [];
  if (sha256(disk) !== carrier.sha256) failures.push(`${what}: ${carrier.path} hashes to ${sha256(disk)}, the receipt names ${carrier.sha256}`);
  const content = carrier.inflated === null ? disk : inflatedIfStored(disk);
  if (sha256(content) !== sound.file) failures.push(`${what}: ${carrier.path} holds ${content.length} bytes that hash to ${sha256(content)}, not the file ${sound.name} (${sound.file}) as the strip names it`);
  return { failures, path: carrier.path, bytes: disk.length };
}

export interface Needle { sound: Named; form: string; bytes: Buffer }

const CONTAINERS: [string, (bytes: Buffer) => boolean][] = [
  ['a WAVE file', (bytes) => bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WAVE'],
  ['an AIFF file', (bytes) => bytes.subarray(0, 4).toString('latin1') === 'FORM' && /^AIF[FC]$/.test(bytes.subarray(8, 12).toString('latin1'))],
  ['a CAF file', (bytes) => bytes.subarray(0, 4).toString('latin1') === 'caff'],
];

export function pcmInBundleFailures(out: string, needles: readonly Needle[], what: string): string[] {
  const failures: string[] = [];
  for (const [path, disk] of filesUnder(out)) {
    const content = inflatedIfStored(disk);
    for (const [kind, is] of CONTAINERS) if (is(content)) failures.push(`${what}: the bundle's ${path} is ${kind}: decoded PCM in the bundle`);
    for (const needle of needles) {
      const at = content.indexOf(needle.bytes);
      if (at >= 0) failures.push(`${what}: the bundle's ${path} holds the decoded samples of the file ${needle.sound.name} (${needle.sound.file}) as ${needle.form}, at byte ${at}`);
    }
  }
  return failures;
}

export function needlesOf(sound: Named, pcm: Buffer, channels: number): Needle[] {
  const from = Math.min(RATE, Math.floor(pcm.length / (8 * channels))) * channels * 4;
  const count = Math.min(128, (pcm.length - from) >> 2);
  const [le, be] = [Buffer.alloc(count * 2), Buffer.alloc(count * 2)];
  for (let i = 0; i < count; i++) {
    const code = Math.max(-32768, Math.min(32767, Math.round(pcm.readFloatLE(from + 4 * i) * 32768)));
    le.writeInt16LE(code, 2 * i);
    be.writeInt16BE(code, 2 * i);
  }
  return [
    { sound, form: '32-bit float', bytes: Buffer.from(pcm.subarray(from, from + 4 * count)) },
    { sound, form: '16-bit little-endian PCM', bytes: le },
    { sound, form: '16-bit big-endian PCM', bytes: be },
  ];
}

const SERVER = `
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const [root, log, heldPaths] = process.argv.slice(1);
const held = new Set(JSON.parse(heldPaths));
const waiting = [];
let released = false;
process.stdin.on('data', () => { released = true; for (const go of waiting.splice(0)) go(); });
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer((asked, answer) => {
  const url = decodeURIComponent((asked.url || '/').split('?')[0].split('#')[0]);
  const rel = url === '/' ? 'index.html' : url.replace(/^\\/+/, '');
  const file = path.resolve(root, rel);
  let body = null;
  if (file.startsWith(path.resolve(root) + path.sep)) { try { body = fs.readFileSync(file); } catch {} }
  if (!body) { fs.appendFileSync(log, JSON.stringify({ status: 404, path: rel, sha: '' }) + '\\n'); answer.statusCode = 404; answer.end(); return; }
  let type = types[path.extname(file)] || 'application/octet-stream';
  if (body.length >= 4 && body[0] === 0 && body[1] === 0x61 && body[2] === 0x73 && body[3] === 0x6d) type = 'application/wasm';
  const go = () => {
    answer.setHeader('content-type', type);
    answer.setHeader('cache-control', rel === 'index.html' ? 'no-cache' : 'max-age=31536000');
    fs.appendFileSync(log, JSON.stringify({ status: 200, path: rel, sha: crypto.createHash('sha256').update(body).digest('hex') }) + '\\n');
    answer.end(body);
  };
  if (held.has(rel) && !released) { waiting.push(go); console.log('held ' + rel); } else go();
});
server.listen(0, '127.0.0.1', () => console.log('port ' + server.address().port));`;

export interface Served { status: number; path: string; sha: string }

export class Server {
  private child: ChildProcess | null = null;
  private dir = '';
  private log = '';
  private said = '';
  private waiters: (() => void)[] = [];
  origin = '';

  async start(root: string, held: readonly string[] = []): Promise<string> {
    this.dir = mkdtempSync(join(tmpdir(), 'deep-294-server-'));
    this.log = join(this.dir, 'served.log');
    const child = spawn(process.execPath, ['-e', SERVER, root, this.log, JSON.stringify(held)], { stdio: ['pipe', 'pipe', 'inherit'] });
    this.child = child;
    child.stdout!.on('data', (chunk: Buffer) => {
      this.said += String(chunk);
      for (const wake of this.waiters.splice(0)) wake();
    });
    child.once('exit', () => { for (const wake of this.waiters.splice(0)) wake(); });
    const port = await this.line(/^port (\d+)$/m, 30_000);
    if (port === null) blocked('the test server, a node:http listener on 127.0.0.1, did not start within 30 s. Unblock: run where a process may listen on the loopback interface');
    this.origin = `http://127.0.0.1:${port}`;
    return this.origin;
  }

  private line(pattern: RegExp, ms: number): Promise<string | null> {
    return new Promise((done) => {
      // deadline: a server that never prints the line is reported, not waited on
      const timer = setTimeout(() => done(null), ms);
      const look = (): void => {
        const found = pattern.exec(this.said);
        if (found) {
          clearTimeout(timer);
          done(found[1] ?? found[0]);
        } else if (this.child?.exitCode === null) this.waiters.push(look);
        else {
          clearTimeout(timer);
          done(null);
        }
      };
      look();
    });
  }

  async asked(path: string, ms = READY_MS): Promise<boolean> {
    return (await this.line(new RegExp(`^held ${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'), ms)) !== null;
  }

  release(): void {
    this.child?.stdin?.write('release\n');
  }

  served(): Served[] {
    if (!this.log || !existsSync(this.log)) return [];
    return readFileSync(this.log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as Served);
  }

  async stop(): Promise<void> {
    const child = this.child;
    this.child = null;
    if (child?.pid && child.exitCode === null) await new Promise<void>((done) => { child.once('exit', () => done()); child.kill(); });
    if (this.dir) rmSync(this.dir, { recursive: true, force: true });
    this.dir = '';
    this.log = '';
  }
}

export const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHROME_ARGS = [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain',
  '--password-store=basic', '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required', '--mute-audio',
];

type Params = Record<string, unknown>;
interface Message { id?: number; method?: string; params?: Params; result?: Params; error?: { message: string }; sessionId?: string }

class Wire {
  private count = 0;
  private readonly pending = new Map<number, { done: (result: Params) => void; fail: (error: Error) => void }>();
  private readonly listeners: { session: string; method: string; on: (params: Params) => void }[] = [];

  private constructor(private readonly socket: WebSocket) {
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data)) as Message;
      if (message.id !== undefined) {
        const waiting = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) waiting?.fail(Error(message.error.message));
        else waiting?.done(message.result ?? {});
      } else if (message.method) {
        for (const listener of [...this.listeners]) if (listener.session === (message.sessionId ?? '') && listener.method === message.method) listener.on(message.params ?? {});
      }
    });
  }

  static async connect(url: string): Promise<Wire> {
    const socket = new WebSocket(url);
    await new Promise<void>((done, fail) => {
      socket.addEventListener('open', () => done());
      socket.addEventListener('error', () => fail(Error(`no DevTools connection at ${url}`)));
    });
    return new Wire(socket);
  }

  send(method: string, params: Params = {}, session = '', ms = CALL_MS): Promise<Params> {
    const id = ++this.count;
    return new Promise((done, fail) => {
      // deadline: a DevTools call that gets no answer fails its test, naming the call
      const timer = setTimeout(() => { this.pending.delete(id); fail(Error(`${method}: no answer within ${ms} ms`)); }, ms);
      this.pending.set(id, { done: (result) => { clearTimeout(timer); done(result); }, fail: (error) => { clearTimeout(timer); fail(error); } });
      this.socket.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
  }

  on(session: string, method: string, on: (params: Params) => void): void {
    this.listeners.push({ session, method, on });
  }

  once(session: string, method: string, ms: number): Promise<boolean> {
    return new Promise((done) => {
      const listener = { session, method, on: (): void => { clearTimeout(timer); this.listeners.splice(this.listeners.indexOf(listener), 1); done(true); } };
      // deadline: a page that never fires the event is reported by the test that waits on it
      const timer = setTimeout(() => { this.listeners.splice(this.listeners.indexOf(listener), 1); done(false); }, ms);
      this.listeners.push(listener);
    });
  }

  close(): void {
    this.socket.close();
  }
}

const SHIM = `(() => {
  const state = { hold: 0, recording: false, frames: [], made: {}, atReady: null };
  Object.defineProperty(window, '__deep294', { value: state });
  const raf = window.requestAnimationFrame.bind(window);
  let stamp = -1;
  let began = 0;
  window.requestAnimationFrame = function requestAnimationFrame(callback) {
    return raf((now) => {
      if (now !== stamp) {
        stamp = now;
        began = performance.now();
        if (state.hold > 0) while (performance.now() - began < state.hold) { }
        if (state.recording) state.frames.push([began, performance.now()]);
      }
      try {
        return callback(now);
      } finally {
        if (state.recording && state.frames.length) state.frames[state.frames.length - 1][1] = performance.now();
      }
    });
  };
  for (const name of ['Worker', 'SharedWorker', 'AudioWorkletNode', 'AudioContext']) {
    const Real = window[name];
    if (typeof Real !== 'function') continue;
    state.made[name] = 0;
    window[name] = new Proxy(Real, { construct(target, args, self) { state.made[name] += 1; return Reflect.construct(target, args, self); } });
  }
  const player = () => document.querySelector('deep-player');
  const clock = () => { const p = player(); return { ready: !!(p && p.ready === true), paused: !p || p.paused !== false, currentTime: p ? Number(p.currentTime) : 0 }; };
  const settled = () => ({ player: !!player(), ready: clock().ready, notices: [...document.querySelectorAll('[data-deep-notice]')].map((e) => (e.textContent || '').trim()) });
  window.addEventListener('ready', (event) => { if (!state.atReady && event.target === player()) state.atReady = clock(); }, true);
  state.clock = clock;
  state.settle = (naming, ms) => new Promise((done) => {
    const over = (s) => s.ready || s.notices.some((notice) => naming.some((name) => notice.includes(name)));
    let timer = 0;
    let watch = null;
    const end = (s) => { clearTimeout(timer); if (watch) watch.disconnect(); window.removeEventListener('ready', look, true); done(s); };
    const look = () => { const s = settled(); if (over(s)) end(s); };
    if (over(settled())) return done(settled());
    window.addEventListener('ready', look, true);
    watch = new MutationObserver(look);
    watch.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    timer = setTimeout(() => end(settled()), ms);
  });
  state.seek = (seconds) => { const p = player(); p.pause(); p.currentTime = seconds; return clock(); };
  state.playUntil = (seconds, ms) => new Promise((done) => {
    const p = player();
    let timer = 0;
    const end = (reached) => { clearTimeout(timer); p.removeEventListener('timeupdate', look); p.pause(); done({ reached, ...clock() }); };
    const look = () => { if (p.currentTime >= seconds) end(true); };
    p.addEventListener('timeupdate', look);
    timer = setTimeout(() => end(false), ms);
    p.play();
  });
  state.attempt = (seconds) => { const p = player(); if (!p) return false; p.play(); p.currentTime = seconds; return true; };
  state.afterFrames = (count) => new Promise((done) => { const step = () => (count-- > 0 ? raf(step) : done(clock())); step(); });
  state.record = (on) => { state.frames = []; state.recording = on; return true; };
  state.probe = async (ask) => { const p = player(); const answer = await (ask === null ? p.probe() : p.probe(ask)); return answer === undefined ? null : JSON.parse(JSON.stringify(answer)); };
})();`;

export interface Made { Worker?: number; SharedWorker?: number; AudioWorkletNode?: number; AudioContext?: number }

export class Tab {
  readonly errors: string[] = [];

  constructor(private readonly wire: Wire, readonly session: string, readonly target: string) {}

  async evaluate<T>(expression: string, ms = CALL_MS, gesture = false): Promise<T> {
    const answer = await this.wire.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: gesture }, this.session, ms);
    const thrown = answer['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (thrown) throw Error(`a script in the page threw: ${thrown.text ?? ''} ${thrown.exception?.description ?? ''}`);
    return (answer['result'] as { value?: T } | undefined)?.value as T;
  }

  private async ask<T>(what: string, call: string, ms = CALL_MS, gesture = false): Promise<T> {
    try {
      return await this.evaluate<T>(`window.__deep294.${call}`, ms, gesture);
    } catch (error) {
      return expect.fail(`${what}: ${call.slice(0, 80)} failed in the page: ${tidy((error as Error).message).slice(0, 600)}; page errors ${JSON.stringify(this.errors.slice(0, 3))}`);
    }
  }

  settle(what: string, naming: readonly string[], ms = READY_MS): Promise<Settled> {
    return this.ask<Settled>(what, `settle(${JSON.stringify(naming)}, ${ms})`, ms + CALL_MS);
  }

  async mustBeReady(what: string, ms = READY_MS): Promise<void> {
    const state = await this.settle(what, [], ms);
    if (!state.ready) {
      const gpu = await this.evaluate<string>(`(async () => !navigator.gpu ? 'no navigator.gpu' : (await navigator.gpu.requestAdapter()) ? '' : 'no adapter')()`).catch((error: Error) => error.message);
      if (gpu) blocked(`Chrome at ${tidy(CHROME)} offers no WebGPU here (${gpu}); the player needs WebGPU in headless Chrome. Unblock: run on a Mac whose Chrome gives a WebGPU adapter headless`);
    }
    expect(state.ready, `${what}: the player is ready within ${ms / 1000} s; the page shows ${state.player ? 'a player' : 'no <deep-player>'}, notices ${JSON.stringify(state.notices)}, page errors ${JSON.stringify(this.errors.slice(0, 5))}`).toBe(true);
  }

  async probe(what: string, ask: Json = null): Promise<JsonObject> {
    const answer = await this.ask<Json>(what, `probe(${JSON.stringify(ask)})`);
    if (!isMap(answer)) return expect.fail(`${what}: probe(${ask === null ? '' : JSON.stringify(ask)}) answers ${shown(answer, 200)}, not an object`);
    return answer as JsonObject;
  }

  async pcm(sound: Named, held: { frames: number; channels: number }, what: string): Promise<Buffer> {
    const parts: Buffer[] = [];
    for (let from = 0; from < held.frames; from += RATE) {
      const frames = Math.min(RATE, held.frames - from);
      const pcm = (await this.probe(what, { pcm: { file: sound.file, from, frames } }))['pcm'];
      const text = isMap(pcm) && pcm['file'] === sound.file && pcm['from'] === from && pcm['frames'] === frames && pcm['channels'] === held.channels ? pcm['f32le'] : undefined;
      if (typeof text !== 'string') return expect.fail(`${what}: probe({pcm: {file, from: ${from}, frames: ${frames}}}) answers pcm: {file, from, frames, channels, f32le} for ${sound.name} (${sound.file}); its pcm is ${shown(pcm, 300)}`);
      const bytes = Buffer.from(text, 'base64');
      expect(bytes.length, `${what}: the f32le of frames ${from} to ${from + frames} of ${sound.name} (${sound.file}) holds frames × channels × 4 bytes`).toBe(frames * held.channels * 4);
      parts.push(bytes);
    }
    return Buffer.concat(parts);
  }

  async mix(span: Span, what: string): Promise<Buffer | null> {
    const answer = await this.probe(what, { mix: { from: span.from, frames: span.frames } });
    const mix = answer['mix'];
    if (mix === null) return null;
    const text = isMap(mix) && mix['from'] === span.from && mix['frames'] === span.frames ? mix['f32le'] : undefined;
    if (typeof text !== 'string') return expect.fail(`${what}: probe({mix: {from: ${span.from}, frames: ${span.frames}}}) answers mix: null, or {from, frames, f32le}; it holds ${Object.keys(answer).join(', ')} and its mix is ${shown(mix, 300)}`);
    const bytes = Buffer.from(text, 'base64');
    expect(bytes.length, `${what}: the mix's f32le of frames ${span.from} to ${span.from + span.frames} holds frames × ${MIX_CHANNELS} × 4 bytes`).toBe(span.frames * MIX_CHANNELS * 4);
    return bytes;
  }

  async playUntil(seconds: number, what: string): Promise<void> {
    const played = await this.ask<Clock & { reached: boolean }>(what, `playUntil(${seconds}, ${READY_MS})`, READY_MS + CALL_MS, true);
    expect(played.reached, `${what}: played as a person's gesture, the clock reaches ${seconds} s within ${READY_MS / 1000} s; it reads ${played.currentTime} s`).toBe(true);
  }

  async playSpan(span: Span, what: string): Promise<Buffer | null> {
    const [from, to] = [span.from / RATE, (span.from + span.frames) / RATE];
    await this.ask<Clock>(what, `seek(${from})`);
    for (let ahead = 0.25; ahead <= 1; ahead += 0.25) {
      await this.playUntil(to + ahead, what);
      const mix = await this.mix(span, what);
      if (mix) return mix;
    }
    return null;
  }

  clock(what: string): Promise<Clock> {
    return this.ask<Clock>(what, 'clock()');
  }

  atReady(what: string): Promise<Clock | null> {
    return this.ask<Clock | null>(what, 'atReady');
  }

  afterFrames(count: number, what: string): Promise<Clock> {
    return this.ask<Clock>(what, `afterFrames(${count})`);
  }

  attempt(seconds: number, what: string): Promise<boolean> {
    return this.ask<boolean>(what, `attempt(${seconds})`, CALL_MS, true);
  }

  async hold(ms: number, what: string): Promise<void> {
    await this.ask<number>(what, `hold = ${ms}`);
  }

  async record(on: boolean, what: string): Promise<void> {
    await this.ask<boolean>(what, `record(${on})`);
  }

  frames(what: string): Promise<Frame[]> {
    return this.ask<Frame[]>(what, 'frames');
  }

  made(what: string): Promise<Made> {
    return this.ask<Made>(what, 'made');
  }

  async poke(): Promise<void> {
    const mouse = (type: string): Promise<Params> => this.wire.send('Input.dispatchMouseEvent', { type, x: 640, y: 360, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1 }, this.session);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await mouse(type);
    for (const [key, code, virtual, text] of [[' ', 'Space', 32, ' '], ['k', 'KeyK', 75, 'k'], ['Enter', 'Enter', 13, '\r']] as const) {
      const pressed = { key, code, windowsVirtualKeyCode: virtual, nativeVirtualKeyCode: virtual };
      await this.wire.send('Input.dispatchKeyEvent', { type: 'keyDown', text, ...pressed }, this.session);
      await this.wire.send('Input.dispatchKeyEvent', { type: 'keyUp', ...pressed }, this.session);
    }
  }
}

function end(chrome: ChildProcess, profile: string): void {
  if (chrome.pid && chrome.exitCode === null) {
    try {
      process.kill(-chrome.pid, 'SIGKILL');
    } catch {
      chrome.kill('SIGKILL');
    }
  }
  rmSync(profile, { recursive: true, force: true });
}

export class Browser {
  private constructor(private readonly chrome: ChildProcess, private readonly wire: Wire, private readonly profile: string) {}

  get pid(): number {
    return this.chrome.pid ?? 0;
  }

  static async open(): Promise<Browser> {
    if (!existsSync(CHROME)) blocked(`no Google Chrome at ${tidy(CHROME)}; the player is played in headless Chrome with WebGPU. Unblock: install Google Chrome there or set CHROME_BIN`);
    const profile = mkdtempSync(join(tmpdir(), 'deep-294-chrome-'));
    const chrome = spawn(CHROME, [...CHROME_ARGS, `--user-data-dir=${profile}`, 'about:blank'], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
    const address = await new Promise<string | null>((done) => {
      let said = '';
      // deadline: a Chrome that prints no DevTools address within 60 s is BLOCKED, not waited on
      const timer = setTimeout(() => done(null), 60_000);
      chrome.stderr!.on('data', (chunk: Buffer) => {
        if (said.length < 65_536) said += String(chunk);
        const found = /DevTools listening on (ws:\/\/\S+)/.exec(said);
        if (found) {
          clearTimeout(timer);
          done(found[1]!);
        }
      });
      chrome.once('exit', () => { clearTimeout(timer); done(null); });
    });
    if (address === null) {
      end(chrome, profile);
      blocked(`${tidy(CHROME)} opened no DevTools port within 60 s (exit ${String(chrome.exitCode)}). Unblock: run where headless Chrome starts`);
    }
    try {
      return new Browser(chrome, await Wire.connect(address), profile);
    } catch (error) {
      end(chrome, profile);
      return blocked((error as Error).message);
    }
  }

  async open(url: string): Promise<Tab> {
    const { targetId } = await this.wire.send('Target.createTarget', { url: 'about:blank' }) as { targetId: string };
    const { sessionId } = await this.wire.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
    const tab = new Tab(this.wire, sessionId, targetId);
    this.wire.on(sessionId, 'Runtime.exceptionThrown', (params) => { tab.errors.push(tidy(JSON.stringify(params['exceptionDetails'] ?? params)).slice(0, 500)); });
    for (const domain of ['Network', 'Page', 'Runtime']) await this.wire.send(`${domain}.enable`, {}, sessionId);
    await this.wire.send('Network.setCacheDisabled', { cacheDisabled: true }, sessionId);
    await this.wire.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }, sessionId);
    await this.wire.send('Page.addScriptToEvaluateOnNewDocument', { source: SHIM }, sessionId);
    const parsed = this.wire.once(sessionId, 'Page.domContentEventFired', READY_MS);
    await this.wire.send('Page.navigate', { url }, sessionId).catch(() => undefined);
    await parsed;
    return tab;
  }

  async collect(tab: Tab): Promise<void> {
    await this.wire.send('HeapProfiler.collectGarbage', {}, tab.session).catch(() => undefined);
  }

  async close(): Promise<void> {
    await this.wire.send('Browser.close', {}, '', 5_000).catch(() => undefined);
    this.wire.close();
    end(this.chrome, this.profile);
  }
}

export interface Played { server: Server; browser: Browser; tab: Tab }

export async function play(folder: string, held: readonly string[] = []): Promise<Played> {
  const server = new Server();
  const origin = await server.start(folder, held);
  let browser: Browser;
  try {
    browser = await Browser.open();
  } catch (error) {
    await server.stop();
    throw error;
  }
  return { server, browser, tab: await browser.open(`${origin}/index.html`) };
}

const closed = new WeakSet<Played>();
export async function done(played: Played | undefined): Promise<void> {
  if (!played || closed.has(played)) return;
  closed.add(played);
  await played.browser.close();
  await played.server.stop();
}

export function usePages(): (played: Played) => Played {
  const open: Played[] = [];
  afterAll(async () => { for (const played of open.splice(0)) await done(played); });
  return (played) => {
    open.push(played);
    return played;
  };
}

export function heldByPlayer(probe: JsonObject, sound: Named, what: string): { frames: number; channels: number } {
  const audio = probe['audio'];
  const files = isMap(audio) ? audio['files'] : undefined;
  const held = isMap(files) ? files[sound.file] : undefined;
  if (!isMap(held) || typeof held['frames'] !== 'number' || typeof held['channels'] !== 'number') {
    return expect.fail(`${what}: probe().audio.files holds {sample_rate, channels, frames} for ${sound.name} (${sound.file}); probe() holds ${Object.keys(probe).join(', ')} and its audio is ${shown(audio, 400)}`);
  }
  return { frames: held['frames'], channels: held['channels'] };
}

const PROOF = join(tmpdir(), 'deep-294-proof');

export function keep(record: string, key: string, value: Json): void {
  mkdirSync(PROOF, { recursive: true });
  const path = join(PROOF, `${record}.json`);
  const held = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) as { [key: string]: Json } : {};
  held[key] = JSON.parse(tidy(JSON.stringify(value))) as Json;
  writeFileSync(path, `${JSON.stringify(held, null, 2)}\n`);
}

export function keepBundle(name: string, out: string, receipt: JsonObject): void {
  const to = join(PROOF, name);
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  cpSync(out, join(to, 'bundle'), { recursive: true });
  writeFileSync(join(to, 'receipt.json'), `${JSON.stringify(receipt, null, 2)}\n`);
}

export function plantedFails(planted: string, failures: readonly string[], named: string, what: string): void {
  keep('planted', planted, { check: what, failures: failures.slice(0, 5) });
  failsNaming(failures, named, `${what} (planted ${planted})`);
}

export const load = (): string => `a 1-minute load of ${loadavg()[0]!.toFixed(1)} on ${cpus().length} cores`;

export async function onlyAReading(): Promise<string | null> {
  const problem = await referenceMacProblem(true);
  if (problem) return problem;
  return loadavg()[0]! > cpus().length ? `the machine is under ${load()}` : null;
}

export const offReferenceMac = (): Promise<string | null> => referenceMacProblem(false);
