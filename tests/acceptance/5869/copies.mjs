import { randomBytes } from 'node:crypto';
import { connect, createSecureContext } from 'node:tls';

const SEATS = 8;
const HEADER = 27;
const BIN_MS = 0.05;
const BINS = 40_000;

const matches = [];
const copies = [];
const closed = [];
const crossed = { count: 0, first: null };
const disordered = { count: 0, first: null };
let leaving = false;
let playing = null;

const clock = () => performance.timeOrigin + performance.now();

function clientFrame(opcode, payload) {
  const n = payload.length;
  const head = n < 126 ? Buffer.from([0x80 | opcode, 0x80 | n]) : Buffer.from([0x80 | opcode, 0x80 | 126, n >> 8, n & 0xff]);
  return Buffer.concat([head, Buffer.alloc(4), payload]);
}

function arrived(copy, chunk, from) {
  const player = chunk[from + 16];
  const step = chunk.readUInt32LE(from + 21);
  if (copy.match.bytes.compare(chunk, from, from + 16) !== 0) {
    crossed.count += 1;
    crossed.first ??= { at: clock(), match: chunk.toString('hex', from, from + 16), player, step, reached: copy.match.id, seat: copy.seat };
    return;
  }
  copy.received += 1;
  if (step !== copy.next[player]) {
    disordered.count += 1;
    disordered.first ??= { match: copy.match.id, player, step, wanted: copy.next[player], seat: copy.seat };
  }
  copy.next[player] = step + 1;
  const waited = playing?.waited;
  if (waited && waited.copy.match === copy.match && waited.copy.seat === player && waited.step === step && ++waited.arrivals === SEATS - 1) playing.landed();
}

function told(copy, text) {
  copy.controls.push(JSON.parse(text));
  copy.wake();
}

function read(copy, data) {
  let chunk = copy.rest.length ? Buffer.concat([copy.rest, data]) : data;
  if (!copy.upgraded) {
    const end = chunk.indexOf('\r\n\r\n');
    if (end < 0) { copy.rest = chunk; return; }
    copy.upgraded = true;
    chunk = chunk.subarray(end + 4);
  }
  let at = 0;
  for (;;) {
    if (chunk.length - at < 2) break;
    let n = chunk[at + 1] & 0x7f;
    let from = at + 2;
    if (n === 126) { if (chunk.length - at < 4) break; n = chunk.readUInt16BE(at + 2); from = at + 4; }
    if (chunk.length < from + n) break;
    const opcode = chunk[at] & 0x0f;
    if (opcode === 2 && n >= HEADER) arrived(copy, chunk, from);
    if (opcode === 1) told(copy, chunk.toString('utf8', from, from + n));
    at = from + n;
  }
  copy.rest = chunk.subarray(at);
}

async function control(copy, member) {
  for (;;) {
    const found = copy.controls.find((c) => member in c);
    if (found) return found[member];
    if (copy.over) throw Error(`the relay closed a connection before it sent ${member}; it had sent ${JSON.stringify(copy.controls.map((c) => Object.keys(c)[0]))}`);
    await new Promise((done) => { copy.wake = done; });
  }
}

async function dial(copy, port, secureContext) {
  const socket = connect({ host: '127.0.0.1', port, secureContext });
  const error = await new Promise((done) => { socket.once('secureConnect', () => done(null)); socket.once('error', done); socket.once('close', () => done(Error('closed before the TLS handshake ended'))); });
  if (error) throw error;
  socket.setNoDelay(true);
  socket.on('error', () => undefined);
  socket.on('data', (data) => read(copy, data));
  copy.closed = new Promise((done) => socket.once('close', done));
  socket.on('close', () => {
    copy.over = true;
    copy.wake();
    if (leaving) return;
    closed.push({ match: copy.match.id, seat: copy.seat, received: copy.received });
    playing?.stop();
  });
  copy.socket = socket;
  socket.write(`GET / HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
}

async function sit(match, port, secureContext) {
  const copy = { match, seat: -1, next: new Uint32Array(SEATS), received: 0, controls: [], rest: Buffer.alloc(0), upgraded: false, over: false, wake: () => undefined, socket: null, closed: null };
  await dial(copy, port, secureContext);
  await control(copy, 'hello');
  copy.socket.write(clientFrame(1, Buffer.from(JSON.stringify({ join: { match: match.id, players: SEATS, open: match.copies.length === 0 } }))));
  copy.seat = (await control(copy, 'joined')).player;
  match.copies.push(copy);
  copies.push(copy);
}

async function open({ port, ca, count, seats, atOnce }) {
  const secureContext = createSecureContext({ ca });
  const opening = Array.from({ length: count }, () => { const bytes = randomBytes(16); return { id: bytes.toString('hex'), bytes, copies: [] }; });
  matches.push(...opening);
  const queue = [...opening];
  await Promise.all(Array.from({ length: atOnce }, async () => {
    for (let match = queue.shift(); match; match = queue.shift()) {
      await sit(match, port, secureContext);
      await Promise.all(Array.from({ length: seats - 1 }, () => sit(match, port, secureContext)));
      if (seats === SEATS) await Promise.all(match.copies.map((c) => control(c, 'start')));
    }
  }));
  return { opened: copies.length };
}

function play({ seconds, template }) {
  const ring = matches.flatMap((m) => [...m.copies].sort((a, b) => a.seat - b.seat));
  for (const copy of ring) {
    copy.frame = Buffer.from(template, 'hex');
    copy.match.bytes.copy(copy.frame, 0);
    copy.frame[16] = copy.seat;
  }
  const forwardBins = new Uint32Array(BINS);
  const until = performance.now() + seconds * 1000;
  let step = 0;
  let at = 0;
  let sent = 0;
  return new Promise((done) => {
    const finish = () => {
      playing = null;
      const missing = matches.flatMap((m) => m.copies.flatMap((c) => m.copies.filter((p) => p !== c && c.next[p.seat] < step).map((p) => ({ match: m.id, player: p.seat, seat: c.seat, reached: c.next[p.seat] }))));
      done({ steps: step, sent, received: copies.reduce((sum, c) => sum + c.received, 0), missing: missing.length, firstMissing: missing[0] ?? null, forwardBins: [...forwardBins.entries()].filter(([, n]) => n > 0).map(([bin, n]) => [Number(((bin + 1) * BIN_MS).toFixed(2)), n]) });
    };
    const send = () => {
      const copy = ring[at];
      copy.frame.writeUInt32LE(step, 21);
      playing.waited = { copy, step, arrivals: 0, sentAt: performance.now() };
      copy.socket.write(clientFrame(2, copy.frame));
      sent += 1;
    };
    playing = {
      waited: null,
      landed: () => {
        const bin = Math.min(BINS - 1, Math.floor((performance.now() - playing.waited.sentAt) / BIN_MS));
        forwardBins[bin] += 1;
        at += 1;
        if (at === ring.length) {
          at = 0;
          step += 1;
          if (performance.now() >= until) { finish(); return; }
        }
        send();
      },
      stop: finish,
    };
    send();
  });
}

const state = () => ({ open: copies.filter((c) => !c.over).length, closed: closed.length, firstClosed: closed[0] ?? null, told: copies.flatMap((c) => c.controls.filter((m) => 'closed' in m)).slice(0, 5), crossed, disordered });

async function leave() {
  leaving = true;
  for (const copy of copies) if (!copy.over) copy.socket.write(clientFrame(8, Buffer.alloc(0)));
  await Promise.all(copies.map((c) => c.closed));
  return { left: copies.length };
}

const verbs = { open, play, state, leave };
process.on('message', ({ verb, ...ask }) => {
  Promise.resolve().then(() => verbs[verb](ask)).then((reply) => process.send({ reply }), (error) => process.send({ error: String(error?.message ?? error) }));
});
process.on('disconnect', () => process.exit(0));
