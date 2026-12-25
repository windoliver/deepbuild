import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const USAGE = `node benchmarks/net-loss.mjs [--show <deep-show>] [--seeds <n>]: #5761's readings, one JSON line
  Four copies of the gallery's arena play 3,600 steps at net@1's default window and delay, over 40 ms round trips that
  lose 3% of messages, on relay-datagram@1's datagrams and on the relay's WebSocket: the p95 rollback depth of all four
  and each one's own, the share of the WebSocket's that datagrams take off, whether every copy's full-state hashes
  agree, and whether its merged input track, replayed alone, gives them again. --seeds reads that many loss seeds, 1 by
  default.`;
const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const seeds = Number(flag('--seeds') ?? 1);
if (args.length % 2 || args.some((a, i) => i % 2 === 0 && !['--show', '--seeds'].includes(a)) || !(Number.isInteger(seeds) && seeds > 0)) {
  process.stderr.write(`${USAGE}\n`);
  process.exit(2);
}
const DOC = '01JB5761000000000000000001';
const PLAYERS = 4;
const STEPS = 3_600;
const HASH_EVERY = 60;
const ONE_WAY_MS = 20;
const LOSS = 0.03;
const TRANSPORTS = ['datagram', 'websocket'];
const dir = mkdtempSync(join(tmpdir(), 'deep-bench-5761-'));
const gallery = join(root, 'crates', 'deep-show', 'gallery');

function built() {
  const made = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  if (made.status !== 0) throw Error(`cargo build --bin deep-show exited ${made.status}`);
  return join(root, 'target', 'debug', 'deep-show');
}

function piece() {
  const document = { ...JSON.parse(readFileSync(join(gallery, 'net-arena.json'), 'utf8')), id: DOC };
  const { window, delay, ...rest } = document.items.match.params;
  document.items.match.params = { ...rest, hash_every: HASH_EVERY };
  const program = readFileSync(join(gallery, 'net-arena.wasm'));
  const sha = createHash('sha256').update(program).digest('hex');
  mkdirSync(join(dir, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(dir, sha.slice(0, 2), sha.slice(2)), program);
  return document;
}

function run(show, document, calls) {
  const peer = { pid: 3002, start: 3_000 };
  const scenario = {
    evidence: dir, sessions: { 'sess-5761': { thread: 'thread-5761', name: 'bench', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 }],
    panels: { main: { rect: [0, 0, 640, 360] } }, docs: { [DOC]: { panel: 'main' } },
    calls: [{ call: 'deep show', peer, doc: DOC, document, include: ['issues'] }, ...calls],
  };
  const answer = spawnSync(show, ['run'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (answer.status !== 0) throw Error(`deep-show run exited ${answer.status}: ${answer.stderr.slice(-2000)}`);
  const { replies } = JSON.parse(answer.stdout);
  if (replies[0]?.outcome !== 'presented') throw Error(`the arena wasn't presented: ${JSON.stringify(replies[0]).slice(0, 2000)}`);
  return replies.slice(1);
}

const plays = Object.fromEntries(Array.from({ length: PLAYERS }, (_, seat) => [String(seat + 1), Array.from({ length: Math.floor(STEPS / 15) }, (_, k) => ({ step: k * 15 + seat * 3, control: `move${seat + 1}`, value: ((k * 7 + seat) % 3) - 1 }))]));
const match = (transport, seed) => ({
  call: 'match', doc: DOC, steps: STEPS, plays, check: 'net.feel',
  feel: { players: PLAYERS, seed, items: [], bounds: {}, profile: { latency: Array(PLAYERS).fill(ONE_WAY_MS), jitter: 0, loss: { rate: LOSS, seed }, transport } },
});
const p95 = (depths) => [...depths].sort((a, b) => a - b)[Math.ceil(depths.length * 0.95) - 1] ?? 0;
const depths = (copy) => copy.rolled_back.map(({ from, to }) => from - to + 1);
const fullState = (hashes) => JSON.stringify(hashes.map(({ step, hash }) => [step, hash]));

function reading(show, document, seed) {
  const matches = run(show, document, TRANSPORTS.map((transport) => match(transport, seed)));
  const played = matches.map((reply, i) => {
    if (!reply.copies) throw Error(`the ${TRANSPORTS[i]} match was refused: ${JSON.stringify(reply).slice(0, 2000)}`);
    const [first] = reply.copies;
    return { reply, first, agree: reply.copies.every((c) => c.ran === STEPS && fullState(c.hashes) === fullState(first.hashes)) };
  });
  const replays = run(show, document, played.map(({ first }) => ({ call: 'replay', doc: DOC, track: first.record.track, steps: STEPS, hash_every: HASH_EVERY })));
  const [datagram, websocket] = played.map(({ reply, first, agree }, i) => ({
    p95: p95(reply.copies.flatMap(depths)),
    copies: reply.check.readings.map((r) => ({ copy: r.copy, ...r.depth, stall_ms_per_min: Math.round(r.stall_ms_per_min) })),
    lost: reply.relay.dropped, carried: reply.relay.frames, copies_agree: agree,
    replays: replays[i].hashes.length > 0 && fullState(replays[i].hashes.slice(0, first.hashes.length)) === fullState(first.hashes),
    hashes: first.hashes.length, state: first.hashes.at(-1)?.hash,
  }));
  return { seed, datagram, websocket, cut: Math.round((1 - datagram.p95 / websocket.p95) * 1000) / 1000, same_state: datagram.state === websocket.state };
}

try {
  const show = flag('--show') ?? built();
  const document = piece();
  const readings = Array.from({ length: seeds }, (_, i) => reading(show, document, i + 1));
  process.stdout.write(`${JSON.stringify({ players: PLAYERS, steps: STEPS, round_trip_ms: 2 * ONE_WAY_MS, loss: LOSS, readings, machine: cpus()[0].model, load: Math.round(loadavg()[0] * 100) / 100 })}\n`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
