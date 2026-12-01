import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { connect as tlsConnect } from 'node:tls';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';
import {
  REPO, Script, TIMEOUT, blocked, centreOf, isObject, linkFrom, obj, presented, promptOf, putEvidence, runShow, scenario, show, socketsOf, stopChildren,
  type Certs, type Door, type JsonObject, type JsonValue, type Message, type Opened, type Prompt,
} from '../549/helpers.ts';
import type { Play } from '../549/fixtures.ts';

export const AC = {
  1: 'AC1 #281.2a2b3977',
  2: 'AC2 #281.4b0da60f',
  3: 'AC3 #281.48b09f4f',
  4: 'AC4 #281.3f8ad807',
  5: 'AC5 #281.1573c660',
  6: 'AC6 #281.5aeebe39',
  7: 'AC7 #281.df2c2353',
  8: 'AC8 #281.7762b8b7',
  9: 'AC9 #281.56bbf5ef',
} as const;

export const DEFAULT_FRAMES_PER_S = 240;
export const DEFAULT_FRAME_BYTES = 65_536;
export const FRAME_HEADER = 27;
export const MIB = 1024 * 1024;

export const LATE = Symbol('late');
export function within<T>(wait: Promise<T>, ms: number): Promise<T | typeof LATE> {
  return new Promise((done, fail) => {
    // deadline: bounds a wait for an event, so a wrong program's hang becomes a failure
    const timer = setTimeout(() => done(LATE), Math.max(0, ms));
    wait.then((v) => { clearTimeout(timer); done(v); }, (e: unknown) => { clearTimeout(timer); fail(e instanceof Error ? e : Error(String(e))); });
  });
}

export function overLoad(): string | null {
  const load = loadavg()[0] ?? 0;
  return load > cpus().length ? `a 1-minute load of ${load.toFixed(1)} on ${cpus().length} cores` : null;
}
export function inconclusive(why: string): never {
  throw Error(`INCONCLUSIVE: ${why}; this is not a pass`);
}
export function lateOrInconclusive(what: string): never {
  const load = overLoad();
  if (load) inconclusive(`${what}, with ${load}`);
  throw Error(what);
}

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RELAY_BINS = ['deep-relay', 'deep-relay-suite'] as const;
export type RelayBin = (typeof RELAY_BINS)[number];
export function useRelayBins(): (name: RelayBin) => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-281-bins-'));
    const args = ['build', '--locked', ...RELAY_BINS.flatMap((b) => ['--bin', b])];
    const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
    const r = spawnSync('cargo', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * MIB });
    if (r.error) error = `cargo could not run: ${r.error.message}`;
    else if (r.status !== 0) error = `cargo ${args.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|^\s*Compiling|^\s*Finished|Download|^\s*Locking|^\s*Updating/.test(l)).join('\n').slice(-4000)}`;
    else for (const b of RELAY_BINS) copyFileSync(join(TARGET, 'debug', b), join(dir, b));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return (name) => {
    if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
    expect(error, `the binary builds: ${name}`).toBe('');
    return join(dir, name);
  };
}

export interface RelayAsk { planted?: string; framesPerS?: number; frameBytes?: number }
export interface Relay { host: string; url: string; pid: number; received: JsonObject[]; exited: () => boolean; stop: () => Promise<void> }
const relays = new Set<Relay>();
export function useRelays(): void {
  afterEach(async () => { for (const r of [...relays]) await r.stop(); });
}
export const relayArgs = (ask: RelayAsk): string[] => [
  ...(ask.planted ? ['--planted', ask.planted] : []),
  ...(ask.framesPerS !== undefined ? ['--frames-per-s', String(ask.framesPerS)] : []),
  ...(ask.frameBytes !== undefined ? ['--frame-bytes', String(ask.frameBytes)] : []),
];
export async function startRelay(bin: string, certs: Certs, ask: RelayAsk = {}): Promise<Relay> {
  const args = ['--listen', '127.0.0.1:0', '--cert', certs.cert, '--key', certs.key, ...relayArgs(ask)];
  const said = `deep-relay ${relayArgs(ask).join(' ')}`.trim();
  const child: ChildProcess = spawn(bin, args, { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] });
  const received: JsonObject[] = [];
  let stderr = '';
  let pending = '';
  let gone = false;
  const exit = new Promise<void>((done) => child.once('exit', () => { gone = true; done(); }));
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { stderr = (stderr + d).slice(-4000); });
  const listening = new Promise<string>((done, fail) => {
    child.once('error', (e) => fail(Error(`${said} could not start: ${e.message}`)));
    child.once('exit', (code, signal) => fail(Error(`${said} exited ${signal ?? code} before it listened (README: deep-relay); stderr: ${stderr.trim().slice(-600)}`)));
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      pending += d;
      const lines = pending.split('\n');
      pending = lines.pop()!;
      for (const line of lines) {
        let value: JsonValue;
        try { value = JSON.parse(line) as JsonValue; } catch { continue; }
        if (!isObject(value)) continue;
        if (typeof value['listening'] === 'string') done(value['listening']);
        if (typeof value['received'] === 'string') received.push(value);
      }
    });
  });
  const stop = async (): Promise<void> => {
    relays.delete(relay);
    if (gone) return;
    child.kill('SIGTERM');
    if ((await within(exit, 5_000)) === LATE) { child.kill('SIGKILL'); await exit; }
  };
  const relay: Relay = { host: '', url: '', pid: child.pid ?? 0, received, exited: () => gone, stop };
  relays.add(relay);
  const host = await within(listening, 60_000);
  if (host === LATE) { await stop(); throw Error(`${said} printed no {"listening"} line within 60 s; stderr: ${stderr.trim().slice(-600)}`); }
  expect(host, `${said} listens on 127.0.0.1 at the port it picked`).toMatch(/^127\.0\.0\.1:\d+$/);
  relay.host = host;
  relay.url = `https://${host}`;
  return relay;
}

export function residentMiB(pid: number): number {
  const r = spawnSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' });
  const kib = Number((r.stdout ?? '').trim());
  if (r.status !== 0 || !Number.isFinite(kib) || kib <= 0) throw Error(`ps could not read the resident memory of pid ${pid}: ${(r.stderr ?? '').trim() || `"${(r.stdout ?? '').trim()}"`}`);
  return kib / 1024;
}

export interface Suite { status: string; exit: number | null; checks: Record<string, { status: string; failures: string[] }>; connections: { match: string; join: JsonObject }[]; raw: JsonObject }
export async function relaySuite(bin: string, relay: Relay, ca: string, what: string): Promise<Suite> {
  const child = spawn(bin, ['--relay', relay.url, '--ca', ca], { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (d: string) => { stdout += d; });
  child.stderr.setEncoding('utf8').on('data', (d: string) => { stderr = (stderr + d).slice(-2000); });
  const ended = new Promise<number | null>((done) => child.once('close', (code) => done(code)));
  const exit = await within(ended, 900_000);
  if (exit === LATE) { child.kill('SIGKILL'); await ended; lateOrInconclusive(`${what}: deep-relay-suite did not finish within 15 minutes`); }
  const last = stdout.split('\n').filter((l) => l.trim() !== '').pop() ?? '';
  let parsed: JsonValue = null;
  try { parsed = JSON.parse(last) as JsonValue; } catch { parsed = null; }
  const report = obj(parsed, `${what}: deep-relay-suite's last stdout line (exit ${String(exit)}; stderr: ${stderr.trim().slice(-600)})`);
  const checks: Suite['checks'] = {};
  for (const [name, c] of Object.entries(obj(report['checks'], `${what}: checks`))) {
    const check = obj(c, `${what}: checks.${name}`);
    checks[name] = { status: String(check['status']), failures: (Array.isArray(check['failures']) ? check['failures'] : []).map(String) };
  }
  const connections = (Array.isArray(report['connections']) ? report['connections'] : []).filter(isObject).map((c) => ({ match: String(c['match']), join: isObject(c['join']) ? c['join'] : {} }));
  return { status: String(report['status']), exit: exit as number | null, checks, connections, raw: report };
}
export const suiteFailures = (s: Suite): string[] => Object.entries(s.checks).flatMap(([name, c]) => c.failures.map((f) => `${name}: ${f}`));

export function relayFrame(match: string, seat: number, first: number, steps: readonly Buffer[], confirmed = 0): Buffer {
  const head = Buffer.alloc(FRAME_HEADER);
  Buffer.from(match, 'hex').copy(head, 0);
  head.writeUInt8(seat, 16);
  head.writeUInt32LE(confirmed, 17);
  head.writeUInt32LE(first, 21);
  head.writeUInt16LE(steps.length, 25);
  return Buffer.concat([head, ...steps.flatMap((s) => { const n = Buffer.alloc(2); n.writeUInt16LE(s.length, 0); return [n, s]; })]);
}
export function relayFrameOfBytes(match: string, seat: number, first: number, bytes: number): Buffer {
  const steps: Buffer[] = [];
  let left = bytes - FRAME_HEADER;
  while (left > 0) {
    let n = Math.min(65_535, left - 2);
    if (left - 2 - n === 1) n -= 1;
    steps.push(Buffer.alloc(n, 7));
    left -= 2 + n;
  }
  const frame = relayFrame(match, seat, first, steps);
  expect(frame.length, `a relay@1 frame of ${bytes} B`).toBe(bytes);
  return frame;
}

const ZERO_MASK = Buffer.alloc(4);
function webSocketFrame(opcode: number, payload: Buffer): Buffer {
  const n = payload.length;
  let head: Buffer;
  if (n < 126) head = Buffer.from([0x80 | opcode, 0x80 | n]);
  else if (n < 65_536) head = Buffer.from([0x80 | opcode, 0x80 | 126, n >> 8, n & 0xff]);
  else { head = Buffer.alloc(10); head[0] = 0x80 | opcode; head[1] = 0x80 | 127; head.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([head, ZERO_MASK, payload]);
}

export interface Client {
  host: string;
  hello: JsonObject;
  controls: JsonObject[];
  frames: Buffer[];
  frameCount: () => number;
  say: (message: JsonObject) => boolean;
  send: (frame: Buffer) => boolean;
  control: (member: string | readonly string[], ms: number) => Promise<JsonObject | null>;
  frame: (ms: number) => Promise<boolean>;
  ended: () => boolean;
  end: (ms: number) => Promise<boolean>;
  stopReading: () => void;
  readAgain: () => void;
  leave: (ms?: number) => Promise<boolean>;
  destroy: () => void;
}
const clients = new Set<Client>();
export function useClients(): void {
  afterEach(() => { for (const c of [...clients]) c.destroy(); });
}
export async function client(host: string, ca: string, o: { keepFrames?: boolean; keepSignals?: boolean; helloMs?: number } = {}): Promise<Client> {
  const [name, port] = host.split(':');
  const socket = tlsConnect({ host: name!, port: Number(port), ca: readFileSync(ca), ALPNProtocols: ['http/1.1'] });
  const controls: JsonObject[] = [];
  const frames: Buffer[] = [];
  let frameCount = 0;
  let taken = 0;
  let over = false;
  let buffered: Buffer = Buffer.alloc(0);
  let upgraded = false;
  let parts: Buffer[] = [];
  let partsOpcode = 0;
  let ring: (() => void)[] = [];
  const rang = (): void => { const r = ring; ring = []; for (const f of r) f(); };
  const arrival = (): Promise<void> => new Promise((done) => { ring.push(done); });
  const message = (opcode: number, payload: Buffer): void => {
    if (opcode === 1) {
      let v: JsonValue = null;
      try { v = JSON.parse(payload.toString('utf8')) as JsonValue; } catch { v = null; }
      if (isObject(v) && (o.keepSignals !== false || !('signal' in v))) controls.push(v);
    } else if (opcode === 2) {
      frameCount += 1;
      if (o.keepFrames !== false) frames.push(payload);
    }
  };
  const parse = (): void => {
    for (;;) {
      if (buffered.length < 2) return;
      let n = buffered[1]! & 0x7f;
      let at = 2;
      if (n === 126) { if (buffered.length < 4) return; n = buffered.readUInt16BE(2); at = 4; } else if (n === 127) { if (buffered.length < 10) return; n = Number(buffered.readBigUInt64BE(2)); at = 10; }
      if (buffered.length < at + n) return;
      const fin = (buffered[0]! & 0x80) !== 0;
      const opcode = buffered[0]! & 0x0f;
      const payload = Buffer.from(buffered.subarray(at, at + n));
      buffered = buffered.subarray(at + n);
      if (opcode >= 8) continue;
      if (opcode !== 0) partsOpcode = opcode;
      parts.push(payload);
      if (!fin) continue;
      message(partsOpcode, parts.length === 1 ? parts[0]! : Buffer.concat(parts));
      parts = [];
    }
  };
  const opened = new Promise<void>((done, fail) => {
    socket.once('error', (e) => fail(Error(`no relay@1 connection to ${host}: ${e.message}`)));
    socket.once('close', () => fail(Error(`${host} closed the connection before the WebSocket upgrade was answered`)));
    socket.once('secureConnect', () => {
      socket.write(`GET / HTTP/1.1\r\nHost: ${host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ZGVlcC0yODEtY2xpZW50IQ==\r\nSec-WebSocket-Version: 13\r\n\r\n`);
    });
    socket.on('data', (d: Buffer) => {
      buffered = buffered.length ? Buffer.concat([buffered, d]) : d;
      if (!upgraded) {
        const end = buffered.indexOf('\r\n\r\n');
        if (end < 0) return;
        const status = buffered.subarray(0, end).toString('latin1').split('\r\n')[0] ?? '';
        if (!/ 101 /.test(status)) { fail(Error(`${host} answered the WebSocket upgrade with "${status}"`)); return; }
        upgraded = true;
        buffered = buffered.subarray(end + 4);
        done();
      }
      parse();
      rang();
    });
  });
  socket.on('error', () => undefined);
  socket.on('close', () => { over = true; rang(); });
  const waitFor = async <T>(find: () => T | undefined, ms: number): Promise<T | null> => {
    const until = performance.now() + ms;
    for (;;) {
      const v = find();
      if (v !== undefined) return v;
      const left = until - performance.now();
      if (over || left <= 0) return null;
      await within(arrival(), left);
    }
  };
  const self: Client = {
    host, hello: {}, controls, frames,
    frameCount: () => frameCount,
    say: (m) => !over && socket.write(webSocketFrame(1, Buffer.from(JSON.stringify(m)))),
    send: (f) => !over && socket.write(webSocketFrame(2, f)),
    control: (member, ms) => waitFor(() => {
      const members = typeof member === 'string' ? [member] : member;
      const at = controls.findIndex((c, i) => i >= taken && members.some((m) => m in c));
      if (at < 0) return undefined;
      taken = at + 1;
      return controls[at];
    }, ms),
    frame: async (ms) => { const from = frameCount; return (await waitFor(() => (frameCount > from ? true : undefined), ms)) === true; },
    ended: () => over,
    end: async (ms) => (await waitFor(() => (over ? true : undefined), ms)) === true || over,
    stopReading: () => { socket.pause(); },
    readAgain: () => { socket.resume(); },
    leave: async (ms = 30_000) => { if (!over) { socket.write(webSocketFrame(8, Buffer.alloc(0))); } return self.end(ms); },
    destroy: () => { clients.delete(self); socket.destroy(); },
  };
  clients.add(self);
  const up = await within(opened, o.helloMs ?? 60_000);
  if (up === LATE) { self.destroy(); throw Error(`${host} answered no WebSocket upgrade within ${(o.helloMs ?? 60_000) / 1000} s`); }
  const hello = await self.control('hello', o.helloMs ?? 60_000);
  self.hello = isObject(hello?.['hello']) ? hello['hello'] : {};
  return self;
}
export async function seated(c: Client, match: string, players: number, open: boolean, what: string): Promise<number> {
  c.say({ join: { match, players, open } });
  const answer = await c.control('joined', 30_000);
  const player = isObject(answer?.['joined']) ? answer['joined']['player'] : undefined;
  expect(typeof player === 'number', `${what}: the relay seats a join to match ${match} with a free seat; it answered ${show(c.controls, 400)}`).toBe(true);
  return player as number;
}
export async function joinAnswer(c: Client, match: string, players: number, open: boolean): Promise<JsonObject | null> {
  c.say({ join: { match, players, open } });
  return c.control(['refused', 'joined'], 30_000);
}

export function pace(perSecond: number, send: (n: number) => void, stop: () => boolean): Promise<number> {
  return new Promise((done) => {
    let last = performance.now();
    let credit = 1;
    let sent = 0;
    const turn = (): void => {
      if (stop()) { done(sent); return; }
      const now = performance.now();
      credit += (Math.min(now - last, 50) / 1000) * perSecond;
      last = now;
      for (; credit >= 1; credit -= 1) { send(sent); sent += 1; }
      setImmediate(turn);
    };
    turn();
  });
}

export const freshMatch = (): string => Buffer.from(Array.from({ length: 16 }, () => Math.floor(Math.random() * 256))).toString('hex');
export function linkTo(link: string, match: string): string {
  const at = link.indexOf('#');
  expect(at >= 0 && /[0-9a-f]{32}/.test(link.slice(at)), `the first player's link carries its match ID in its fragment: ${link.slice(0, 120)}`).toBe(true);
  return link.slice(0, at) + link.slice(at).replace(/[0-9a-f]{32}/, match);
}

export interface Seat { bin: string; evidence: string; document: JsonObject; relayCa: string; button: [number, number]; link?: string; linkTo?: string; steps: number; plays?: Play[]; planted?: string; refreshHz?: number }
export interface Sat { reply: JsonObject; after: Prompt | null; sockets: Opened[] }
function world(seat: { evidence: string; document: JsonObject; relayCa: string; link?: string; planted?: string; refreshHz?: number }, calls: JsonObject[]): JsonObject {
  const sc = scenario({ evidence: seat.evidence, docs: [{ id: String(seat.document['id']), ...(seat.link ? { link: seat.link } : {}) }], relayCa: seat.relayCa, calls });
  if (seat.planted) sc['planted'] = seat.planted;
  if (seat.refreshHz) sc['clock'] = { refresh_hz: seat.refreshHz, lead: 0, check: 0 };
  return sc;
}
export async function joinButton(seat: { bin: string; evidence: string; document: JsonObject; relayCa: string }, host: string, what: string): Promise<[number, number]> {
  const s = new Script();
  const doc = String(seat.document['id']);
  s.present(doc, seat.document);
  const seen = s.scope();
  const r = await runShow(seat.bin, world(seat, s.calls), `${what}: the prompt`);
  presented(r[0], `${what}: the piece`);
  const prompt = promptOf(r[seen], `${what}: the scope`);
  expect(prompt, `${what}: a piece whose net item declares a relay shows the app's Join prompt`).not.toBeNull();
  expect(prompt!.text, `${what}: the Join prompt names the relay host`).toContain(host);
  return centreOf(prompt!.button);
}
export async function sit(seat: Seat, what: string, ms?: number): Promise<Sat> {
  const s = new Script();
  const doc = String(seat.document['id']);
  s.present(doc, seat.document);
  s.scope();
  s.click(seat.button);
  const played = s.playMatch(seat.steps, { ...(seat.plays ? { plays: seat.plays } : {}), ...(seat.linkTo ? { linkTo: seat.linkTo } : {}) });
  const after = s.scope();
  const sockets = s.sockets();
  const r = await runShow(seat.bin, world(seat, s.calls), what, ms);
  presented(r[0], `${what}: the piece`);
  return { reply: r[played]!, after: promptOf(r[after], `${what}: the scope after the Join`), sockets: socketsOf(r[sockets], `${what}: sockets`) };
}
export async function firstLink(seat: Omit<Seat, 'steps' | 'link' | 'linkTo'>, file: string, what: string): Promise<string> {
  const opener = sit({ ...seat, steps: 1, linkTo: file }, `${what}: the copy that opens a match for its link`);
  opener.catch(() => undefined);
  const link = await linkFrom(file, what, opener);
  stopChildren();
  await opener.catch(() => undefined);
  return link;
}

export function refusal(sat: Sat, host: string, what: string, o: { hostInText?: boolean } = {}): { refused: JsonValue; text: string; failures: string[] } {
  const f: string[] = [];
  if (sat.reply['code'] !== 'refused') f.push(`${what}: play_match answers ${show(sat.reply, 300)}, not {code: "refused"}`);
  const p = sat.after;
  if (!p) { f.push(`${what}: the app shows no Join prompt after the refusal`); return { refused: null, text: '', failures: f }; }
  if (p.state !== 'refused') f.push(`${what}: the Join prompt's state is ${p.state}, not refused`);
  if (p.relay !== host) f.push(`${what}: the Join prompt's relay is ${p.relay}, not the relay host ${host}`);
  if (o.hostInText !== false && !p.text.includes(host)) f.push(`${what}: the Join prompt's words don't name the relay host ${host}: "${p.text}"`);
  const hosts = [...new Set(sat.sockets.map((o) => o.host))];
  if (hosts.some((h) => h !== host)) f.push(`${what}: the refused Join opened something more than the relay ${host}: ${hosts.join(', ')}`);
  if (sat.sockets.length > 1) f.push(`${what}: the refused Join opened ${sat.sockets.length} connections, not at most the one to the relay`);
  return { refused: p.raw['refused'] ?? null, text: p.text, failures: f };
}

export const memberOf = (m: Message): string => (m.kind === 'binary' ? 'frame' : m.kind === 'text' ? (m.member ?? 'text') : m.kind);
export function onlyHelloAndJoin(door: Door, fromConnection: number, what: string): string[] {
  const f: string[] = [];
  for (const c of door.connections.filter((x) => x.id > fromConnection)) {
    const sent = c.sent.map(memberOf).filter((k) => k !== 'close' && k !== 'ping' && k !== 'pong');
    const got = c.received.map(memberOf).filter((k) => k !== 'close' && k !== 'ping' && k !== 'pong');
    if (sent.some((k) => k !== 'join') || sent.length > 1) f.push(`${what}: connection ${c.id} sent ${sent.join(', ') || 'nothing'}, where a refused Join sends its join and nothing else`);
    if (got.some((k) => k !== 'hello' && k !== 'refused') || got.filter((k) => k === 'hello').length > 1 || got.filter((k) => k === 'refused').length > 1) f.push(`${what}: connection ${c.id} was sent ${got.join(', ') || 'nothing'}, where a refused Join holds the relay's hello and its answer to the join`);
  }
  return f;
}

export async function showAndCall(bin: string, evidence: string, what: string, ask: { document: JsonObject; programs: readonly { bytes: Uint8Array }[]; call: JsonObject; planted?: string }): Promise<JsonObject> {
  for (const p of ask.programs) putEvidence(evidence, p.bytes);
  const doc = String(ask.document['id']);
  const s = new Script();
  s.present(doc, ask.document);
  const k = s.add({ ...ask.call, doc });
  const sc = scenario({ evidence, docs: [{ id: doc }], calls: s.calls });
  if (ask.planted) sc['planted'] = ask.planted;
  const r = await runShow(bin, sc, what);
  presented(r[0], `${what}: the piece`);
  const reply = r[k]!;
  expect(reply['code'], `${what}: the match call answers, not refuses: ${show(reply, 800)}`).toBeUndefined();
  return reply;
}

export interface Lag { player: number; lag: number }
export function overlayOf(v: JsonValue | undefined, what: string): Lag[] {
  expect(Array.isArray(v), `${what}: the match overlay is [{player, lag}], each peer's lag in ms (README: The match overlay); got ${show(v, 200)}`).toBe(true);
  return (v as JsonValue[]).map((x, i) => {
    const row = obj(x, `${what}: overlay[${i}]`);
    expect(typeof row['player'] === 'number' && typeof row['lag'] === 'number', `${what}: overlay[${i}] is {player, lag: ms}: ${show(row, 200)}`).toBe(true);
    return { player: row['player'] as number, lag: row['lag'] as number };
  }).sort((a, b) => a.player - b.player);
}
export const median = (xs: readonly number[]): number => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };

export interface Carried { player: number; first: number; count: number; at: number; delivered: number | null; bytes: number }
export function carriedOf(reply: JsonObject, what: string): Carried[] {
  const relay = obj(reply['relay'], `${what}: relay (the test relay's report)`);
  expect(Array.isArray(relay['log']) && relay['log'].length > 0, `${what}: relay.log holds every frame the test relay carried`).toBe(true);
  return (relay['log'] as JsonValue[]).map((x, i) => {
    const row = obj(x, `${what}: relay.log[${i}]`);
    const hex = row['bytes'];
    expect(typeof hex === 'string' && /^(?:[0-9a-f]{2})+$/.test(hex), `${what}: relay.log[${i}].bytes is the frame as hex`).toBe(true);
    return { player: Number(row['player']), first: Number(row['first']), count: Number(row['count']), at: Number(row['at']), delivered: typeof row['delivered'] === 'number' ? row['delivered'] : null, bytes: (hex as string).length / 2 };
  });
}
export interface Closed { player: number; reason: string; first: number; count: number; bytes: number }
export function closedOf(reply: JsonObject, what: string): Closed[] {
  const relay = obj(reply['relay'], `${what}: relay (the test relay's report)`);
  expect(Array.isArray(relay['closed']), `${what}: relay.closed lists each copy the test relay closed for its limits, [] when none (README: match); relay holds ${Object.keys(relay).join(', ')}`).toBe(true);
  return (relay['closed'] as JsonValue[]).map((x, i) => {
    const row = obj(x, `${what}: relay.closed[${i}]`);
    return { player: Number(row['player']), reason: String(row['reason']), first: Number(row['first']), count: Number(row['count']), bytes: Number(row['bytes']) };
  });
}

export async function holdsNoMatchFailures(host: string, ca: string, match: string, what: string): Promise<string[]> {
  const f: string[] = [];
  const joiners = [await client(host, ca), await client(host, ca)];
  const answers: (JsonObject | null)[] = [];
  for (const c of joiners) answers.push(await joinAnswer(c, match, 2, false));
  if (answers[0]?.['refused'] !== 'unknown') f.push(`${what}: a join with open false to match ${match}, which the relay doesn't hold, was answered ${show(answers[0], 200)}, not refused unknown`);
  if (answers[1] && 'joined' in answers[1]) {
    const started = await joiners[0]!.control('start', 30_000);
    f.push(`${what}: the relay opened match ${match} for a join with open false, which waited there alone: a second such join was seated in it${started ? ' and the match started' : ''}`);
  } else if (answers[1]?.['refused'] !== 'unknown') f.push(`${what}: a second join with open false to match ${match} was answered ${show(answers[1], 200)}, not refused unknown`);
  for (const c of joiners) c.destroy();
  return f;
}
export async function fullThenStartedFailures(host: string, ca: string, what: string): Promise<{ match: string; failures: string[] }> {
  const match = freshMatch();
  const f: string[] = [];
  const [one, two, early, late] = [await client(host, ca), await client(host, ca), await client(host, ca), await client(host, ca)];
  const seat = await seated(one!, match, 2, true, what);
  await seated(two!, match, 2, false, what);
  const before = await joinAnswer(early!, match, 2, false);
  if (before?.['refused'] !== 'full') f.push(`${what}: a third join to the two-seat match ${match}, both seats taken and no frame passed, was answered ${show(before, 200)}, not refused full`);
  one!.send(relayFrame(match, seat, 0, []));
  if (!(await two!.frame(30_000))) f.push(`${what}: the relay forwarded no frame of match ${match} to its other copy`);
  const after = await joinAnswer(late!, match, 2, false);
  if (after?.['refused'] !== 'started') f.push(`${what}: a third join to match ${match} after the relay forwarded its first frame was answered ${show(after, 200)}, not refused started`);
  for (const c of [one!, two!, early!, late!]) c.destroy();
  return { match, failures: f };
}
export function joinsThrough(door: Door, fromConnection: number): { conn: number; match: string; open: JsonValue; answers: JsonObject[] }[] {
  return door.connections.filter((c) => c.id > fromConnection).flatMap((c) => c.sent.filter((m) => m.member === 'join' && isObject(m.json?.['join'])).map((m) => {
    const join = m.json!['join'] as JsonObject;
    return { conn: c.id, match: String(join['match']), open: join['open'] ?? null, answers: c.received.flatMap((r) => (r.json && r.member !== 'hello' ? [r.json] : [])) };
  }));
}
export const SEAT_MS = 600_000;
