import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, watch, writeFileSync } from 'node:fs';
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
const PRIME = 'deepbuild-2676-prime';
const SETTLE_MS = 15_000;
const SPAN_MS = 20_000;
const LEAD_MS = 2000;
const DAY = 86_400_000;
const NOT_MAC = process.platform !== 'darwin' && 'the sandbox-report stream runs on macOS only';

const started = new Set();
let homes = 0;
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'deep-2676-a-')));
let writer;
let exitWaiter;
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

function withinDeadline(promise, ms, failure) {
  let timer;
  const deadline = new Promise((_, reject) => { timer = setTimeout(() => reject(Error(failure())), ms); }); // deadline: bounds one wait for an event, so a hang fails with its reason
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

function buildC(name, source) {
  const built = join(scratch, name);
  execFileSync('cc', ['-O2', '-Wall', '-o', built, fileURLToPath(new URL(source, import.meta.url))], { stdio: 'inherit' });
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
  const root = join(home, '.deepbuild');
  const socket = join(root, 'hub.sock');
  const watcher = watch(root);
  const appeared = new Promise((resolve) => watcher.on('change', () => { if (existsSync(socket)) resolve(); }));
  const hub = own(spawn(process.execPath, [...nodeArgs, CLI, 'hub', 'run'], { env: { ...process.env, HOME: home }, stdio: ['ignore', 'ignore', 'pipe'] }));
  const exited = new Promise((resolve) => hub.once('exit', resolve));
  let stderr = '';
  hub.stderr.setEncoding('utf8').on('data', (text) => { stderr += text; });
  const ended = exited.then(() => { throw Error(`the hub exited before it answered on its socket: ${stderr.slice(0, 1000)}`); });
  try {
    await withinDeadline(Promise.race([appeared, ended]), 20_000, () => `the hub did not answer on its socket within 20 s: ${stderr.slice(0, 1000)}`);
  } finally {
    watcher.close();
  }
  await hello(socket);
  return { pid: hub.pid, exited, stderr: () => stderr };
}

function reportStreamsUnder(pid) {
  return spawnSync('ps', ['-A', '-o', 'pid=,ppid=,command='], { encoding: 'utf8' }).stdout.split('\n')
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line))
    .filter((m) => m && Number(m[2]) === pid && m[3].includes('/usr/bin/log stream'))
    .map((m) => ({ pid: Number(m[1]), filter: m[3].slice(m[3].indexOf('--predicate') + '--predicate'.length).trim() }));
}

function exitsLeaving(pids, keep) {
  const waiter = own(spawn(exitWaiter, [String(keep), ...pids.map(String)], { stdio: ['ignore', 'pipe', 'inherit'] }));
  let out = '';
  waiter.stdout.setEncoding('utf8').on('data', (text) => { out += text; });
  return new Promise((resolve) => waiter.once('close', () => resolve(out.split('\n').filter(Boolean).map(Number))));
}

async function keptReportStream(hub) {
  const streams = reportStreamsUnder(hub.pid);
  if (!streams.length) throw Error('the hub runs no sandbox-report stream 15 s after it answered on its socket');
  const [kept] = await withinDeadline(exitsLeaving(streams.map((s) => s.pid), 1), 15_000, () => `the hub kept no single sandbox-report stream within 30 s: ${JSON.stringify(streams)}`);
  if (kept === undefined) throw Error(`no sandbox-report stream of the hub's outlived the others: ${JSON.stringify(streams)}`);
  return streams.find((s) => s.pid === kept);
}

function countDeliveredLoad() {
  const counter = own(spawn('/usr/bin/log', ['stream', '--style', 'ndjson', '--predicate', `process == "${WRITER_NAME}"`], { stdio: ['ignore', 'pipe', 'ignore'] }));
  let delivered = 0;
  let buffer = '';
  let primed;
  const prime = new Promise((resolve) => { primed = resolve; });
  const reaching = [];
  counter.stdout.setEncoding('utf8').on('data', (chunk) => {
    buffer += chunk;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const line = buffer.slice(0, i);
      buffer = buffer.slice(i + 1);
      if (line.includes(`${WRITER_NAME} `)) delivered++;
      else if (line.includes(PRIME)) primed();
    }
    for (const r of reaching.filter((r) => delivered >= r.count)) r.resolve();
  });
  const exited = new Promise((resolve) => counter.once('exit', resolve));
  return {
    prime,
    delivered: () => delivered,
    reached: (count) => new Promise((resolve) => (delivered >= count ? resolve() : reaching.push({ count, resolve }))),
    stop: async () => { stopOwn(counter.pid, 'SIGTERM'); await exited; },
  };
}

function writeSystemLog(seconds, marks) {
  const load = own(spawn(writer, [String(MESSAGES_A_SECOND), String(seconds), ...marks.map(String)], { stdio: ['pipe', 'pipe', 'inherit'] }));
  const seen = new Set();
  const waiting = [];
  let finish;
  const done = new Promise((resolve) => { finish = resolve; });
  let buffer = '';
  load.stdout.setEncoding('utf8').on('data', (chunk) => {
    buffer += chunk;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const line = buffer.slice(0, i);
      buffer = buffer.slice(i + 1);
      seen.add(line);
      for (const w of waiting.filter((w) => w.line === line)) w.resolve();
      const end = /^done (\d+) (\S+)$/.exec(line);
      if (end) finish({ written: Number(end[1]), tookSeconds: Number(end[2]) });
    }
  });
  load.once('close', () => finish({ written: null, tookSeconds: null }));
  return {
    go: () => load.stdin.end('go\n'),
    mark: (at) => new Promise((resolve, reject) => {
      if (seen.has(`mark ${at}`)) return resolve();
      waiting.push({ line: `mark ${at}`, resolve });
      load.once('close', () => reject(Error(`INCONCLUSIVE: the load writer ended before it had written ${at} s of messages`)));
    }),
    done,
  };
}

async function readReportStream(nodeArgs = []) {
  const { startReading } = await import(join(REPO, 'benchmarks/process-reader.mjs'));
  const home = await installedStyleHome();
  const hub = await startHub(home, nodeArgs);
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS)); // deadline: the issue's 15 s for the hub to settle, a span no event announces
  const stream = await keptReportStream(hub);
  const counter = countDeliveredLoad();
  const leadSeconds = LEAD_MS / 1000;
  const spanEndSeconds = (LEAD_MS + SPAN_MS) / 1000;
  const load = writeSystemLog((LEAD_MS * 2 + SPAN_MS) / 1000, [leadSeconds, spanEndSeconds]);
  await withinDeadline(counter.prime, 6000, () => `INCONCLUSIVE: the system log delivered none of the writer's first messages to the counting stream within 6 s`);
  load.go();
  await load.mark(leadSeconds);
  const reading = startReading(stream.pid);
  await load.mark(spanEndSeconds);
  const read = reading.stop();
  const { written, tookSeconds } = await load.done;
  await withinDeadline(counter.reached(written ?? Infinity), 2000, () => 'the system log delivered fewer messages than the writer wrote').catch(() => undefined);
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
  await withinDeadline(exitsLeaving([stream.pid], 0), 5000, () => `the sandbox-report stream ${stream.pid} still runs 5 s after its hub ended`).catch(() => undefined);
  assert.equal(running(stream.pid), false, `the sandbox-report stream ${stream.pid} (filter ${stream.filter}) still runs 5 s after its hub ended`);
}

before(async () => {
  if (NOT_MAC) return;
  if (!existsSync(CLI) || !existsSync(RECORD)) throw Error('BLOCKED: an unbuilt checkout (no packages/cli/dist/main.js or packages/record/dist/index.js)');
  writer = buildC(WRITER_NAME, './load-writer.c');
  exitWaiter = buildC('process-exits', './process-exits.c');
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
