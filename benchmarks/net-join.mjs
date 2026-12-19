import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { connect } from 'node:tls';
import { fileURLToPath } from 'node:url';
import { startReading, unread } from './process-reader.mjs';

const USAGE = `node benchmarks/net-join.mjs <refusal | overlay | limits>: #281's readings (#281.df2c2353), one JSON line each
  refusal   the round trip of a join the shipped relay refuses unknown, the median of 21, in ms
  overlay   the eight-copy match in process with each copy's overlay read every second: ms a frame, the match's
            highest frames a second and largest frame beside the limits' defaults
  limits    eight connections' frames through the shipped relay under its limits: the relay's CPU time a frame
node benchmarks/net-join.mjs load <0 | 896 | 8064 | ceiling> [--relay <release deep-relay>]: #5869's readings, one JSON line each
  0, 896, 8064  16 matches of eight at 60 frames a second a copy, with that many other connections waiting
  ceiling       matches of eight added until the p99 forward time passes 5 ms or a connection is closed`;
const root = fileURLToPath(new URL('../', import.meta.url));
const [mode, load, relayFlag, givenRelay] = process.argv.slice(2);
if (!(mode === 'load' ? ['0', '896', '8064', 'ceiling'].includes(load) && [undefined, '--relay'].includes(relayFlag) : ['refusal', 'overlay', 'limits'].includes(mode))) {
  process.stderr.write(`${USAGE}\n`);
  process.exit(2);
}
const DEFAULTS = { frames_per_s: 240, frame_bytes: 65_536 };
const dir = mkdtempSync(join(tmpdir(), 'deep-bench-281-'));
const at = (name) => join(dir, name);
const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];

function build(bin, crate = bin) {
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', crate, '--bin', bin], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  if (built.status !== 0) throw Error(`cargo build --release --bin ${bin} exited ${built.status}`);
  return join(root, 'target', 'release', bin);
}

function certificate() {
  writeFileSync(at('ca.cnf'), '[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = deep bench 281 throwaway authority\n[ca]\nbasicConstraints = critical,CA:TRUE\nkeyUsage = critical,keyCertSign,cRLSign\nsubjectKeyIdentifier = hash\n');
  writeFileSync(at('relay.cnf'), '[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = 127.0.0.1\n');
  writeFileSync(at('relay.ext'), 'subjectAltName = IP:127.0.0.1\nbasicConstraints = critical,CA:FALSE\nkeyUsage = critical,digitalSignature\nextendedKeyUsage = serverAuth\nauthorityKeyIdentifier = keyid\n');
  for (const step of [
    ['ecparam', '-name', 'prime256v1', '-param_enc', 'named_curve', '-out', at('p256.pem')],
    ['req', '-x509', '-new', '-newkey', `ec:${at('p256.pem')}`, '-nodes', '-keyout', at('ca.key'), '-out', at('ca.pem'), '-days', '1', '-config', at('ca.cnf'), '-extensions', 'ca'],
    ['req', '-new', '-newkey', `ec:${at('p256.pem')}`, '-nodes', '-keyout', at('relay.key'), '-out', at('relay.csr'), '-config', at('relay.cnf')],
    ['x509', '-req', '-in', at('relay.csr'), '-CA', at('ca.pem'), '-CAkey', at('ca.key'), '-set_serial', '1', '-out', at('relay.pem'), '-days', '1', '-sha256', '-extfile', at('relay.ext')],
  ]) {
    const r = spawnSync('openssl', step, { cwd: dir, encoding: 'utf8' });
    if (r.status !== 0) throw Error(`openssl ${step[0]} failed: ${r.error?.message ?? r.stderr}`);
  }
}

function startRelay(bin, more = []) {
  const child = spawn(bin, ['--listen', '127.0.0.1:0', '--cert', at('relay.pem'), '--key', at('relay.key'), ...more], { stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (text) => { said += text; });
  return new Promise((done, fail) => {
    child.once('close', (code) => fail(Error(`deep-relay exited ${code} before listening: ${said.trim()}`)));
    child.stdout.setEncoding('utf8').once('data', (line) => {
      const { listening, profile } = JSON.parse(line.split('\n')[0]);
      done({ child, port: Number(listening.split(':')[1]), profile });
    });
  });
}

function webSocketFrame(opcode, payload) {
  const n = payload.length;
  const head = n < 126 ? Buffer.from([0x80 | opcode, 0x80 | n]) : Buffer.from([0x80 | opcode, 0x80 | 126, n >> 8, n & 0xff]);
  return Buffer.concat([head, Buffer.alloc(4), payload]);
}

function client(port) {
  const socket = connect({ host: '127.0.0.1', port, ca: readFileSync(at('ca.pem')) });
  const c = { socket, texts: [], frames: 0, waiting: [] };
  let buffered = Buffer.alloc(0);
  let upgraded = false;
  const told = () => { for (const w of c.waiting.splice(0)) w(); };
  socket.once('secureConnect', () => socket.write(`GET / HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`));
  socket.on('data', (d) => {
    buffered = Buffer.concat([buffered, d]);
    if (!upgraded) {
      const end = buffered.indexOf('\r\n\r\n');
      if (end < 0) return;
      upgraded = true;
      buffered = buffered.subarray(end + 4);
    }
    for (;;) {
      if (buffered.length < 2) break;
      let n = buffered[1] & 0x7f;
      let from = 2;
      if (n === 126) { if (buffered.length < 4) break; n = buffered.readUInt16BE(2); from = 4; }
      if (buffered.length < from + n) break;
      const opcode = buffered[0] & 0x0f;
      if (opcode === 1) c.texts.push(JSON.parse(buffered.subarray(from, from + n).toString()));
      if (opcode === 2) c.frames += 1;
      buffered = buffered.subarray(from + n);
    }
    told();
  });
  socket.on('close', told);
  socket.on('error', told);
  c.until = async (found) => { while (!found()) { if (socket.destroyed) throw Error('the relay closed a benchmark connection'); await new Promise((done) => c.waiting.push(done)); } };
  c.say = (message) => socket.write(webSocketFrame(1, Buffer.from(JSON.stringify(message))));
  c.send = (frame) => socket.write(webSocketFrame(2, frame));
  return c;
}
const fresh = () => randomBytes(16).toString('hex');
const relayCpuMs = (pid) => {
  const [minutes, seconds] = spawnSync('ps', ['-o', 'time=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim().split(':');
  return (Number(minutes) * 60 + Number(seconds)) * 1000;
};

async function refusal() {
  certificate();
  const { child, port } = await startRelay(build('deep-relay'));
  try {
    const trips = [];
    for (let i = 0; i < 21; i++) {
      const c = client(port);
      await c.until(() => c.texts.some((t) => t.hello));
      const from = performance.now();
      c.say({ join: { match: fresh(), players: 2, open: false } });
      await c.until(() => c.texts.some((t) => t.refused));
      trips.push(performance.now() - from);
      if (c.texts.find((t) => t.refused).refused !== 'unknown') throw Error(`the relay answered ${JSON.stringify(c.texts)}, not refused unknown`);
      c.socket.destroy();
    }
    return { refusal_round_trip_ms: Math.round(median(trips) * 100) / 100, joins: trips.length };
  } finally {
    child.kill('SIGTERM');
  }
}

async function limits() {
  certificate();
  const { child, port } = await startRelay(build('deep-relay'));
  try {
    const match = fresh();
    const copies = [];
    for (let seat = 0; seat < 8; seat++) {
      const c = client(port);
      await c.until(() => c.texts.some((t) => t.hello));
      c.say({ join: { match, players: 8, open: seat === 0 } });
      await c.until(() => c.texts.some((t) => t.joined));
      copies.push(c);
    }
    await Promise.all(copies.map((c) => c.until(() => c.texts.some((t) => t.start))));
    const frame = (seat, step) => { const f = Buffer.alloc(77); Buffer.from(match, 'hex').copy(f, 0); f[16] = seat; f.writeUInt32LE(step, 21); return f; };
    const [steps, perSecond] = [600, 200];
    const before = relayCpuMs(child.pid);
    const started = performance.now();
    for (let step = 0; step < steps; step++) {
      copies.forEach((c, seat) => c.send(frame(seat, step)));
      const due = started + ((step + 1) * 1000) / perSecond;
      while (performance.now() < due) await new Promise((done) => setImmediate(done));
    }
    await Promise.all(copies.map((c) => c.until(() => c.frames >= steps * 7)));
    const cpu = relayCpuMs(child.pid) - before;
    const closed = copies.flatMap((c) => c.texts.filter((t) => t.closed));
    if (closed.length) throw Error(`the relay closed a copy of the eight-copy match: ${JSON.stringify(closed)}`);
    for (const c of copies) c.socket.destroy();
    const frames = steps * 8;
    return { frames, frames_per_s_each: perSecond, relay_cpu_ms: cpu, relay_cpu_us_per_frame: Math.round((cpu * 1000) / frames), limits: DEFAULTS };
  } finally {
    child.kill('SIGTERM');
  }
}

function overlay() {
  const DOC = '01JB281B000000000000000001';
  const gallery = join(root, 'crates', 'deep-show', 'gallery');
  const wasm = readFileSync(join(gallery, 'net-arena.wasm'));
  const sha = createHash('sha256').update(wasm).digest('hex');
  const document = { ...JSON.parse(readFileSync(join(gallery, 'net-arena.json'), 'utf8')), id: DOC };
  const steps = 600;
  const plays = Object.fromEntries(Array.from({ length: 8 }, (_, seat) => [String(seat + 1), Array.from({ length: Math.floor(steps / 30) }, (_, k) => ({ step: k * 30 + seat, control: `move${seat + 1}`, value: (k % 3) - 1 }))]));
  const show = build('deep-show');
  mkdirSync(at(sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(at(sha.slice(0, 2)), sha.slice(2)), wasm);
  const peer = { pid: 3002, start: 3_000 };
  const seconds = Math.floor(steps / (document.items.match.params.step_rate ?? 60));
  const renderBack = Array.from({ length: seconds }, (_, s) => Array.from({ length: 8 }, (_, p) => ({ player: p + 1, t: s + 1 }))).flat();
  const run = (calls) => {
    const scenario = {
      evidence: dir, sessions: { 'sess-281': { thread: 'thread-281', name: 'bench', process: { pid: 4100, start: 1_000 } } },
      processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 }],
      panels: { main: { rect: [0, 0, 640, 360] } }, docs: { [DOC]: { panel: 'main' } },
      calls: [{ call: 'deep show', peer, doc: DOC, document, include: ['issues'] }, ...calls],
    };
    const from = performance.now();
    const r = spawnSync(show, ['run'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024 });
    const ms = performance.now() - from;
    if (r.status !== 0) throw Error(`deep-show run exited ${r.status}: ${r.stderr.slice(-2000)}`);
    const answer = JSON.parse(r.stdout);
    if (answer.replies?.[0]?.outcome !== 'presented') throw Error(`the eight-seat fixture wasn't presented: ${JSON.stringify(answer.replies?.[0]).slice(0, 2000)}`);
    return { ms, reply: answer.replies[1] };
  };
  const match = { call: 'match', doc: DOC, steps, plays, relay: { seed: 281, latency: [0, 80, 20, 40, 10, 60, 30, 50], log: true } };
  const read = run([{ ...match, render_back: renderBack }]);
  const rows = read.reply.renders.filter((r) => Array.isArray(r.overlay)).length;
  const log = read.reply.relay.log;
  const sent = new Map();
  for (const r of log) sent.set(`${r.player}:${r.at}:${r.first}:${r.count}`, { player: r.player, second: Math.floor(r.at), bytes: r.bytes.length / 2 });
  const perSecond = new Map();
  for (const f of sent.values()) perSecond.set(`${f.player}:${f.second}`, (perSecond.get(`${f.player}:${f.second}`) ?? 0) + 1);
  return {
    frames: sent.size, overlays_read: rows, ms_per_frame: Math.round((read.ms / sent.size) * 1000) / 1000,
    highest_frames_per_s: Math.max(...perSecond.values()), largest_frame_bytes: Math.max(...[...sent.values()].map((f) => f.bytes)), limits: DEFAULTS,
  };
}

const SEATS = 8;
const PLAYING_MATCHES = 16;
const STEPS_PER_S = 60;
const ROUNDS = 5;
const CEILING_CONNECTIONS = 8_192;
const CEILING_FORWARD_MS = 5;
const CEILING_MATCHES_A_ROUND = 4;
const CEILING_TRIES = 5;
const p99 = (xs) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.99) - 1];
const rounded = (x) => (x === null ? null : Math.round(x * 100) / 100);

function copies(port) {
  const child = spawn(build('deep-relay-load', 'deep-relay'), [`https://127.0.0.1:${port}`, at('ca.pem')], { stdio: ['pipe', 'pipe', 'inherit'] });
  const answers = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const ask = async (what) => {
    child.stdin.write(`${what}\n`);
    const { value } = await answers.next();
    const answer = JSON.parse(value ?? '{"error":"the load driver stopped"}');
    if (answer.error) throw Error(answer.error);
    if (answer.fault && !answer.closed) throw Error(answer.fault);
    return answer;
  };
  return { child, ask };
}

async function underLoad() {
  certificate();
  const connections = load === 'ceiling' ? CEILING_CONNECTIONS : PLAYING_MATCHES * SEATS + Number(load);
  let relay;
  try {
    relay = await startRelay(relayFlag ? givenRelay : build('deep-relay'), ['--connections', String(connections)]);
  } catch (error) {
    if (/open-file limit/.test(error.message)) return { status: 'INCONCLUSIVE', reason: error.message };
    throw error;
  }
  const { child, port, profile } = relay;
  const machine = `${spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).stdout?.trim() || process.platform}, ${cpus()[0].model}`;
  const beside = () => ({ profile, machine, load: rounded(loadavg()[0]) });
  let driver;
  try {
    if (profile !== 'release') return { status: 'INVALID', profile, reason: `the relay is a ${profile} build, and a reading comes from a release build` };
    driver = copies(port);
    return { ...load === 'ceiling' ? await ceiling(driver) : await held(driver, child.pid, Number(load)), ...beside() };
  } finally {
    driver?.child.kill('SIGTERM');
    child.kill('SIGTERM');
  }
}

async function held({ ask }, pid, waiting) {
  const memory = () => startReading(pid).stop().processes[0];
  const before = memory().footprintBytes;
  if (waiting) await ask(`wait ${waiting}`);
  const peak = memory().peakFootprintBytes;
  await ask(`seat ${PLAYING_MATCHES}`);
  const cpu = [];
  const forward = [];
  for (let round = 0; round < ROUNDS; round++) {
    const span = startReading(pid);
    const played = await ask(`play ${STEPS_PER_S}`);
    const { cpuMs } = span.stop().total;
    cpu.push(cpuMs === null ? null : (cpuMs * 1000) / played.frames);
    forward.push(...played.forward_us);
  }
  const { closed } = await ask('close');
  const missing = unread({ 'CPU time': cpu, memory: [before, peak] });
  if (missing.status) return missing;
  return {
    waiting, playing: PLAYING_MATCHES * SEATS, frames: ROUNDS * STEPS_PER_S * PLAYING_MATCHES * SEATS, cpu_us_per_frame: rounded(median(cpu)), forward_ms: rounded(p99(forward) / 1000),
    memory_kib_per_waiting_connection: waiting ? rounded((peak - before) / 1024 / waiting) : null, closed,
  };
}

async function ceiling({ ask }) {
  await ask(`seat ${PLAYING_MATCHES}`);
  for (let matches = PLAYING_MATCHES; ; matches += CEILING_MATCHES_A_ROUND) {
    const tries = [];
    let closed = 0;
    while (!closed && tries.length < CEILING_TRIES && !tries.some((ms) => ms <= CEILING_FORWARD_MS)) {
      const played = await ask(`play ${STEPS_PER_S}`);
      closed = played.closed;
      tries.push(rounded(p99(played.forward_us) / 1000));
    }
    const forward_ms = Math.min(...tries);
    if (closed || forward_ms > CEILING_FORWARD_MS) return { matches, connections: matches * SEATS, forward_ms, closed, tries };
    await ask(`seat ${CEILING_MATCHES_A_ROUND}`);
  }
}

try {
  const reading = mode === 'load' ? await underLoad() : mode === 'refusal' ? await refusal() : mode === 'limits' ? await limits() : overlay();
  process.stdout.write(`${JSON.stringify(mode === 'load' ? reading : { criterion: '#281.df2c2353', mode, ...reading })}\n`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
