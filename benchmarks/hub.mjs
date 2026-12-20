// One hub workload per run, for the perf lane's budgets (issues #16 and #34): node benchmarks/hub.mjs <mode>.
// Each starts `deep hub run` on a temp home, does its work, prints its readings as one JSON line, and stops
// the hub it started by PID.
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { counterBuild } from '../scripts/benchmark.mjs';
import { readSinceStart, startReading, unread } from './process-reader.mjs';

const CLI = fileURLToPath(new URL('../packages/cli/dist/main.js', import.meta.url));
const LAUNCH = ['--memory-reducer-gc-count=0', '--no-incremental-marking', '--expose-gc'];
const LAUNCH_ENV = { MallocSpaceEfficient: '1' };
const DAY = 86_400_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const READINGS = { instructions: 'instructions', cpuMs: 'CPU time', wakeups: 'wakeups', footprintBytes: 'footprint' };

/**
 * The reader's reading as a mode's last line gives it: its span, the hub's own readings, the same for each child the
 * hub keeps, each through `each`, and INCONCLUSIVE naming every reading that is missing (#2698).
 */
function report(reading, pid, each = (process) => process) {
  const own = reading.processes.find((process) => process.pid === pid);
  const children = reading.processes.filter((process) => process !== own);
  const named = [own, ...children].flatMap((process) => Object.keys(READINGS).map((name) => [`${process === own ? 'the hub' : "the hub's child"} ${process.pid}'s ${READINGS[name]}`, process[name]]));
  return { spanMs: reading.spanMs, hub: each(own), children: children.map(each), ...unread(Object.fromEntries(named)) };
}

/** One connection: resolves with each line the hub writes, through `onLine`, until it closes. */
function exchange(socket, request) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(socket);
    let buffer = '';
    let sent = 0;
    sock.setEncoding('utf8');
    sock.on('error', reject);
    sock.on('data', (chunk) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = JSON.parse(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (line.hello && request) {
          sent = performance.now();
          sock.write(`${JSON.stringify(request)}\n`);
        } else if ('exit' in line || 'error' in line || !request) {
          sock.destroy();
          resolve(performance.now() - sent);
        }
      }
    });
  });
}

/** A connection as the app, with the hub's control token: `call` resolves with a reply, `onFrame` gets each frame. */
function asApp(home, socket) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(socket);
    const waiting = new Map();
    let buffer = '';
    let n = 0;
    const app = {
      onFrame: () => undefined,
      call: (method, params) => new Promise((done) => {
        const id = `b${++n}`;
        waiting.set(id, done);
        sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
      }),
      close: () => sock.destroy(),
    };
    sock.setEncoding('utf8');
    sock.on('error', reject);
    sock.on('data', (chunk) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = JSON.parse(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (line.hello) sock.write(`${JSON.stringify({ v: 1, hello: 'app', token: readFileSync(join(home, '.deepbuild', 'app', 'hub.token'), 'utf8').trim() })}\n`);
        else if (line.role) resolve(app);
        else if (line.event) app.onFrame(line.event);
        else if (waiting.has(line.id)) { waiting.get(line.id)(line); waiting.delete(line.id); }
      }
    });
  });
}
/** A PreToolUse request as deep-hook sends it. */
function hookRequest(home, i) {
  const session = '6f1c2b9e-1111-4222-8333-444455556666';
  const cwd = join(home, 'work');
  const payload = { session_id: session, transcript_path: join(home, '.claude', 'projects', 'work', `${session}.jsonl`), cwd, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: `ls src/${i}` }, tool_use_id: `call_${i}` };
  return { v: 1, agent: 'claude-code', event: 'PreToolUse', seq: `${1_760_013_451_000_000_000n + BigInt(i)}`, id: `01K74FKZVK8Q2X5R7M${String(i).padStart(8, '0')}`, pid: process.pid, ppid: process.ppid, matched: [], payload };
}
/** A UserPromptSubmit request as deep-hook sends it, for a prompt that asks for a change (#303). */
function promptRequest(home, i) {
  const session = '6f1c2b9e-1111-4222-8333-444455557777';
  const cwd = join(home, 'work');
  const prompt = `make the auth middleware reject expired tokens in the h${i} handler`;
  const payload = { session_id: session, transcript_path: join(home, '.claude', 'projects', 'work', `${session}.jsonl`), cwd, hook_event_name: 'UserPromptSubmit', prompt };
  return { v: 1, agent: 'claude-code', event: 'UserPromptSubmit', seq: `${1_760_013_452_000_000_000n + BigInt(i)}`, id: `01K74FKZVK8Q2X5R7P${String(i).padStart(8, '0')}`, pid: process.pid, ppid: process.ppid, matched: [], payload };
}
/** A SessionStart request as deep-hook sends it after a compaction, which sends the open asks' requirement IDs again (#340). */
function compactRequest(home, i) {
  const session = '6f1c2b9e-1111-4222-8333-444455558888';
  const cwd = join(home, 'work');
  const payload = { session_id: session, transcript_path: join(home, '.claude', 'projects', 'work', `${session}.jsonl`), cwd, hook_event_name: 'SessionStart', source: i < 0 ? 'startup' : 'compact' };
  return { v: 1, agent: 'claude-code', event: 'SessionStart', seq: `${1_760_013_453_000_000_000n + BigInt(i + 1)}`, id: `01K74FKZVK8Q2X5R7Q${String(i + 1).padStart(8, '0')}`, pid: process.pid, ppid: process.ppid, matched: [], payload };
}
const percentiles = (samples) => {
  samples.sort((a, b) => a - b);
  return { p50Ms: samples[Math.floor(samples.length * 0.5)], p95Ms: samples[Math.floor(samples.length * 0.95)] };
};
/** The log's end, through events.read. */
async function logEnd(app) {
  let after = 0;
  for (;;) {
    const { result } = await app.call('events.read', { after, limit: 10_000 });
    if (!result.events.length) return after;
    after = result.log_pos;
  }
}

async function start(home, { env = {}, withinMs = 10_000 } = {}) {
  const socket = join(home, '.deepbuild', 'hub.sock');
  const t0 = performance.now();
  const hub = spawn(process.execPath, [...LAUNCH, CLI, 'hub', 'run'], { env: { ...process.env, ...LAUNCH_ENV, HOME: home, ...env }, stdio: 'ignore' });
  for (;;) {
    try {
      await exchange(socket);
      break;
    } catch {
      if (performance.now() - t0 > withinMs) throw Error(`the hub did not answer within ${withinMs / 1000} s`);
      await sleep(2);
    }
  }
  return { hub, socket, coldMs: performance.now() - t0 };
}
async function stop(hub, signal = 'SIGTERM') {
  if (hub.exitCode !== null || hub.signalCode !== null) return;
  const exited = new Promise((resolve) => hub.on('exit', resolve));
  hub.kill(signal);
  await exited;
}
const SETTLE_MS = 15_000;
const SPAN_MS = 60_000;
const UP_MS = 120_000;
const aSecond = (count, spanMs) => (count === null || count === undefined ? null : count / (spanMs / 1000));
const processes = () => execFileSync('ps', ['-A', '-o', 'pid=,ppid=,command='], { encoding: 'utf8', maxBuffer: 2 ** 26 }).split('\n')
  .map((row) => /^\s*(\d+)\s+(\d+)\s(.*)$/.exec(row)).filter(Boolean).map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), command: m[3].trim() }));
const childrenOf = (pid) => processes().filter((one) => one.ppid === pid);
function under(pid) {
  const all = processes();
  const found = [];
  const walk = (parent) => { for (const one of all) if (one.ppid === parent) { found.push(one); walk(one.pid); } };
  walk(pid);
  return found;
}
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
async function idleHome(home) {
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  writeFileSync(join(home, '.deepbuild', 'rules.json'), readFileSync(new URL('../crates/deep-hook/default-rules.json', import.meta.url)));
  await thirtyDays(home);
}
function homeLike(home, name) {
  const copy = join(home, name);
  cpSync(join(home, '.deepbuild'), join(copy, '.deepbuild'), { recursive: true });
  return copy;
}
function kept(read, pid) {
  const commands = new Map(childrenOf(pid).map((child) => [child.pid, child.command]));
  const own = read.processes.find((process) => process.pid === pid);
  const all = (name) => aSecond(read.total[name], read.spanMs);
  return {
    allWakeupsPerSecond: all('wakeups'), allCpuMsPerSecond: all('cpuMs'), allInstructionsPerSecond: all('instructions'),
    allCpuPercent: all('cpuMs') === null ? null : all('cpuMs') / 10, hubCpuPercent: own?.cpuMs == null ? null : aSecond(own.cpuMs, read.spanMs) / 10,
    ...report(read, pid, ({ pid: one, instructions, cpuMs, wakeups, footprintBytes }) => ({
      pid: one, ...(one === pid ? {} : { command: commands.get(one) ?? null }), wakeups, wakeupsPerSecond: aSecond(wakeups, read.spanMs),
      instructionsPerSecond: aSecond(instructions, read.spanMs), cpuMsPerSecond: aSecond(cpuMs, read.spanMs), footprintBytes,
    })),
  };
}
function wakers(file, seconds) {
  const counts = new Map();
  for (const line of readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
    const { thread, fired } = JSON.parse(line);
    counts.set(thread, [...(counts.get(thread) ?? []), fired]);
  }
  const found = [];
  for (const [thread, [first, last]] of counts) {
    for (const [waker, n] of Object.entries(last ?? {})) if (n > (first[waker] ?? 0)) found.push({ thread, waker, perSecond: (n - (first[waker] ?? 0)) / seconds });
  }
  return found.sort((a, b) => b.perSecond - a.perSecond);
}
async function installIdlePackage(home) {
  const dist = (name) => import(`../packages/${name}/dist/index.js`);
  const [{ openRecord }, { openAsks }, { openSupervisor }, { openExtensionHost, openTrust, packageDigest }] = await Promise.all(['record', 'asks', 'supervisor', 'extension-host'].map(dist));
  const folder = join(home, 'idle-package');
  mkdirSync(folder);
  writeFileSync(join(folder, 'index.ts'), 'export default async function (_deep: unknown): Promise<void> {}\n');
  const manifest = { id: 'bench/idle', version: '1.0.0', digest: `d1:${'0'.repeat(64)}` };
  writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify(manifest));
  writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify({ ...manifest, digest: packageDigest(folder) }));
  const root = join(home, '.deepbuild');
  const record = await openRecord({ path: join(root, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 2 * DAY } } } });
  const trust = await openTrust({ record, now: Date.now });
  const host = await openExtensionHost({ record, supervisor, trust, home: root, release: [], now: Date.now, asks });
  try {
    const checked = await host.check(await host.install({ from: folder, builtBy: null }));
    if (!checked.passed) throw Error(`the idle package failed conformance: ${checked.reasons.join('; ')}`);
  } finally {
    await host.close();
    await supervisor.close();
    await record.close();
  }
}
async function thirtyDays(home) {
  const { openRecord } = await import('../packages/record/dist/index.js');
  const end = Date.now() - 60_000;
  let now = end - 30 * DAY;
  const record = await openRecord({ path: join(home, '.deepbuild', 'ledger.db'), now: () => now });
  const conn = (session) => ({ writer: 'hook', actor: 'you', scope: 'you', session, agent: 'claude-code' });
  let n = 0;
  for (let d = 0; d < 30; d++) {
    for (let s = 0; s < 20; s++) {
      const session = `6f1c2b9e-1111-4222-8333-${String(d * 20 + s).padStart(12, '0')}`;
      const pending = [];
      for (let k = 0; k < 150; k++) {
        now = end - (30 - d) * DAY + s * 600_000 + k * 1000;
        pending.push(record.append(conn(session), { v: 1, id: `01K${String(++n).padStart(23, '0')}`, kind: 'tool.before', ts: now, seq: `${BigInt(now) * 1_000_000n}`, data: { kind: 'shell', paths: [], command: `npm test -- src/${k}.test.ts` } }));
      }
      await Promise.all(pending);
    }
  }
  await record.close();
}

const modes = {
  // The core's ready line, not its earlier socket hello. The counter excludes children and shutdown.
  async 'start-to-ready'(home) {
    mkdirSync(join(home, '.deepbuild'), { recursive: true });
    writeFileSync(join(home, '.deepbuild', 'rules.json'), readFileSync(new URL('../crates/deep-hook/default-rules.json', import.meta.url)));
    const t0 = performance.now();
    const hub = spawn(process.execPath, [...LAUNCH, CLI, 'hub', 'run'], { env: { ...process.env, ...LAUNCH_ENV, HOME: home }, stdio: ['ignore', 'pipe', 'pipe'] });
    const ended = new Promise((resolve) => hub.once('exit', resolve));
    let output = '', error = '';
    hub.stderr.on('data', (chunk) => { error += chunk; });
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(Error('the hub did not become core-ready within 60 s')), 60_000);
        hub.once('error', reject);
        hub.once('exit', (code) => reject(Error(`the hub exited ${code} before ready: ${error}`)));
        hub.stdout.on('data', (chunk) => {
          output += chunk;
          for (let at = output.indexOf('\n'); at >= 0; at = output.indexOf('\n')) {
            const text = output.slice(0, at); output = output.slice(at + 1);
            let line;
            try { line = JSON.parse(text); } catch { continue; }
            if (line.ready !== true || line.pid !== hub.pid) continue;
            const readyMs = performance.now() - t0;
            // Same kernel counter as the perf lane, for the hub's own process from its start.
            const { instructions } = readSinceStart(hub.pid).processes[0];
            resolve({ readyMs, instructions, ...(instructions === null ? { status: 'INCONCLUSIVE', reason: 'hub instruction counter unavailable' } : {}) });
          }
        });
      });
    } finally {
      clearTimeout(timer);
      hub.kill('SIGTERM');
      await ended;
    }
  },
  // From spawning the hub to its socket answering, and what the hub and each child it keeps cost from their starts to then.
  async 'cold-start'(home) {
    const { hub, coldMs } = await start(home);
    const reading = readSinceStart(hub.pid);
    await stop(hub);
    return { coldMs, ...report(reading, hub.pid) };
  },
  // 1,000 PreToolUse requests, one connection each, as deep-hook makes them: the round trip at p95.
  async 'round-trip'(home) {
    const { hub, socket } = await start(home);
    mkdirSync(join(home, 'work'));
    const samples = [];
    for (let i = 0; i < 1000; i++) samples.push(await exchange(socket, hookRequest(home, i)));
    await stop(hub);
    samples.sort((a, b) => a - b);
    return { p50Ms: samples[499], p95Ms: samples[949] };
  },
  // 1,000 UserPromptSubmit requests for prompts that ask for a change, one connection each, after 20 to warm up (#303).
  async prompt(home) {
    const { hub, socket } = await start(home);
    mkdirSync(join(home, 'work'));
    for (let i = 0; i < 20; i++) await exchange(socket, promptRequest(home, 1000 + i));
    const samples = [];
    for (let i = 0; i < 1000; i++) samples.push(await exchange(socket, promptRequest(home, i)));
    await stop(hub);
    return percentiles(samples);
  },
  // A session's start, then 1,000 SessionStart requests after a compaction, one connection each, after 20 to warm up (#340).
  async compact(home) {
    const { hub, socket } = await start(home);
    mkdirSync(join(home, 'work'));
    await exchange(socket, compactRequest(home, -1));
    for (let i = 0; i < 20; i++) await exchange(socket, compactRequest(home, 1000 + i));
    const samples = [];
    for (let i = 0; i < 1000; i++) samples.push(await exchange(socket, compactRequest(home, i)));
    await stop(hub);
    return percentiles(samples);
  },
  // 1,000 PreToolUse requests, each timed from its write to the app's stream frame for its event (#34).
  async stream(home) {
    const { hub, socket } = await start(home);
    mkdirSync(join(home, 'work'));
    const app = await asApp(home, socket);
    await app.call('stream.subscribe', { after: await logEnd(app) });
    const arrived = new Map();
    app.onFrame = (event) => arrived.get(event.id)?.(performance.now());
    const samples = [];
    for (let i = 0; i < 1000; i++) {
      const request = hookRequest(home, i);
      const frame = new Promise((resolve) => arrived.set(request.id, resolve));
      const t0 = performance.now();
      void exchange(socket, request);
      samples.push((await frame) - t0);
    }
    app.close();
    await stop(hub);
    return percentiles(samples);
  },
  // 30 days of history, about 3,000 events a day, paged by the app from 0 to the log's end through events.read (#34).
  async history(home) {
    await thirtyDays(home);
    const { hub, socket } = await start(home);
    const app = await asApp(home, socket);
    const t0 = performance.now();
    const events = await logEnd(app);
    const pagedMs = performance.now() - t0;
    app.close();
    await stop(hub);
    return { events, pagedMs };
  },
  // The hub left idle: after fifteen seconds to settle, the CPU it uses over five more, and its resident memory, with
  // the wakeups, instructions, CPU time and footprint of the hub and each child it keeps over twenty from the same start.
  async idle(home) {
    const { hub } = await start(home);
    await sleep(15_000);
    const ps = (field) => execFileSync('ps', ['-o', `${field}=`, '-p', String(hub.pid)], { encoding: 'utf8' }).trim();
    const cpu = () => ps('time').split(/[:.]/).map(Number).reduce((acc, part, i, all) => (i === all.length - 1 ? acc + part / 100 : acc * 60 + part), 0);
    const reading = startReading(hub.pid);
    const before = cpu();
    await sleep(5000);
    const idleCpuPercent = ((cpu() - before) / 5) * 100;
    const rssBytes = Number(ps('rss')) * 1024;
    // The reader's span runs fifteen seconds more. Over five, a settled hub's rate differs by a fifth from one run to
    // the next; twenty end before the work the hub does once, about 47 s after its socket answers (#2698).
    await sleep(15_000);
    const read = reading.stop();
    await stop(hub);
    const aSecond = (count) => (count === null ? null : count / (read.spanMs / 1000));
    const readings = report(read, hub.pid, ({ pid, instructions, cpuMs, wakeups, footprintBytes }) => ({ pid, wakeups, instructionsPerSecond: aSecond(instructions), cpuMsPerSecond: aSecond(cpuMs), footprintBytes }));
    // The hub's own wakeups and instructions a second beside its CPU (#2648), the numbers its count limits read.
    return { idleCpuPercent, wakeupsPerSecond: aSecond(readings.hub?.wakeups ?? null), instructionsPerSecond: readings.hub?.instructionsPerSecond ?? null, rssBytes, ...readings };
  },
  async 'idle-all'(home) {
    await idleHome(home);
    const census = join(home, 'wakers.jsonl');
    writeFileSync(census, '');
    const preload = (file) => ({ NODE_OPTIONS: `--import=${fileURLToPath(new URL(file, import.meta.url))}` });
    const homes = [[home, {}], [homeLike(home, 'floor'), preload('hub-floor.mjs')], [homeLike(home, 'named'), { ...preload('hub-wakers.mjs'), DEEP_BENCH_WAKERS: census }]];
    const hubs = [];
    try {
      for (const [at, env] of homes) hubs.push((await start(at, { env, withinMs: UP_MS })).hub);
      const [hub, floor, named] = hubs;
      await sleep(SETTLE_MS);
      floor.kill('SIGUSR2');
      named.kill('SIGUSR2');
      const t0 = performance.now();
      const readings = [hub, floor].map((one) => startReading(one.pid));
      await sleep(SPAN_MS);
      named.kill('SIGUSR2');
      const seconds = (performance.now() - t0) / 1000;
      const [read, floorRead] = readings.map((reading) => reading.stop());
      const measured = kept(read, hub.pid);
      const below = kept(floorRead, floor.pid);
      await sleep(1000);
      return { ...measured, floor: below, wakers: wakers(census, seconds) };
    } finally {
      for (const [i, one] of hubs.entries()) await stop(one, i === 1 ? 'SIGKILL' : 'SIGTERM');
    }
  },
  async 'sandbox-idle'(home) {
    await idleHome(home);
    await installIdlePackage(home);
    const counter = counterBuild();
    const log = join(home, 'starts.log');
    writeFileSync(log, '');
    const { hub } = await start(home, { env: counter ? { DYLD_INSERT_LIBRARIES: counter.library, DEEP_COUNT_LOG: log } : {}, withinMs: UP_MS });
    try {
      await sleep(SETTLE_MS);
      const running = () => under(hub.pid).some(({ command }) => command.includes('runtime/runner.mjs'));
      const from = statSync(log).size;
      const t0 = performance.now();
      const before = running();
      await sleep(SPAN_MS);
      const seconds = (performance.now() - t0) / 1000;
      const starts = readFileSync(log).subarray(from).toString('utf8').split('\n').filter((line) => line.startsWith('start '));
      const started = {};
      for (const program of starts.map((line) => line.split(' ').slice(3).join(' '))) started[program] = (started[program] ?? 0) + 1;
      const idle = before && running();
      return { startsPerSecond: counter ? starts.length / seconds : null, started, packageRunning: idle, ...unread({ 'process starts': counter ? 0 : null, "the idle package's process": idle ? 0 : null }) };
    } finally {
      await stop(hub);
    }
  },
  async 'report-stream'(home) {
    mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
    await installIdlePackage(home);
    const { hub } = await start(home, { withinMs: UP_MS });
    try {
      await sleep(SETTLE_MS);
      const streams = childrenOf(hub.pid).filter(({ command }) => command.startsWith('/usr/bin/log stream'));
      const quietReadings = streams.map(({ pid }) => startReading(pid));
      await sleep(20_000);
      const quiet = quietReadings.map((reading) => reading.stop());
      const logger = spawn('/usr/bin/logger', ['-t', 'deep-bench-reports'], { stdio: ['pipe', 'ignore', 'ignore'] });
      let written = 0;
      const writing = setInterval(() => logger.stdin.write(Array.from({ length: 200 }, () => `deep-bench-reports ${++written}\n`).join('')), 100);
      await sleep(2000);
      const t0 = performance.now();
      const from = written;
      const readings = streams.map(({ pid }) => startReading(pid));
      await sleep(20_000);
      const reads = readings.map((reading) => reading.stop());
      const messagesPerSecond = (written - from) / ((performance.now() - t0) / 1000);
      clearInterval(writing);
      logger.stdin.end();
      const each = streams.map(({ pid, command }, i) => ({ pid, filter: command.replace(/^.*--predicate /, ''), quietInstructionsPerSecond: aSecond(quiet[i].total.instructions, quiet[i].spanMs), instructionsPerSecond: aSecond(reads[i].total.instructions, reads[i].spanMs), wakeupsPerSecond: aSecond(reads[i].total.wakeups, reads[i].spanMs), cpuMsPerSecond: aSecond(reads[i].total.cpuMs, reads[i].spanMs) }));
      const most = each.some(({ instructionsPerSecond }) => instructionsPerSecond === null) ? null : Math.max(...each.map(({ instructionsPerSecond }) => instructionsPerSecond));
      await stop(hub);
      const ends = performance.now() + 5000;
      while (streams.some(({ pid }) => alive(pid)) && performance.now() < ends) await sleep(100);
      return { messagesPerSecond, streams: each, streamInstructionsPerSecond: streams.length ? most : null, streamsAfterHub: streams.filter(({ pid }) => alive(pid)).length, ...unread({ "the hub's sandbox-report stream": streams.length ? most : null }) };
    } finally {
      await stop(hub);
    }
  },
};

const mode = process.argv[2];
if (!modes[mode]) throw Error(`Unknown mode ${mode}; one of: ${Object.keys(modes).join(', ')}`);
const home = realpathSync(mkdtempSync('/tmp/deep-hub-bench-'));
try {
  console.log(JSON.stringify({ bench: 'hub', mode, ...(await modes[mode](home)) }));
} finally {
  rmSync(home, { recursive: true, force: true });
}
