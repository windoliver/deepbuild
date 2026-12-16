import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { connect as tlsConnect } from 'node:tls';
import { REPO, show, type JsonObject } from '../549/helpers.ts';
import { LATE, freshMatch, relayFrame, relayFrameOfBytes, within, type Relay } from '../281/helpers.ts';

export const AC = {
  1: 'AC1 #4374.b32c045c',
  2: 'AC2 #4374.73a4c1ad',
} as const;

export const BASE = '80408a1fe0';
export const BASE_PACKAGES = 698;
export const WANTED_PACKAGES = 693;
export const DROPPED = ['tungstenite', 'http', 'httparse', 'sha1', 'data-encoding'] as const;

export function readAtBase(path: string): string {
  const r = spawnSync('git', ['show', `${BASE}:${path}`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw Error(`BLOCKED: git show ${BASE}:${path} failed: ${(r.error?.message ?? r.stderr ?? '').trim()}`);
  return r.stdout;
}

export const readNow = (path: string): string => readFileSync(`${REPO}/${path}`, 'utf8');

export interface Package { name: string; version: string; dependencies: string[]; block: string }

export function packagesOf(lock: string): Package[] {
  return lock.split(/^\[\[package\]\]\n/m).slice(1).map((block) => {
    const name = /^name = "([^"]+)"/m.exec(block)?.[1] ?? '';
    const version = /^version = "([^"]+)"/m.exec(block)?.[1] ?? '';
    const list = /^dependencies = \[\n([\s\S]*?)^\]/m.exec(block)?.[1] ?? '';
    const dependencies = [...list.matchAll(/^ "([^" ]+)[^"]*",?$/gm)].map((m) => m[1]!);
    return { name, version, dependencies, block };
  });
}

export function lockFindings(base: string, now: string): string[] {
  const was = packagesOf(base);
  const is = packagesOf(now);
  const key = (p: Package): string => `${p.name} ${p.version}`;
  const wasKeys = new Set(was.map(key));
  const isKeys = new Set(is.map(key));
  const findings: string[] = [];
  if (was.length !== BASE_PACKAGES) findings.push(`the base lockfile at ${BASE} holds ${was.length} packages, not ${BASE_PACKAGES}`);
  for (const p of is.filter((q) => (DROPPED as readonly string[]).includes(q.name))) findings.push(`Cargo.lock still holds ${key(p)}`);
  for (const p of is) for (const d of p.dependencies.filter((n) => (DROPPED as readonly string[]).includes(n))) findings.push(`${p.name} still depends on ${d}`);
  for (const p of is.filter((q) => !wasKeys.has(key(q)))) findings.push(`Cargo.lock adds ${key(p)}, which the base lockfile lacks`);
  const removed = was.filter((p) => !isKeys.has(key(p))).map((p) => p.name).sort();
  if (show(removed) !== show([...DROPPED].sort())) findings.push(`Cargo.lock removes [${removed.join(', ')}], not exactly [${[...DROPPED].sort().join(', ')}]`);
  if (is.length !== WANTED_PACKAGES) findings.push(`Cargo.lock holds ${is.length} packages, not ${WANTED_PACKAGES} (${BASE_PACKAGES} at ${BASE} less 5)`);
  return findings;
}

export function lockWithout(lock: string, names: readonly string[]): string {
  const [head, ...blocks] = lock.split(/^\[\[package\]\]\n/m);
  const kept = blocks
    .filter((b) => !names.includes(/^name = "([^"]+)"/m.exec(b)?.[1] ?? ''))
    .map((b) => b.split('\n').filter((line) => !names.some((n) => line.startsWith(` "${n}"`) || line.startsWith(` "${n} `))).join('\n'));
  return [head, ...kept].join('[[package]]\n');
}

export function lockAdding(lock: string, name: string, version: string): string {
  return `${lock.trimEnd()}\n\n[[package]]\nname = "${name}"\nversion = "${version}"\n`;
}

export interface Framed {
  hello: JsonObject;
  controls: JsonObject[];
  frames: Buffer[];
  ended: () => boolean;
  sendMasked: (opcode: number, payload: Buffer, key: Buffer) => void;
  sendUnmasked: (opcode: number, payload: Buffer) => void;
  waitFor: <T>(find: () => T | undefined, ms: number) => Promise<T | null>;
  destroy: () => void;
}

export const nonZeroMaskKey = (): Buffer => Buffer.from([...randomBytes(4)].map((b) => b | 0x11));

function frameHead(opcode: number, length: number, masked: boolean): Buffer {
  const bit = masked ? 0x80 : 0;
  if (length < 126) return Buffer.from([0x80 | opcode, bit | length]);
  if (length < 65_536) return Buffer.from([0x80 | opcode, bit | 126, length >> 8, length & 0xff]);
  const head = Buffer.alloc(10);
  head[0] = 0x80 | opcode;
  head[1] = bit | 127;
  head.writeBigUInt64BE(BigInt(length), 2);
  return head;
}

export async function framedClient(host: string, ca: string): Promise<Framed> {
  const [name, port] = host.split(':');
  const socket = tlsConnect({ host: name!, port: Number(port), ca: readFileSync(ca), ALPNProtocols: ['http/1.1'] });
  const controls: JsonObject[] = [];
  const frames: Buffer[] = [];
  let buffered = Buffer.alloc(0);
  let upgraded = false;
  let over = false;
  let waiting: (() => void)[] = [];
  const wake = (): void => { const w = waiting; waiting = []; for (const f of w) f(); };
  const parse = (): void => {
    for (;;) {
      if (buffered.length < 2) return;
      const masked = (buffered[1]! & 0x80) !== 0;
      let n = buffered[1]! & 0x7f;
      let at = 2;
      if (n === 126) { if (buffered.length < 4) return; n = buffered.readUInt16BE(2); at = 4; } else if (n === 127) { if (buffered.length < 10) return; n = Number(buffered.readBigUInt64BE(2)); at = 10; }
      const key = masked ? buffered.subarray(at, at + 4) : null;
      if (masked) at += 4;
      if (buffered.length < at + n) return;
      const payload = Buffer.from(buffered.subarray(at, at + n));
      if (key) for (let i = 0; i < payload.length; i += 1) payload[i]! ^= key[i % 4]!;
      const opcode = buffered[0]! & 0x0f;
      buffered = buffered.subarray(at + n);
      if (opcode === 1) {
        try { controls.push(JSON.parse(payload.toString('utf8')) as JsonObject); } catch { controls.push({ unreadable: payload.toString('latin1') }); }
      } else if (opcode === 2) frames.push(payload);
      else if (opcode === 8) over = true;
    }
  };
  const opened = new Promise<void>((done, fail) => {
    socket.once('error', (e) => fail(Error(`no TLS connection to ${host}: ${e.message}`)));
    socket.once('close', () => fail(Error(`${host} closed the connection before answering the WebSocket upgrade`)));
    socket.once('secureConnect', () => {
      socket.write(`GET / HTTP/1.1\r\nHost: ${host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
    });
    socket.on('data', (d: Buffer) => {
      buffered = Buffer.concat([buffered, d]);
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
      wake();
    });
  });
  socket.on('error', () => undefined);
  socket.on('close', () => { over = true; wake(); });
  const waitFor = async <T>(find: () => T | undefined, ms: number): Promise<T | null> => {
    const until = performance.now() + ms;
    for (;;) {
      const v = find();
      if (v !== undefined) return v;
      const left = until - performance.now();
      if (left <= 0) return null;
      await within(new Promise<void>((done) => { waiting.push(done); }), Math.min(left, 250));
    }
  };
  const self: Framed = {
    hello: {},
    controls,
    frames,
    ended: () => over,
    sendMasked: (opcode, payload, key) => {
      const masked = Buffer.from(payload);
      for (let i = 0; i < masked.length; i += 1) masked[i]! ^= key[i % 4]!;
      if (!over) socket.write(Buffer.concat([frameHead(opcode, payload.length, true), key, masked]));
    },
    sendUnmasked: (opcode, payload) => { if (!over) socket.write(Buffer.concat([frameHead(opcode, payload.length, false), payload])); },
    waitFor,
    destroy: () => socket.destroy(),
  };
  if ((await within(opened, 30_000)) === LATE) { socket.destroy(); throw Error(`${host} answered no WebSocket upgrade within 30 s`); }
  const hello = await waitFor(() => controls.find((c) => 'hello' in c), 30_000);
  self.hello = (hello?.['hello'] ?? {}) as JsonObject;
  return self;
}

const WAIT_MS = 10_000;
const member = (c: JsonObject, key: string): JsonObject | undefined => {
  const v = c[key];
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as JsonObject) : undefined;
};

interface Pair { a: Framed; b: Framed; match: string; seatA: number; failures: string[] }

async function maskedPair(relay: Relay, ca: string, what: string): Promise<Pair> {
  const match = freshMatch();
  const a = await framedClient(relay.host, ca);
  const b = await framedClient(relay.host, ca);
  const failures: string[] = [];
  let seatA = -1;
  for (const [i, c] of [a, b].entries()) {
    const key = nonZeroMaskKey();
    c.sendMasked(1, Buffer.from(JSON.stringify({ join: { match, players: 2, open: i === 0 } })), key);
    const joined = await c.waitFor(() => c.controls.map((m) => member(m, 'joined')).find(Boolean), WAIT_MS);
    if (!joined) failures.push(`${what}: a join masked with key ${key.toString('hex')} was answered ${show(c.controls.filter((m) => !('hello' in m)), 300)} within ${WAIT_MS / 1000} s, not joined`);
    else if (i === 0) seatA = Number(joined['player']);
  }
  if (failures.length === 0) {
    for (const c of [a, b]) {
      if (!(await c.waitFor(() => c.controls.find((m) => 'start' in m), WAIT_MS))) failures.push(`${what}: the match ${match} did not start; heard ${show(c.controls, 300)}`);
    }
  }
  return { a, b, match, seatA, failures };
}

const closedNaming = (c: Framed, player: number): JsonObject | undefined => c.controls.map((m) => member(m, 'closed')).find((x) => x?.['player'] === player);

export async function unmaskingFailures(relay: Relay, ca: string, what: string): Promise<string[]> {
  const { a, b, match, seatA, failures } = await maskedPair(relay, ca, what);
  try {
    if (failures.length > 0) return failures;
    const sent = relayFrame(match, seatA, 0, [Buffer.from('masked-entry-4374')]);
    const key = nonZeroMaskKey();
    a.sendMasked(2, sent, key);
    const got = await b.waitFor(() => b.frames[0], WAIT_MS);
    if (!got) failures.push(`${what}: a relay@1 frame masked with key ${key.toString('hex')} never reached the other copy within ${WAIT_MS / 1000} s`);
    else if (!got.equals(sent)) failures.push(`${what}: a relay@1 frame masked with key ${key.toString('hex')} reached the other copy as ${got.length} bytes ${got.subarray(0, 32).toString('hex')}…, not the ${sent.length} bytes ${sent.subarray(0, 32).toString('hex')}… sent`);
    const plain = relayFrame(match, seatA, 1, [Buffer.from('unmasked-entry-4374')]);
    const before = b.frames.length;
    a.sendUnmasked(2, plain);
    if (!(await a.waitFor(() => (a.ended() ? true : undefined), WAIT_MS))) failures.push(`${what}: a client frame without the mask bit left its sender's connection open for ${WAIT_MS / 1000} s`);
    await b.waitFor(() => closedNaming(b, seatA), WAIT_MS);
    if (b.frames.slice(before).some((f) => f.includes(Buffer.from('unmasked-entry-4374')))) failures.push(`${what}: a client frame without the mask bit reached the other copy`);
    return failures;
  } finally {
    a.destroy();
    b.destroy();
  }
}

export async function oversizeFailures(relay: Relay, ca: string, what: string): Promise<string[]> {
  const { a, b, match, seatA, failures } = await maskedPair(relay, ca, what);
  try {
    if (failures.length > 0) return failures;
    const limits = member(a.hello, 'limits');
    const frameBytes = Number(limits?.['frame_bytes']);
    if (!Number.isInteger(frameBytes) || frameBytes <= 0) return [`${what}: the hello names no frame_bytes: ${show(a.hello, 300)}`];
    const fits = relayFrameOfBytes(match, seatA, 0, frameBytes);
    a.sendMasked(2, fits, nonZeroMaskKey());
    const got = await b.waitFor(() => b.frames[0], WAIT_MS);
    if (!got || !got.equals(fits)) failures.push(`${what}: a frame of exactly frame_bytes (${frameBytes} B) reached the other copy as ${got ? `${got.length} differing bytes` : 'nothing'} within ${WAIT_MS / 1000} s`);
    const big = relayFrameOfBytes(match, seatA, 1, frameBytes + 1);
    a.sendMasked(2, big, nonZeroMaskKey());
    const closed = await b.waitFor(() => closedNaming(b, seatA), WAIT_MS);
    const want = { match, player: seatA, reason: 'size' };
    if (show(closed) !== show(want)) failures.push(`${what}: a frame of ${frameBytes + 1} B, one past frame_bytes, did not close its sender with the other copy told ${show(want)} within ${WAIT_MS / 1000} s; it heard ${show(closed ?? b.controls.slice(-3), 300)}`);
    if (!(await a.waitFor(() => (a.ended() ? true : undefined), WAIT_MS))) failures.push(`${what}: a frame of ${frameBytes + 1} B, one past frame_bytes, left its sender's connection open for ${WAIT_MS / 1000} s`);
    const forwarded = b.frames.filter((f) => f.length > frameBytes);
    if (forwarded.length > 0) failures.push(`${what}: a frame of ${forwarded[0]!.length} B, past frame_bytes ${frameBytes}, reached the other copy`);
    return failures;
  } finally {
    a.destroy();
    b.destroy();
  }
}
