import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { hostname, userInfo } from 'node:os';
import { connect as tlsConnect } from 'node:tls';
import { afterEach, expect } from 'vitest';
import { Script, centreOf, isObject, linkFrom, presented, promptOf, putEvidence, runShow as runChecked, scenario, show, type Door, type Tab } from '../549/helpers.ts';
import { LATE, within } from '../281/helpers.ts';
import { appCopy, lobbyCall, stopChildren, waitFor, type Run } from '../278/helpers.ts';
import { FIND_LABEL, MIN, SEATS, ROOMS, randomCard, type JsonObject, type JsonValue, type Piece } from './fixtures.ts';
import type { Planted } from '../278/fixtures.ts';

export const AC = {
  1: 'AC1 #5871.2e15d4fe',
  2: 'AC2 #5871.d7ceebaf',
  3: 'AC3 #5871.ad1bb7d0',
  4: 'AC4 #5871.2ddf24cf',
  5: 'AC5 #5871.346df9fd',
  6: 'AC6 #5871.94cfa546',
  7: 'AC7 #5871.8778a614',
} as const;

export const SUBPROTOCOL = { two: 'relay.2', three: 'relay.3' } as const;

export interface FindShown { label: string; button: [number, number, number, number] }
export function findOf(reply: JsonObject | undefined): FindShown | null | undefined {
  const state = reply?.['state'];
  if (!isObject(state) || !isObject(state['join']) || !('find' in state['join'])) return undefined;
  const f = state['join']['find'];
  if (!isObject(f)) return null;
  const b = Array.isArray(f['button']) ? f['button'].map((x) => (typeof x === 'number' ? x : Number.NaN)) : [];
  return { label: String(f['label'] ?? ''), button: [b[0] ?? Number.NaN, b[1] ?? Number.NaN, b[2] ?? Number.NaN, b[3] ?? Number.NaN] };
}

export interface PromptAt { join: [number, number]; find: FindShown | null | undefined }
export async function promptAt(bin: string, evidence: string, piece: Piece, relayCa: string, what: string): Promise<PromptAt> {
  const doc = String(piece.doc['id']);
  const s = new Script();
  s.present(doc, piece.doc);
  const seen = s.scope();
  putEvidence(evidence, piece.program.bytes);
  const r = await runChecked(bin, scenario({ evidence, docs: [{ id: doc }], relayCa, calls: s.calls }), `${what}: the prompt`);
  presented(r[0], `${what}: the piece`);
  const prompt = promptOf(r[seen], `${what}: the scope`);
  expect(prompt, `${what}: a piece whose net item declares a relay shows the app's Join prompt (state.join)`).not.toBeNull();
  return { join: centreOf(prompt!.button), find: findOf(r[seen]) };
}

export function offeredFailures(at: PromptAt, what: string): string[] {
  if (at.find === undefined) return [`${what}: the Join prompt's state.join holds no member find (README: The app's prompt)`];
  if (at.find === null) return [`${what}: a piece with find true, opened with no match ID, shows Join alone: state.join.find is null`];
  const f: string[] = [];
  if (at.find.label !== FIND_LABEL) f.push(`${what}: the second choice reads "${at.find.label}", not "${FIND_LABEL}"`);
  if (at.find.button.some((x) => !Number.isFinite(x)) || at.find.button[2] <= 0 || at.find.button[3] <= 0) f.push(`${what}: the second choice's button is ${show(at.find.button)}, not [x, y, w, h] in panel px`);
  return f;
}

export function findCopy(bin: string, evidence: string, piece: Piece, o: { at: FindShown; relayCa: string; planted?: string }, calls: (s: Script) => void, what: string): Promise<Run> {
  return appCopy(bin, evidence, piece, { at: centreOf(o.at.button), relayCa: o.relayCa, planted: o.planted as Planted | undefined }, calls, what);
}

export function lobbyOf(run: Run, index: number): { player: number | null; joined: number | null } {
  const r = run.replies[index];
  return { player: typeof r?.['player'] === 'number' ? r['player'] : null, joined: typeof r?.['joined'] === 'number' ? r['joined'] : null };
}

export interface Found { conn: number; message: JsonObject | null; bytes: Buffer; match: string | null; seat: number | null; answer: JsonObject | null; join: JsonObject | null; headers: Record<string, string> }
export function foundOn(door: Door): Found[] {
  return door.connections.flatMap((c) => {
    const sent = c.sent.find((m) => m.member === 'find');
    if (!sent) return [];
    const answer = c.received.find((m) => m.member === 'found' || m.member === 'refused' || m.member === 'closed')?.json ?? null;
    const found = isObject(answer?.['found']) ? answer['found'] : null;
    const joined = c.sent.find((m) => m.member === 'join')?.json;
    return [{
      conn: c.id, message: sent.json, bytes: sent.bytes,
      match: typeof found?.['match'] === 'string' ? found['match'] : null, seat: typeof found?.['seat'] === 'number' ? found['seat'] : null,
      answer, join: isObject(joined?.['join']) ? joined['join'] : null, headers: c.request?.headers ?? {},
    }];
  });
}
export async function untilFound(door: Door, n: number, watch: Promise<unknown>[]): Promise<void> {
  const ended = Promise.race(watch.map((w) => w.then(() => undefined, () => undefined)));
  await Promise.race([waitFor(async () => foundOn(door).filter((f) => f.answer !== null).length, (k) => k >= n), ended]);
}

export function seatedFailures(row: Found | undefined, o: { seat: number | null; match?: string; notMatch?: readonly string[] }, what: string): string[] {
  if (!row) return [`${what}: no find crossed the door`];
  const f: string[] = [];
  if (row.match === null || !/^[0-9a-f]{32}$/.test(row.match) || row.seat === null) return [`${what}: the find was answered ${show(row.answer, 300)}, not {found: {match: 32 hex digits, seat}}`];
  if (o.seat !== null && row.seat !== o.seat) f.push(`${what}: the relay held seat ${row.seat} in match ${row.match}, not seat ${o.seat}`);
  if (o.match !== undefined && row.match !== o.match) f.push(`${what}: the find landed in match ${row.match}, not the open room ${o.match}`);
  for (const m of o.notMatch ?? []) if (row.match === m) f.push(`${what}: the find landed in match ${m}, the room of another card`);
  const j = row.join;
  if (!j) f.push(`${what}: the copy sent no join after its found`);
  else {
    if (j['match'] !== row.match) f.push(`${what}: the copy joined ${show(j['match'])}, not the found match ${row.match}`);
    if (j['open'] !== (row.seat === 0)) f.push(`${what}: the join after a found of seat ${row.seat} has open ${show(j['open'])}, not ${String(row.seat === 0)}`);
    if (j['players'] !== SEATS || j['min'] !== MIN) f.push(`${what}: the join names players ${show(j['players'])} and min ${show(j['min'])}, not the piece's ${SEATS} and ${MIN}`);
  }
  return f;
}

export function cardOfLink(link: string, what: string): string {
  const fragment = link.slice(link.indexOf('#') + 1);
  const start = fragment.split('&').find((p) => p.startsWith('start='));
  expect(start, `${what}: the first player's link carries its start card in its fragment (start=): ${link.slice(0, 160)}`).toBeTruthy();
  const bytes = Buffer.from(decodeURIComponent(start!.slice(6)).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  return createHash('sha256').update(bytes).digest('hex');
}
export async function linkCard(bin: string, evidence: string, piece: Piece, at: PromptAt, relayCa: string, file: string, what: string): Promise<string> {
  const opener = appCopy(bin, evidence, piece, { at: at.join, relayCa }, (s) => { s.add(lobbyCall(1, file)); }, `${what}: a copy that opens a match by Join`);
  opener.catch(() => undefined);
  const link = await linkFrom(file, what, opener);
  stopChildren();
  await opener.catch(() => undefined);
  return cardOfLink(link, what);
}

export function findMessageFailures(door: Door, card: string | null, what: string): string[] {
  const f: string[] = [];
  const rows = foundOn(door);
  if (!rows.length) return [`${what}: no find crossed the door`];
  const own = [hostname(), userInfo().username].filter((s) => s.length >= 3);
  for (const r of rows) {
    for (const h of ['cookie', 'authorization', 'proxy-authorization']) if (h in r.headers) f.push(`${what}: connection ${r.conn}'s request carries a ${h} header`);
    const m = r.message;
    if (!m) { f.push(`${what}: connection ${r.conn}'s find isn't one JSON object`); continue; }
    for (const k of Object.keys(m)) if (k !== 'find') f.push(`${what}: connection ${r.conn}'s find message holds the field ${k}`);
    const body = m['find'];
    if (!isObject(body)) { f.push(`${what}: connection ${r.conn}'s find is ${show(body, 200)}, not {card}`); continue; }
    for (const k of Object.keys(body)) if (k !== 'card') f.push(`${what}: connection ${r.conn}'s find holds the field find.${k}: ${show(body[k], 120)}`);
    if (typeof body['card'] !== 'string' || !/^[0-9a-f]{64}$/.test(body['card'])) f.push(`${what}: connection ${r.conn}'s find.card is ${show(body['card'], 120)}, not 64 lowercase hex digits`);
    else if (card !== null && body['card'] !== card) f.push(`${what}: connection ${r.conn}'s find.card is ${body['card']}, not the start card's hash ${card}`);
    for (const s of own) if (r.bytes.includes(Buffer.from(s))) f.push(`${what}: connection ${r.conn}'s find message holds this machine's ${s === hostname() ? 'host name' : 'user name'}`);
  }
  return f;
}

export async function webFind(tab: Tab): Promise<{ text: string; x: number; y: number; w: number; h: number } | null> {
  return tab.evaluate<{ text: string; x: number; y: number; w: number; h: number } | null>(`(() => { const b = document.querySelector('[data-deep-join] button[data-deep-find]'); if (!b) return null; const r = b.getBoundingClientRect();
    return { text: (b.textContent || '').trim(), x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
}

const ZERO_MASK = Buffer.alloc(4);
function wsFrame(opcode: number, payload: Buffer): Buffer {
  const n = payload.length;
  let head: Buffer;
  if (n < 126) head = Buffer.from([0x80 | opcode, 0x80 | n]);
  else if (n < 65_536) head = Buffer.from([0x80 | opcode, 0x80 | 126, n >> 8, n & 0xff]);
  else { head = Buffer.alloc(10); head[0] = 0x80 | opcode; head[1] = 0x80 | 127; head.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([head, ZERO_MASK, payload]);
}

export interface Conn {
  hello: JsonObject;
  protocol: string | null;
  controls: JsonObject[];
  say: (message: JsonObject) => void;
  next: (members: readonly string[], ms: number) => Promise<JsonObject | null>;
  ended: () => boolean;
  end: (ms: number) => Promise<boolean>;
  leave: (ms?: number) => Promise<boolean>;
  destroy: () => void;
}
const conns = new Set<Conn>();
export function useConns(): void {
  afterEach(() => { for (const c of [...conns]) c.destroy(); });
}
export async function connect(host: string, ca: string, ask: string | null): Promise<Conn> {
  const [name, port] = host.split(':');
  const socket = tlsConnect({ host: name!, port: Number(port), ca: readFileSync(ca), ALPNProtocols: ['http/1.1'] });
  const controls: JsonObject[] = [];
  let taken = 0;
  let over = false;
  let buffered: Buffer = Buffer.alloc(0);
  let upgraded = false;
  let protocol: string | null = null;
  let parts: Buffer[] = [];
  let partsOpcode = 0;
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
      const fin = (buffered[0]! & 0x80) !== 0;
      const opcode = buffered[0]! & 0x0f;
      const payload = Buffer.from(buffered.subarray(at, at + n));
      buffered = buffered.subarray(at + n);
      if (opcode >= 8) continue;
      if (opcode !== 0) partsOpcode = opcode;
      parts.push(payload);
      if (!fin) continue;
      const whole = parts.length === 1 ? parts[0]! : Buffer.concat(parts);
      parts = [];
      if (partsOpcode !== 1) continue;
      let v: JsonValue = null;
      try { v = JSON.parse(whole.toString('utf8')) as JsonValue; } catch { v = null; }
      if (isObject(v)) controls.push(v);
    }
  };
  const opened = new Promise<void>((done, fail) => {
    socket.once('error', (e) => fail(Error(`no connection to the relay at ${host}: ${e.message}`)));
    socket.once('close', () => fail(Error(`${host} closed the connection before it answered the WebSocket upgrade`)));
    socket.once('secureConnect', () => {
      const asked = ask ? `Sec-WebSocket-Protocol: ${ask}\r\n` : '';
      socket.write(`GET / HTTP/1.1\r\nHost: ${host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ZGVlcC01ODcxLWNsaWVudA==\r\nSec-WebSocket-Version: 13\r\n${asked}\r\n`);
    });
    socket.on('data', (d: Buffer) => {
      buffered = buffered.length ? Buffer.concat([buffered, d]) : d;
      if (!upgraded) {
        const end = buffered.indexOf('\r\n\r\n');
        if (end < 0) return;
        const lines = buffered.subarray(0, end).toString('latin1').split('\r\n');
        if (!/ 101 /.test(lines[0] ?? '')) { fail(Error(`${host} answered the WebSocket upgrade with "${lines[0] ?? ''}"`)); return; }
        const line = lines.find((l) => /^sec-websocket-protocol:/i.test(l));
        protocol = line ? line.slice(line.indexOf(':') + 1).trim() : null;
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
  const waitUntil = async <T>(find: () => T | undefined, ms: number): Promise<T | null> => {
    const until = performance.now() + ms;
    for (;;) {
      const v = find();
      if (v !== undefined) return v;
      const left = until - performance.now();
      if (over || left <= 0) return null;
      await within(arrival(), left);
    }
  };
  const self: Conn = {
    hello: {}, protocol: null, controls,
    say: (m) => { if (!over) socket.write(wsFrame(1, Buffer.from(JSON.stringify(m)))); },
    next: (members, ms) => waitUntil(() => {
      const at = controls.findIndex((c, i) => i >= taken && members.some((m) => m in c));
      if (at < 0) return undefined;
      taken = at + 1;
      return controls[at];
    }, ms),
    ended: () => over,
    end: async (ms) => (await waitUntil(() => (over ? true : undefined), ms)) === true || over,
    leave: async (ms = 30_000) => { if (!over) socket.write(wsFrame(8, Buffer.alloc(0))); return self.end(ms); },
    destroy: () => { conns.delete(self); socket.destroy(); },
  };
  conns.add(self);
  const up = await within(opened, 60_000);
  if (up === LATE) { self.destroy(); throw Error(`${host} answered no WebSocket upgrade within 60 s`); }
  self.protocol = protocol;
  const hello = await self.next(['hello'], 60_000);
  self.hello = isObject(hello?.['hello']) ? hello['hello'] : {};
  return self;
}

async function find(c: Conn, card: string): Promise<JsonObject | null> {
  c.say({ find: { card } });
  return c.next(['found', 'refused', 'closed'], 30_000);
}
function foundOf(answer: JsonObject | null): { match: string; seat: number } | null {
  const f = answer?.['found'];
  return isObject(f) && typeof f['match'] === 'string' && typeof f['seat'] === 'number' ? { match: f['match'], seat: f['seat'] } : null;
}
export async function seatByFind(c: Conn, card: string, players: number, min: number): Promise<{ match: string; seat: number; joined: JsonObject | null } | null> {
  const got = foundOf(await find(c, card));
  if (!got) return null;
  c.say({ join: { match: got.match, players, min, open: got.seat === 0 } });
  return { ...got, joined: await c.next(['joined', 'refused'], 30_000) };
}

export async function otherCardFailures(host: string, ca: string, what: string): Promise<{ match: string | null; failures: string[] }> {
  const [x, y] = [randomCard(), randomCard()];
  const opener = await connect(host, ca, SUBPROTOCOL.three);
  const room = await seatByFind(opener, x, 2, 2);
  if (!room || room.seat !== 0 || !isObject(room.joined?.['joined'])) return { match: null, failures: [`${what}: the first find of a card was answered ${show(opener.controls.slice(1), 400)}, not seat 0 of a new room it then joined`] };
  const f: string[] = [];
  const other = await connect(host, ca, SUBPROTOCOL.three);
  const got = foundOf(await find(other, y));
  if (!got) f.push(`${what}: a find for another card was answered ${show(other.controls.slice(1), 300)}, not found`);
  else {
    if (got.match === room.match) f.push(`${what}: a find for another card landed in match ${room.match}, the open room of card ${x.slice(0, 12)}…, at seat ${got.seat}`);
    if (got.seat !== 0) f.push(`${what}: a find for another card holds seat ${got.seat}, not seat 0 of a room of its own`);
  }
  const same = await connect(host, ca, SUBPROTOCOL.three);
  const back = foundOf(await find(same, x));
  if (!back || back.match !== room.match || back.seat !== 1) f.push(`${what}: a find for the first card was answered ${show(same.controls.slice(1), 300)}, not seat 1 of its open room ${room.match}`);
  for (const c of [opener, other, same]) c.destroy();
  return { match: room.match, failures: f };
}
export async function roomsOpenedAndClosed(host: string, ca: string, what: string): Promise<{ rooms: { match: string; card: string }[]; failures: string[] }> {
  const rooms: { match: string; card: string }[] = [];
  const f: string[] = [];
  for (let at = 0; at < ROOMS; at += 50) {
    const wave = await Promise.all(Array.from({ length: Math.min(50, ROOMS - at) }, async () => {
      const c = await connect(host, ca, SUBPROTOCOL.three);
      const card = randomCard();
      const r = await seatByFind(c, card, 2, 2);
      const ok = r !== null && r.seat === 0 && isObject(r.joined?.['joined']);
      const left = await c.leave();
      c.destroy();
      return { ok, left, card, match: r?.match ?? null, said: c.controls.slice(1) };
    }));
    for (const w of wave) {
      if (!w.ok || w.match === null) { f.push(`${what}: a room's find and join were answered ${show(w.said, 300)}, not seat 0 and joined`); continue; }
      if (!w.left) f.push(`${what}: room ${w.match}'s one connection did not close when it left`);
      rooms.push({ match: w.match, card: w.card });
    }
    if (f.length) return { rooms, failures: f };
  }
  return { rooms, failures: f };
}
export async function listedRoomsFailures(host: string, ca: string, rooms: readonly { match: string; card: string }[], what: string): Promise<string[]> {
  const f: string[] = [];
  let listed = 0;
  let example = '';
  for (let at = 0; at < rooms.length; at += 100) {
    const c = await connect(host, ca, SUBPROTOCOL.three);
    for (const r of rooms.slice(at, at + 100)) {
      c.say({ join: { match: r.match, players: 2, min: 2, open: false } });
      const answer = await c.next(['joined', 'refused'], 30_000);
      if (answer?.['refused'] !== 'unknown') { listed += 1; example ||= `a join to ${r.match} was answered ${show(answer, 120)}`; if (answer && 'joined' in answer) break; }
    }
    c.destroy();
  }
  if (listed) f.push(`${what}: ${listed} of ${rooms.length} closed rooms are still listed: ${example}, not refused unknown`);
  const ids = new Set(rooms.map((r) => r.match));
  let refound = 0;
  let sample = '';
  for (let at = 0; at < rooms.length; at += 50) {
    const wave = await Promise.all(rooms.slice(at, at + 50).map(async (r) => {
      const c = await connect(host, ca, SUBPROTOCOL.three);
      const got = foundOf(await find(c, r.card));
      c.destroy();
      return got;
    }));
    for (const got of wave) if (!got || got.seat !== 0 || ids.has(got.match)) { refound += 1; sample ||= got ? `seat ${got.seat} in match ${got.match}` : 'no found'; }
  }
  if (refound) f.push(`${what}: ${refound} of ${rooms.length} finds for the closed rooms' cards were answered ${sample}, not seat 0 in a match ID none of the closed rooms had`);
  return f;
}

export function relayHelloFailures(c: Conn, want: { protocol: string; digest: string | undefined; subprotocol: string | null }, what: string): string[] {
  const f: string[] = [];
  if (c.hello['protocol'] !== want.protocol) f.push(`${what}: the hello names protocol ${show(c.hello['protocol'])}, not ${want.protocol}`);
  if (typeof want.digest !== 'string' || c.hello['digest'] !== want.digest) f.push(`${what}: the hello names digest ${show(c.hello['digest'])}, not ${String(want.digest)} (packages/contracts/digests.json)`);
  if (c.protocol !== want.subprotocol) f.push(`${what}: the upgrade answered the subprotocol ${String(c.protocol)}, not ${String(want.subprotocol)}`);
  return f;
}

export type { Run };
