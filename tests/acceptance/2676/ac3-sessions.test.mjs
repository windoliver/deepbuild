import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { after, before, test } from 'node:test';
import { CLI, copyHome, endOrKill, perSecond, READ_MS, readerOrBlocked, removeHome, ROOT, seedThirtyDayHome, SETTLE_MS, startHub, twin, unbuiltReason } from './idle-hub.mjs';

const SESSIONS = 30;
const STAND_IN = join(ROOT, 'benchmarks/hub-sessions.mjs');
let seed;
let reader;
let blocked = unbuiltReason();

before(async () => {
  if (blocked) return;
  const read = await readerOrBlocked();
  blocked = read.blocked;
  reader = read.reader;
  if (!blocked) seed = await seedThirtyDayHome();
});
after(() => { if (seed) removeHome(seed); });

function sessionEnv(home) {
  const confirm = join(home, 'confirm');
  writeFileSync(confirm, 'confirmed');
  return { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(DEEP_|NODE_OPTIONS|CLAUDE|ANTHROPIC)/.test(key))), HOME: home, DEEP_HUB_TEST_CONFIRM: confirm };
}

async function openSession(home, env, entries, n) {
  const session = randomUUID();
  const cwd = join(home, `work-${n}`);
  mkdirSync(cwd);
  const project = join(home, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'));
  mkdirSync(project, { recursive: true });
  const spec = { session, transcript: join(project, `${session}.jsonl`), cwd, servers: { deepbuild: entries.server }, hooks: entries.hooks, waiter: entries.waiter };
  const child = spawn(process.execPath, [STAND_IN, '--agent', JSON.stringify(spec)], { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { said = (said + d).slice(-2000); });
  const ready = await new Promise((resolve) => {
    createInterface({ input: child.stdout }).on('line', (text) => { try { resolve(JSON.parse(text).ready); } catch {} });
    child.on('exit', () => resolve(undefined));
  });
  if (!ready) throw Error(`session ${n} did not open: ${said}`);
  return { child, processes: [{ role: 'deep mcp', pid: ready.deepbuild }, { role: 'waiter', pid: ready.waiter }] };
}

async function perSessionCost(waiterCommand) {
  const home = copyHome(seed);
  const env = sessionEnv(home);
  const running = await startHub(home);
  const sessions = [];
  try {
    const setup = spawnSync(process.execPath, [CLI, 'setup'], { cwd: join(home, 'work'), env, encoding: 'utf8', timeout: 600_000 });
    if (setup.status !== 0) throw Error(`deep setup exited ${setup.status}: ${setup.stderr}${setup.stdout}`);
    const settings = JSON.parse(readFileSync(join(home, '.claude', 'settings.json'), 'utf8'));
    const hooksOf = (event) => settings.hooks[event].flatMap((group) => group.hooks);
    const hooks = Object.fromEntries(['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Stop'].map((event) => [event, hooksOf(event).find((h) => !h.asyncRewake).command]));
    const waiter = waiterCommand ?? hooksOf('Stop').find((h) => h.asyncRewake).command;
    const server = JSON.parse(readFileSync(join(home, '.claude.json'), 'utf8')).mcpServers.deepbuild;
    for (let n = 1; n <= SESSIONS; n++) sessions.push(await openSession(home, env, { hooks, waiter, server }, n));
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS)); // deadline: the issue's 15 s for the sessions to settle, a span no event announces
    const readings = sessions.flatMap(({ processes }) => processes.map((p) => ({ ...p, reading: reader.startReading(p.pid) })));
    await new Promise((resolve) => setTimeout(resolve, READ_MS)); // deadline: the issue's 60 s reading span, which no event announces
    const read = readings.map((p) => ({ role: p.role, pid: p.pid, ...perSecond(p.reading.stop()).total }));
    return Object.fromEntries(['deep mcp', 'waiter'].map((role) => {
      const mine = read.filter((p) => p.role === role);
      const sum = (name) => (mine.some((p) => p[name] === null) ? null : mine.reduce((acc, p) => acc + p[name], 0) / SESSIONS);
      return [role, { wakeups: sum('wakeups'), cpuMs: sum('cpuMs') }];
    }));
  } finally {
    for (const { child } of sessions) child.stdin.end();
    await Promise.all(sessions.map(({ child }) => endOrKill(child, 500)));
    await running.stop();
    removeHome(home);
  }
}

function sessionFailures(cost) {
  const wakeups = cost['deep mcp'].wakeups + cost.waiter.wakeups;
  const cpuMs = cost['deep mcp'].cpuMs + cost.waiter.cpuMs;
  const failures = [];
  if (!(wakeups <= 0.2)) failures.push(`wakeups: ${wakeups.toFixed(3)} a second per session over 0.2, the deep mcp ${cost['deep mcp'].wakeups.toFixed(3)}, the waiter ${cost.waiter.wakeups.toFixed(3)}`);
  if (!(cpuMs < 0.05)) failures.push(`CPU: ${cpuMs.toFixed(3)} ms a second per session, the deep mcp ${cost['deep mcp'].cpuMs.toFixed(3)}, the waiter ${cost.waiter.cpuMs.toFixed(3)}`);
  return failures;
}

test('each of 30 idle sessions adds at most 0.2 wakeups a second and no CPU the reading can see over its deep mcp and its waiter', { timeout: 1_200_000 }, async (t) => {
  if (blocked) return t.skip(blocked);
  assert.deepEqual(sessionFailures(await perSessionCost()), []);
});

test('a planted waiter that polls each second fails naming the waiter', { timeout: 1_200_000 }, async (t) => {
  if (blocked) return t.skip(blocked);
  const failures = sessionFailures(await perSessionCost(`'${process.execPath}' '${twin('waiter-polls-each-second')}'`));
  assert.match(failures.join('\n'), /^wakeups: .*the waiter [1-9]/m);
});
