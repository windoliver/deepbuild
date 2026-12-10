import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(ROOT, 'packages/cli/dist/main.js');
export const SETTLE_MS = 15_000;
export const READ_MS = 60_000;
export const ROUNDS = 7;
export const plant = (name) => fileURLToPath(new URL(`plants/${name}.mjs`, import.meta.url));
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const DAY = 86_400_000;

export function unbuiltReason() {
  if (!existsSync(CLI)) return 'BLOCKED: an unbuilt checkout, packages/cli/dist/main.js is missing';
  if (!existsSync(join(ROOT, 'packages/record/dist/index.js'))) return 'BLOCKED: an unbuilt checkout, packages/record/dist is missing';
  return undefined;
}

export async function readerOrBlocked() {
  const reader = await import(join(ROOT, 'benchmarks/process-reader.mjs'));
  const probe = reader.readSinceStart(process.pid).processes[0];
  if (probe.wakeups === null || probe.cpuMs === null) return { blocked: 'BLOCKED: benchmarks/process-reader.mjs reads no wakeups or CPU on this machine' };
  return { reader };
}

export async function seedThirtyDayHome() {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'deep-2676-seed-')));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  cpSync(join(ROOT, 'crates/deep-hook/default-rules.json'), join(root, 'rules.json'));
  const { openRecord } = await import(join(ROOT, 'packages/record/dist/index.js'));
  const end = Date.now() - 60_000;
  let now = end - 30 * DAY;
  const record = await openRecord({ path: join(root, 'ledger.db'), now: () => now });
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
  return home;
}

export function copyHome(seed) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'deep-2676-')));
  cpSync(join(seed, '.deepbuild'), join(home, '.deepbuild'), { recursive: true });
  mkdirSync(join(home, 'work'), { recursive: true });
  return home;
}

export function removeHome(home) {
  rmSync(home, { recursive: true, force: true });
}

function answers(socket) {
  return new Promise((resolve) => {
    const sock = net.connect(socket).on('error', () => resolve(false)).once('data', () => { sock.destroy(); resolve(true); });
    sock.setTimeout(2000, () => { sock.destroy(); resolve(false); });
  });
}

export async function startHub(home, imports = [], extraEnv = {}) {
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(DEEP_|NODE_OPTIONS|CLAUDE|ANTHROPIC)/.test(key))), HOME: home, ...extraEnv };
  if (imports.length) env.NODE_OPTIONS = imports.map((file) => `--import=${file}`).join(' ');
  const hub = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: join(home, 'work'), env, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  hub.stderr.setEncoding('utf8').on('data', (chunk) => { stderr = (stderr + chunk).slice(-4000); });
  const exited = new Promise((resolve) => hub.once('exit', resolve));
  const socket = join(home, '.deepbuild', 'hub.sock');
  const t0 = Date.now();
  while (!(await answers(socket))) {
    if (hub.exitCode !== null) throw Error(`the hub exited ${hub.exitCode}: ${stderr}`);
    if (Date.now() - t0 > 120_000) throw Error(`the hub did not answer within 120 s: ${stderr}`);
    await sleep(100);
  }
  return {
    hub,
    socket,
    async stop() {
      if (hub.exitCode === null) hub.kill('SIGTERM');
      const late = setTimeout(() => hub.kill('SIGKILL'), 20_000);
      await exited;
      clearTimeout(late);
    },
  };
}

export function perSecond(reading) {
  const seconds = reading.spanMs / 1000;
  const rate = (value) => (value === null ? null : value / seconds);
  return {
    processes: reading.processes.map((p) => ({ pid: p.pid, wakeups: rate(p.wakeups), cpuMs: rate(p.cpuMs), instructions: rate(p.instructions) })),
    total: { wakeups: rate(reading.total.wakeups), cpuMs: rate(reading.total.cpuMs), instructions: rate(reading.total.instructions) },
  };
}

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export const IDLE_LIMITS = { wakeups: 5, cpuMs: 1, instructions: 2_000_000 };

export function idleFailures(rounds) {
  const failures = [];
  for (const [name, limit] of Object.entries(IDLE_LIMITS)) {
    const values = rounds.map((round) => round.total[name]);
    if (values.includes(null)) { failures.push(`${name}: a round has no reading (INCONCLUSIVE)`); continue; }
    const middle = median(values);
    if (middle > limit) failures.push(`${name}: ${middle.toFixed(name === 'instructions' ? 0 : 3)} a second at the median of ${rounds.length} rounds, over ${limit} (rounds ${values.map((v) => v.toFixed(2)).join(', ')})`);
  }
  return failures;
}

export async function readIdleRounds(reader, seed, imports, count = ROUNDS) {
  const hubs = [];
  try {
    for (let i = 0; i < count; i++) {
      const home = copyHome(seed);
      hubs.push({ home, ...(await startHub(home, imports)) });
    }
    await sleep(SETTLE_MS);
    const readings = hubs.map(({ hub }) => reader.startReading(hub.pid));
    await sleep(READ_MS);
    return readings.map((reading) => perSecond(reading.stop()));
  } finally {
    for (const { stop, home } of hubs) { await stop(); removeHome(home); }
  }
}

export function descendants(pid) {
  const rows = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,command='], { encoding: 'utf8', maxBuffer: 2 ** 26 }).split('\n').map((row) => /^\s*(\d+)\s+(\d+)\s(.*)$/.exec(row)).filter(Boolean).map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), command: m[3].trim() }));
  const found = [];
  const walk = (parent) => { for (const row of rows) if (row.ppid === parent) { found.push(row); walk(row.pid); } };
  walk(pid);
  return found;
}

export function asApp(home, socket) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(socket);
    const waiting = new Map();
    let buffer = '';
    let n = 0;
    const app = {
      call: (method, params) => new Promise((done) => {
        const id = `t${++n}`;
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
        else if (waiting.has(line.id)) { waiting.get(line.id)(line); waiting.delete(line.id); }
      }
    });
  });
}

export async function eventsSince(app, after, kinds) {
  const found = [];
  let at = after;
  for (;;) {
    const { result } = await app.call('events.read', { after: at, limit: 10_000 });
    if (!result?.events?.length) return found;
    found.push(...result.events.filter((event) => kinds.includes(event.kind)));
    at = result.log_pos;
  }
}

export async function logEnd(app) {
  let at = 0;
  for (;;) {
    const { result } = await app.call('events.read', { after: at, limit: 10_000 });
    if (!result?.events?.length) return at;
    at = result.log_pos;
  }
}
