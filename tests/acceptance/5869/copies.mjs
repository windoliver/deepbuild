import { randomBytes } from 'node:crypto';
import { connect, createSecureContext } from 'node:tls';

const SEATS = 8;
const HEADER = 27;
const BIN_MS = 0.05;
const BINS = 40_000;
const ANSWER_MS = 60_000;
const SETTLE_MS = 20_000;

const matches = [];
const copies = [];
const closed = [];
const crossed = { count: 0, first: null };
const disordered = { count: 0, first: null };
let leaving = false;
let playing = null;

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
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
  const { match } = copy;
  const at = step * SEATS + player;
  if (!match.sentAt || ++match.arrivals[at] !== SEATS - 1) return;
  const bin = Math.min(BINS - 1, Math.max(0, Math.floor((performance.now() - match.sentAt[at]) / BIN_MS)));
  playing.forwardBins[bin] += 1;
}

function told(copy, text) {
  const message = JSON.parse(text);
  copy.controls.push(message);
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
  const until = performance.now() + ANSWER_MS;
  for (;;) {
    const found = copy.controls.find((c) => member in c);
    if (found) return found[member];
    if (copy.over) throw Error(`the relay closed a connection before it sent ${member}; it had sent ${JSON.stringify(copy.controls.map((c) => Object.keys(c)[0]))}`);
    if (performance.now() > until) throw Error(`the relay sent no ${member} within ${ANSWER_MS / 1000} s`);
    await Promise.race([new Promise((done) => { copy.wake = done; }), sleep(1_000)]);
  }
}

async function dial(copy, port, secureContext) {
  for (;;) {
    const socket = connect({ host: '127.0.0.1', port, secureContext });
    const error = await new Promise((done) => { socket.once('secureConnect', () => done(null)); socket.once('error', done); socket.once('close', () => done(Error('closed before the TLS handshake ended'))); });
    if (error?.code === 'EADDRNOTAVAIL') { await sleep(1_000); continue; }
    if (error) throw error;
    socket.setNoDelay(true);
    socket.on('error', () => undefined);
    socket.on('data', (data) => read(copy, data));
    socket.on('close', () => {
      copy.over = true;
      copy.wake();
      if (!leaving) closed.push({ match: copy.match.id, seat: copy.seat, received: copy.received });
    });
    copy.socket = socket;
    socket.write(`GET / HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
    return;
  }
}

async function sit(match, port, secureContext) {
  const copy = { match, seat: -1, next: new Uint32Array(SEATS), received: 0, controls: [], rest: Buffer.alloc(0), upgraded: false, over: false, wake: () => undefined, socket: null };
  await dial(copy, port, secureContext);
  await control(copy, 'hello');
  copy.socket.write(clientFrame(1, Buffer.from(JSON.stringify({ join: { match: match.id, players: SEATS, open: match.copies.length === 0 } }))));
  copy.seat = (await control(copy, 'joined')).player;
  match.copies.push(copy);
  copies.push(copy);
}

async function open({ port, ca, count, seats, atOnce }) {
  const secureContext = createSecureContext({ ca });
  const opening = Array.from({ length: count }, () => { const bytes = randomBytes(16); return { id: bytes.toString('hex'), bytes, copies: [], sentAt: null, arrivals: null }; });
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

async function play({ steps, perSecond, template, phase, phases }) {
  const stepMs = 1000 / perSecond;
  playing = { forwardBins: new Uint32Array(BINS) };
  for (const match of matches) {
    match.sentAt = new Float64Array(steps * SEATS);
    match.arrivals = new Uint8Array(steps * SEATS);
    for (const copy of match.copies) {
      copy.frame = Buffer.from(template, 'hex');
      match.bytes.copy(copy.frame, 0);
      copy.frame[16] = copy.seat;
    }
  }
  const start = performance.now() + 100;
  const due = matches.map((_, i) => ({ step: 0, from: start + (((phase + i * (phases / matches.length)) % phases) / phases) * stepMs }));
  let sent = 0;
  await new Promise((done) => {
    const timer = setInterval(() => {
      const now = performance.now();
      let left = 0;
      matches.forEach((match, i) => {
        const turn = due[i];
        for (; turn.step < steps && now >= turn.from + turn.step * stepMs; turn.step += 1) {
          for (const copy of match.copies) {
            if (copy.over) continue;
            copy.frame.writeUInt32LE(turn.step, 21);
            match.sentAt[turn.step * SEATS + copy.seat] = performance.now();
            copy.socket.write(clientFrame(2, copy.frame));
            sent += 1;
          }
        }
        left += steps - turn.step;
      });
      if (left === 0) { clearInterval(timer); done(); }
    }, 1);
  });
  const total = () => copies.reduce((sum, c) => sum + c.received, 0);
  const wanted = steps * copies.length * (SEATS - 1);
  let last = total();
  for (let quiet = performance.now(); last < wanted && performance.now() - quiet < SETTLE_MS;) {
    await sleep(50);
    if (total() !== last) { last = total(); quiet = performance.now(); }
  }
  const missing = matches.flatMap((m) => m.copies.flatMap((c) => m.copies.filter((p) => p !== c && c.next[p.seat] < steps).map((p) => ({ match: m.id, player: p.seat, seat: c.seat, reached: c.next[p.seat] }))));
  return { sent, received: total(), missing: missing.length, firstMissing: missing[0] ?? null, forwardBins: [...playing.forwardBins.entries()].filter(([, n]) => n > 0).map(([bin, n]) => [Number(((bin + 1) * BIN_MS).toFixed(2)), n]) };
}

const state = () => ({ open: copies.filter((c) => !c.over).length, closed: closed.length, firstClosed: closed[0] ?? null, told: copies.flatMap((c) => c.controls.filter((m) => 'closed' in m)).slice(0, 5), crossed, disordered });

async function leave() {
  leaving = true;
  for (const copy of copies) copy.socket.end();
  const until = performance.now() + ANSWER_MS;
  while (copies.some((c) => !c.over) && performance.now() < until) await sleep(20);
  for (const copy of copies) copy.socket.destroy();
  return { left: copies.length };
}

const verbs = { open, play, state, leave };
process.on('message', ({ verb, ...ask }) => {
  Promise.resolve().then(() => verbs[verb](ask)).then((reply) => process.send({ reply }), (error) => process.send({ error: String(error?.message ?? error) }));
});
process.on('disconnect', () => process.exit(0));
