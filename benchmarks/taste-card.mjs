import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../scripts/benchmark.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TASK = 'taste-card-first-paint';
const DRIVE = join(ROOT, 'target', 'debug', 'deep-drive');
const FIRST_PAINT_MS = 50;
const IDLE_WINDOW_MS = 110;
const RUNS = 5;
const SIDE = 512;
const NOW = 1_800_000_000_000;
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const ulid = (ts, n) => {
  let time = '';
  for (let t = ts, i = 0; i < 10; i++, t = Math.floor(t / 32)) time = CROCKFORD[t % 32] + time;
  return time + String(n).padStart(16, '0');
};

function chunk(type, body) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

function picture(k) {
  const row = (rgb) => Buffer.concat([Buffer.from([0]), Buffer.concat(Array.from({ length: SIDE }, () => Buffer.from([...rgb, 255])))]);
  const [top, bottom] = [row([40 + k * 30, 90, 200 - k * 20]), row([200 - k * 25, 60 + k * 20, 90])];
  const header = Buffer.alloc(13);
  header.writeUInt32BE(SIDE, 0);
  header.writeUInt32BE(SIDE, 4);
  header[8] = 8;
  header[9] = 6;
  const raw = Buffer.concat(Array.from({ length: SIDE }, (_, y) => (y < SIDE / 2 ? top : bottom)));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function stored(home, bytes) {
  const hash = sha256(bytes);
  mkdirSync(join(home, '.deepbuild', 'evidence', hash.slice(0, 2)), { recursive: true });
  writeFileSync(join(home, '.deepbuild', 'evidence', hash.slice(0, 2), hash.slice(2)), bytes);
  return hash;
}

function world(home) {
  const session = ulid(NOW - 3_600_000, 1);
  const lines = [{ session_id: session, event: { v: 1, id: ulid(NOW - 3_600_000, 2), kind: 'session.start', writer: 'hook', actor: 'you', scope: 'you', data: { agent: 'claude-code', worktree: '~/src/shop', branch: 'main', thread: ulid(NOW - 3_600_000, 3) }, ts: NOW - 3_600_000, log_pos: 1 } }];
  const cards = Array.from({ length: RUNS + 1 }, (_, k) => {
    const sha = stored(home, picture(k));
    const manifest = stored(home, Buffer.from(JSON.stringify({ pictures: [{ sha256: sha, size: [SIDE, SIDE] }] })));
    const question = `Does screen ${k + 1} look right?`;
    const id = ulid(NOW - 1_800_000 + k * 1000, 10 + k);
    lines.push({ session_id: session, event: { v: 1, id, kind: 'ask.created', writer: 'app', actor: 'you', scope: 'you', ts: NOW - 1_800_000 + k * 1000, log_pos: lines.length + 1, data: {
      kind: 'taste', question, recommended: 'looks-right', default: 'looks-right', fallback: 'you', provisional: false, owner: 'you', deadline: NOW + 86_400_000,
      options: [{ id: 'looks-right', label: 'Looks right', decision: 'none' }, { id: 'send-back', label: 'Send back', decision: 'none' }],
      key: sha256(`taste:${question}`), pinned_to: { kind: 'evidence', ref: manifest },
    } } });
    return { id, sha };
  });
  const fixture = join(home, 'taste-card.events.jsonl');
  writeFileSync(fixture, `${lines.map((line) => JSON.stringify(line)).join('\n')}\n`);
  return { fixture, cards };
}

async function drive(home) {
  const child = spawn(DRIVE, ['--out', join(home, 'out')], { env: { ...process.env, HOME: home }, stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = [];
  createInterface({ input: child.stdout }).on('line', (line) => waiting.shift()?.(JSON.parse(line)));
  const exited = new Promise((done) => child.once('exit', done));
  const next = () => new Promise((resolve) => waiting.push(resolve));
  if ((await next()).ready !== true) throw Error('deep-drive did not say it was ready');
  return {
    async call(line) {
      const reply = next();
      child.stdin.write(`${JSON.stringify(line)}\n`);
      const value = await reply;
      if (value.ok !== true) throw Error(`deep-drive refused ${line.call}: ${JSON.stringify(value).slice(0, 400)}`);
      return value;
    },
    async end() {
      child.stdin.end();
      await exited;
    },
  };
}

async function measure() {
  const built = spawnSync('cargo', ['build', '--locked', '-q', '-p', 'deep-replica', '--bin', 'deep-drive'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
  if (built.status !== 0) throw Error(`cargo build -p deep-replica --bin deep-drive exited ${built.status}`);
  const home = realpathSync(mkdtempSync('/tmp/deep-taste-card-bench-'));
  try {
    const { fixture, cards } = world(home);
    const replica = await drive(home);
    await replica.call({ call: 'launch', launch: { from: 'fixture', fixture, size: [1512, 982] } });
    const runs = [];
    for (const card of cards) {
      const loadStart = loadavg()[0], mark = idleMark();
      const t0 = performance.now();
      await replica.call({ call: 'open', open: { address: `ask/${card.id}` } });
      await replica.call({ call: 'wait_for', wait_for: { state: 'visible' }, locator: { id: `picture:${card.sha}` }, timeout: 60_000 });
      const first_paint_ms = performance.now() - t0;
      await new Promise((done) => setTimeout(done, Math.max(0, IDLE_WINDOW_MS - (performance.now() - mark.at))));
      runs.push({ first_paint_ms, loadStart, loadEnd: loadavg()[0], idle: idleSince(mark) });
    }
    await replica.end();
    console.log(JSON.stringify({ task: TASK, fingerprint: { ...fingerprint(), build: { profile: 'debug' } }, runs: runs.slice(1) }));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

function judge(current) {
  const runs = current?.runs ?? [];
  const first_paint_ms = judgeLimit({ limit: FIRST_PAINT_MS, runs: runs.map((r) => r.first_paint_ms), fingerprint: current?.fingerprint, loads: runs.map((r) => ({ start: r.loadStart, end: r.loadEnd })), idle: runs.map((r) => r.idle) });
  return { task: TASK, status: first_paint_ms.status, targets: { first_paint_ms }, ...(first_paint_ms.reason ? { reason: `first_paint_ms: ${first_paint_ms.reason}` } : {}) };
}

if (process.argv[2] === 'judge') {
  try { console.log(JSON.stringify(judge(JSON.parse(readFileSync(0, 'utf8'))?.current))); }
  catch (error) { console.log(JSON.stringify({ task: TASK, status: 'BLOCKED', targets: {}, reason: `invalid judge input: ${error.message}` })); }
} else {
  await measure();
}
