import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const RECORD = join(REPO, 'packages/record/dist/index.js');
const SENDER_ONLY_TWIN = fileURLToPath(new URL('./twins/sender-only-filter.mjs', import.meta.url));
const MESSAGES_A_SECOND = 2000;
const INSTRUCTIONS_A_SECOND_UNDER = 1_000_000;
const WRITER_NAME = 'deepbuild-2676-load';
const SETTLE_MS = 15_000;
const SPAN_MS = 20_000;
const LEAD_MS = 2000;
const DAY = 86_400_000;
const NOT_MAC = process.platform !== 'darwin' && 'the sandbox-report stream runs on macOS only';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const started = new Set();
let homes = 0;
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'deep-2676-a-')));
let writer;
let seeded;

function running(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function own(child) {
  started.add(child.pid);
  child.once('exit', () => started.delete(child.pid));
  return child;
}

function stopOwn(pid, signal = 'SIGKILL') {
  if (started.has(pid)) try { process.kill(pid, signal); } catch { }
}

function buildLoadWriter() {
  const built = join(scratch, WRITER_NAME);
  execFileSync('cc', ['-O2', '-Wall', '-o', built, fileURLToPath(new URL('./load-writer.c', import.meta.url))], { stdio: 'inherit' });
  return built;
}

async function seedThirtyDays(root) {
  const { openRecord, ulid } = await import(RECORD);
  const end = Date.now() - 60_000;
  let now = end - 30 * DAY;
  const record = await openRecord({ path: join(root, 'ledger.db'), now: () => now });
  const conn = (session) => ({ writer: 'hook', actor: 'you', scope: 'you', session, agent: 'claude-code' });
  let n = 0;
  const seq = (ms) => (BigInt(ms) * 1_000_000n + BigInt(++n % 1_000_000)).toString();
  for (let d = 0; d < 30; d++) {
    const dayStart = end - (30 - d) * DAY;
    for (let s = 0; s < 20; s++) {
      const session = ulid(dayStart + s);
      let at = dayStart + s * 600_000;
      now = at;
      const pending = [record.append(conn(session), { v: 1, id: ulid(at), kind: 'session.start', ts: at, data: { agent: 'claude-code', worktree: '~/src/shop', branch: 'main', thread: session } })];
      for (let t = 0; t < 10; t++) {
        at += 1000;
        pending.push(record.append(conn(session), { v: 1, id: ulid(at), kind: 'user.ask', ts: at, seq: seq(at), data: { msg: t, text: 'run the tests and fix what fails', tasks: [], from: 'person' } }));
        for (let k = 0; k < 13; k++) {
          at += 1000;
          pending.push(record.append(conn(session), { v: 1, id: ulid(at), kind: k % 2 === 0 ? 'tool.before' : 'tool.after', ts: at, seq: seq(at), data: { kind: 'shell', paths: [], command: `npm test -- src/${k}.test.ts` } }));
        }
        at += 1000;
        pending.push(record.append(conn(session), { v: 1, id: ulid(at), kind: 'agent.stop', subject: `session:${session}`, ts: at, seq: seq(at), data: { turn: t + 1, did_work: true } }));
      }
      await Promise.all(pending);
    }
  }
  await record.close();
}

async function installedStyleHome() {
  const home = join(scratch, `home-${homes++}`);
  cpSync(seeded, join(home, '.deepbuild'), { recursive: true });
  return home;
}

function hello(socket) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(socket);
    sock.setEncoding('utf8');
    sock.on('error', reject);
    sock.on('data', (chunk) => {
      if (chunk.includes('\n')) {
        sock.destroy();
        resolve();
      }
    });
  });
}

async function startHub(home, nodeArgs = []) {
  const hub = own(spawn(process.execPath, [...nodeArgs, CLI, 'hub', 'run'], { env: { ...process.env, HOME: home }, stdio: ['ignore', 'ignore', 'pipe'] }));
  const exited = new Promise((resolve) => hub.once('exit', resolve));
  let stderr = '';
  hub.stderr.setEncoding('utf8').on('data', (text) => { stderr += text; });
  for (const t0 = Date.now(); ;) {
    try {
      await hello(join(home, '.deepbuild', 'hub.sock'));
      return { pid: hub.pid, exited, stderr: () => stderr };
    } catch {
      if (hub.exitCode !== null || Date.now() - t0 > 20_000) throw Error(`the hub did not answer on its socket within 20 s: ${stderr.slice(0, 1000)}`);
      await sleep(20);
    }
  }
}

function reportStreamsUnder(pid) {
  return spawnSync('ps', ['-A', '-o', 'pid=,ppid=,command='], { encoding: 'utf8' }).stdout.split('\n')
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line))
    .filter((m) => m && Number(m[2]) === pid && m[3].includes('/usr/bin/log stream'))
    .map((m) => ({ pid: Number(m[1]), filter: m[3].slice(m[3].indexOf('--predicate') + '--predicate'.length).trim() }));
}

async function keptReportStream(hub) {
  let last = [];
  for (const until = Date.now() + 30_000; Date.now() < until; await sleep(500)) {
    const now = reportStreamsUnder(hub.pid);
    if (now.length === 1 && last.length === 1 && now[0].pid === last[0].pid) return now[0];
    last = now;
  }
  throw Error(`the hub kept no single sandbox-report stream within 30 s: ${JSON.stringify(last)}`);
}

function countDeliveredLoad() {
  const counter = own(spawn('/usr/bin/log', ['stream', '--style', 'ndjson', '--predicate', `process == "${WRITER_NAME}"`], { stdio: ['ignore', 'pipe', 'ignore'] }));
  let delivered = 0;
  let buffer = '';
  let attached;
  const ready = new Promise((resolve) => { attached = resolve; });
  counter.stdout.setEncoding('utf8').on('data', (chunk) => {
    attached();
    buffer += chunk;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      if (buffer.slice(0, i).includes(`${WRITER_NAME} `)) delivered++;
      buffer = buffer.slice(i + 1);
    }
  });
  const exited = new Promise((resolve) => counter.once('exit', resolve));
  return { ready, delivered: () => delivered, stop: async () => { stopOwn(counter.pid, 'SIGTERM'); await exited; } };
}

function writeSystemLog(seconds) {
  const load = own(spawn(writer, [String(MESSAGES_A_SECOND), String(seconds)], { stdio: ['ignore', 'pipe', 'inherit'] }));
  let out = '';
  load.stdout.setEncoding('utf8').on('data', (text) => { out += text; });
  return new Promise((resolve) => load.once('exit', () => {
    const [written, tookSeconds] = out.trim().split(' ').map(Number);
    resolve({ written, tookSeconds });
  }));
}

async function readReportStream(nodeArgs = []) {
  const { startReading } = await import(join(REPO, 'benchmarks/process-reader.mjs'));
  const home = await installedStyleHome();
  const hub = await startHub(home, nodeArgs);
  const answeredAt = Date.now();
  const stream = await keptReportStream(hub);
  await sleep(Math.max(0, SETTLE_MS - (Date.now() - answeredAt)));
  const counter = countDeliveredLoad();
  await Promise.race([counter.ready, sleep(5000)]);
  await sleep(1000);
  const load = writeSystemLog((LEAD_MS * 2 + SPAN_MS) / 1000);
  await sleep(LEAD_MS);
  const reading = startReading(stream.pid);
  await sleep(SPAN_MS);
  const read = reading.stop();
  const { written, tookSeconds } = await load;
  await sleep(2000);
  await counter.stop();
  const delivered = counter.delivered();
  const expected = MESSAGES_A_SECOND * (LEAD_MS * 2 + SPAN_MS) / 1000;
  if (written !== expected || delivered < written) {
    throw Error(`INCONCLUSIVE: the reading was not at ${MESSAGES_A_SECOND} system log messages a second: the writer wrote ${written} of ${expected} in ${tookSeconds} s and the system log delivered ${delivered}`);
  }
  if (read.total.instructions === null) throw Error(`INCONCLUSIVE: no instruction count for the sandbox-report stream ${stream.pid}`);
  return { hub, stream, instructionsPerSecond: read.total.instructions / (read.spanMs / 1000), spanMs: read.spanMs, delivered };
}

function holdsStreamBudget({ stream, instructionsPerSecond }) {
  assert.ok(instructionsPerSecond < INSTRUCTIONS_A_SECOND_UNDER,
    `the sandbox-report stream (filter ${stream.filter}) retired ${Math.round(instructionsPerSecond)} instructions a second at ${MESSAGES_A_SECOND} system log messages a second; it must stay under ${INSTRUCTIONS_A_SECOND_UNDER}`);
}

async function endsWithItsHub({ hub, stream }) {
  stopOwn(hub.pid, 'SIGKILL');
  await hub.exited;
  for (const until = Date.now() + 5000; running(stream.pid) && Date.now() < until;) await sleep(50);
  assert.equal(running(stream.pid), false, `the sandbox-report stream ${stream.pid} (filter ${stream.filter}) still runs 5 s after its hub ended`);
}

before(async () => {
  if (NOT_MAC) return;
  if (!existsSync(CLI) || !existsSync(RECORD)) throw Error('BLOCKED: an unbuilt checkout (no packages/cli/dist/main.js or packages/record/dist/index.js)');
  writer = buildLoadWriter();
  seeded = join(scratch, 'seeded');
  mkdirSync(seeded, { recursive: true });
  writeFileSync(join(seeded, 'rules.json'), readFileSync(join(REPO, 'crates/deep-hook/default-rules.json')));
  await seedThirtyDays(seeded);
});

after(() => {
  for (const pid of started) stopOwn(pid);
  rmSync(scratch, { recursive: true, force: true });
});

test('AC5 #2676.21908497 the sandbox-report stream stays under 1 M instructions a second at 2,000 system log messages a second and ends with its hub', { skip: NOT_MAC, timeout: 240_000 }, async () => {
  const measured = await readReportStream();
  try {
    holdsStreamBudget(measured);
  } finally {
    await endsWithItsHub(measured);
  }
});

test('AC5 twin: a hub whose sandbox-report stream filters by sender alone fails, naming the stream\'s instructions a second', { skip: NOT_MAC, timeout: 240_000 }, async () => {
  const measured = await readReportStream(['--import', SENDER_ONLY_TWIN]);
  try {
    assert.match(measured.stream.filter, /^sender == "Sandbox"/, 'the twin\'s hub keeps the sender-only filter');
    assert.throws(() => holdsStreamBudget(measured), /the sandbox-report stream \(filter sender == .*\) retired \d+ instructions a second at 2000 system log messages a second; it must stay under 1000000/);
  } finally {
    stopOwn(measured.hub.pid);
    await measured.hub.exited;
  }
});
