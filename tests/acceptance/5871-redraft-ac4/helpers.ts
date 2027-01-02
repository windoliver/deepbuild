import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { connect as tlsConnect } from 'node:tls';
import { afterEach } from 'vitest';
import { isObject, type JsonObject, type JsonValue } from '../549/helpers.ts';
import { LATE, within } from '../281/helpers.ts';

export const AC4 = 'AC4 #5871.2ddf24cf';
const SUBPROTOCOL = 'relay.3';
export const PROTOCOL = 'relay@3';
export const PLANTED_KEEPS_CLOSED_ROOMS = 'keeps_closed_rooms';

export const freshCard = (): string => randomBytes(32).toString('hex');

export interface Copy {
  hello: JsonObject;
  say: (message: JsonObject) => void;
  answer: (members: readonly string[], ms: number) => Promise<JsonObject | null>;
  leave: (ms: number) => Promise<boolean>;
  destroy: () => void;
}

const copies = new Set<Copy>();
export function useCopies(): void {
  afterEach(() => { for (const c of [...copies]) c.destroy(); });
}

const cas = new Map<string, Buffer>();
const caOf = (path: string): Buffer => { let b = cas.get(path); if (!b) { b = readFileSync(path); cas.set(path, b); } return b; };

function maskedFrame(opcode: number, payload: Buffer): Buffer {
  const n = payload.length;
  let head: Buffer;
  if (n < 126) head = Buffer.from([0x80 | opcode, 0x80 | n]);
  else if (n < 65_536) head = Buffer.from([0x80 | opcode, 0x80 | 126, n >> 8, n & 0xff]);
  else { head = Buffer.alloc(10); head[0] = 0x80 | opcode; head[1] = 0x80 | 127; head.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([head, Buffer.alloc(4), payload]);
}

export async function relay3Copy(host: string, ca: string, ms = 30_000): Promise<Copy> {
  const [name, port] = host.split(':');
  const socket = tlsConnect({ host: name!, port: Number(port), ca: caOf(ca), ALPNProtocols: ['http/1.1'] });
  const controls: JsonObject[] = [];
  let taken = 0;
  let over = false;
  let upgraded = false;
  let buffered: Buffer = Buffer.alloc(0);
  let ring: (() => void)[] = [];
  const rang = (): void => { const r = ring; ring = []; for (const f of r) f(); };
  const arrival = (): Promise<void> => new Promise((done) => { ring.push(done); });
  const parse = (): void => {
    for (;;) {
      if (buffered.length < 2) return;
      let n = buffered[1]! & 0x7f;
      let at = 2;
      if (n === 126) { if (buffered.length < 4) return; n = buffered.readUInt16BE(2); at = 4; } else if (n === 127) { if (buffered.length < 10) return; n = Number(buffered.readBigUInt64BE(2)); at = 10; }
      if (buffered.length < at + n) return;
      const opcode = buffered[0]! & 0x0f;
      const payload = Buffer.from(buffered.subarray(at, at + n));
      buffered = buffered.subarray(at + n);
      if (opcode !== 1) continue;
      let v: JsonValue = null;
      try { v = JSON.parse(payload.toString('utf8')) as JsonValue; } catch { v = null; }
      if (isObject(v)) controls.push(v);
    }
  };
  const opened = new Promise<void>((done, fail) => {
    socket.once('error', (e) => fail(Error(`no connection to the relay at ${host}: ${e.message}`)));
    socket.once('close', () => fail(Error(`${host} closed the connection before it answered the WebSocket upgrade`)));
    socket.once('secureConnect', () => {
      socket.write(`GET / HTTP/1.1\r\nHost: ${host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ZGVlcC01ODcxLWNvcHkhIQ==\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Protocol: ${SUBPROTOCOL}\r\n\r\n`);
    });
    socket.on('data', (d: Buffer) => {
      buffered = buffered.length ? Buffer.concat([buffered, d]) : d;
      if (!upgraded) {
        const end = buffered.indexOf('\r\n\r\n');
        if (end < 0) return;
        const lines = buffered.subarray(0, end).toString('latin1').split('\r\n');
        if (!/ 101 /.test(lines[0] ?? '')) { fail(Error(`${host} answered the WebSocket upgrade with "${lines[0] ?? ''}"`)); return; }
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
  const waitFor = async <T>(find: () => T | undefined, wait: number): Promise<T | null> => {
    const until = performance.now() + wait;
    for (;;) {
      const v = find();
      if (v !== undefined) return v;
      const left = until - performance.now();
      if (over || left <= 0) return null;
      await within(arrival(), left);
    }
  };
  const self: Copy = {
    hello: {},
    say: (m) => { if (!over) socket.write(maskedFrame(1, Buffer.from(JSON.stringify(m)))); },
    answer: (members, wait) => waitFor(() => {
      const at = controls.findIndex((c, i) => i >= taken && members.some((m) => m in c));
      if (at < 0) return undefined;
      taken = at + 1;
      return controls[at];
    }, wait),
    leave: async (wait) => {
      if (!over) socket.write(maskedFrame(8, Buffer.alloc(0)));
      return (await waitFor(() => (over ? true : undefined), wait)) === true || over;
    },
    destroy: () => { copies.delete(self); socket.destroy(); },
  };
  copies.add(self);
  const up = await within(opened, ms);
  if (up === LATE) { self.destroy(); throw Error(`${host} answered no WebSocket upgrade within ${ms / 1000} s`); }
  const hello = await self.answer(['hello'], ms);
  self.hello = isObject(hello?.['hello']) ? hello['hello'] : {};
  return self;
}
