import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../../../scripts/benchmark.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const APP = fileURLToPath(new URL('./fixtures/app.mjs', import.meta.url));
const NODE = process.execPath;
const AC8 = 'AC8 #331.18b679cd';
const ADDED_LIMIT_MS = 1000;
const TEARDOWN_LIMIT_MS = 5000;
const RUNS = 5;
const COMMAND_MS = 120_000;

for (const key of Object.keys(process.env)) if ((key.startsWith('CLAUDE') || key.startsWith('DEEP_')) && key !== 'DEEP_BIN_DIR') delete process.env[key];

const folders = [];
const started = new Set();
let hub;

const tempFolder = (prefix) => {
  const dir = realpathSync(mkdtempSync(`/tmp/dh331l-${prefix}-`));
  folders.push(dir);
  return dir;
};
const home = tempFolder('home');
const childEnv = (extra = {}) => ({ ...process.env, HOME: home, LC_ALL: 'C', ...extra });
const quoted = (word) => `'${word.replace(/'/g, `'\\''`)}'`;
const upCommand = `${quoted(NODE)} app.mjs`;

const exited = (child) => new Promise((resolve) => {
  if (child.exitCode !== null || child.signalCode !== null) resolve();
  else child.once('close', () => resolve());
});

const stopGroup = async (child) => {
  if (!started.has(child.pid)) return;
  try { process.kill(-child.pid, 'SIGTERM'); } catch { started.delete(child.pid); return; }
  let timer;
  const late = new Promise((resolve) => {
    // deadline: a process group that ignores SIGTERM is killed after 5 s rather than left behind
    timer = setTimeout(() => resolve('late'), 5000);
  });
  const outcome = await Promise.race([exited(child), late]);
  clearTimeout(timer);
  if (outcome === 'late') try { process.kill(-child.pid, 'SIGKILL'); } catch { started.delete(child.pid); }
  started.delete(child.pid);
};

after(async () => {
  if (hub) {
    await deep(['env', 'down', '--root', hub.root, '--json'], hub.worktree);
    await stopGroup(hub.child);
  }
  for (const dir of folders) rmSync(dir, { recursive: true, force: true });
});

const git = (dir, ...args) => execFileSync('/usr/bin/git', ['-C', dir, '-c', 'user.name=dh331l', '-c', 'user.email=dh331l@example.invalid', '-c', 'commit.gpgsign=false', ...args], {
  env: childEnv({ GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' }), stdio: ['ignore', 'pipe', 'pipe'],
});

const makeWorktree = () => {
  const dir = tempFolder('repo');
  const repo = join(dir, 'repo');
  mkdirSync(join(repo, '.deepbuild'), { recursive: true });
  copyFileSync(APP, join(repo, 'app.mjs'));
  writeFileSync(join(repo, '.deepbuild/done.yaml'), [
    'environment:',
    `  up: ${JSON.stringify(upCommand)}`,
    '  ports: [web]',
    '  ready: { http: "http://127.0.0.1:${web}/health", within: 30 }',
    '',
  ].join('\n'));
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'test repo');
  const wt = join(dir, 'wt-a');
  git(repo, 'worktree', 'add', '-q', '-b', 'wt-a', wt);
  return realpathSync(wt);
};

const firstLine = (child, what) => new Promise((resolve, reject) => {
  let out = '';
  let err = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
  child.stdout.setEncoding('utf8').on('data', (d) => {
    out += d;
    const at = out.indexOf('\n');
    if (at >= 0) resolve(out.slice(0, at));
  });
  child.once('close', (code) => reject(Error(`${what} ended (${code}) before its first line: ${err.slice(0, 1500)}`)));
});

const startHub = async (worktree) => {
  const root = join(tempFolder('hub'), 'root');
  mkdirSync(root, { recursive: true });
  const child = spawn(NODE, [CLI, 'hub', 'run', '--root', root], { cwd: root, env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  started.add(child.pid);
  let timer;
  const late = new Promise((_, reject) => {
    // deadline: a hub that never says it is ready fails the run after 60 s instead of hanging it
    timer = setTimeout(() => reject(Error('BLOCKED: the hub (deep hub run --root) printed no ready line within 60 s')), 60_000);
  });
  const line = await Promise.race([firstLine(child, 'deep hub run'), late]).finally(() => clearTimeout(timer));
  const said = JSON.parse(line);
  if (said.ready !== true) throw Error(`BLOCKED: the hub's first line says it isn't ready: ${line}`);
  return { child, root, worktree };
};

const deep = (args, cwd) => new Promise((resolve) => {
  const from = performance.now();
  const child = spawn(NODE, [CLI, ...args], { cwd, env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (d) => { stdout += d; });
  child.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
  // deadline: a deep command that hangs is killed after two minutes and reads as a failure, never as a time
  const timer = setTimeout(() => child.kill('SIGKILL'), COMMAND_MS);
  child.once('close', (code, signal) => {
    clearTimeout(timer);
    resolve({ ms: performance.now() - from, code, signal, stdout, stderr });
  });
});

const lastJson = (text) => {
  for (const line of text.trim().split('\n').reverse()) {
    try { return JSON.parse(line); } catch { continue; }
  }
  return undefined;
};

const freePort = () => new Promise((resolve, reject) => {
  const server = net.createServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

const health = (port) => new Promise((resolve) => {
  const req = http.get({ host: '127.0.0.1', port, path: '/health', timeout: 5000 }, (res) => {
    res.resume();
    resolve(res.statusCode);
  });
  req.on('timeout', () => { req.destroy(); resolve('no answer within 5 s'); });
  req.on('error', (e) => resolve(e.code ?? e.message));
});

const timeRepoOwnStart = async (worktree) => {
  const port = await freePort();
  const from = performance.now();
  const child = spawn('/bin/sh', ['-c', upCommand], { cwd: worktree, env: childEnv({ web: String(port) }), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  started.add(child.pid);
  try {
    let timer;
    const late = new Promise((_, reject) => {
      // deadline: the repo's own start that never listens fails the run after 30 s, the environment's own within
      timer = setTimeout(() => reject(Error('BLOCKED: the repo\'s own start printed no listening line within 30 s')), 30_000);
    });
    await Promise.race([firstLine(child, 'the repo\'s own start'), late]).finally(() => clearTimeout(timer));
    const status = await health(port);
    const ms = performance.now() - from;
    if (status !== 200) throw Error(`BLOCKED: the repo's own start listened, then GET /health answered ${status}, not 200`);
    return ms;
  } finally {
    await stopGroup(child);
  }
};

const envUp = async (worktree) => {
  const ran = await deep(['env', 'up', '--root', hub.root, '--json'], worktree);
  const out = lastJson(ran.stdout);
  if (ran.code !== 0 || out?.status !== 'ready') throw Error(`BLOCKED: deep env up didn't come up ready (exit ${ran.code ?? ran.signal}; stdout ${ran.stdout.trim().slice(0, 800)}; stderr ${ran.stderr.trim().slice(0, 800)})`);
  const status = await health(out.ports.web);
  if (status !== 200) throw Error(`BLOCKED: deep env up said ready on web=${out.ports.web}, and GET /health there answered ${status}`);
  return ran.ms;
};

const envDown = async (worktree) => {
  const ran = await deep(['env', 'down', '--root', hub.root, '--json'], worktree);
  if (ran.code !== 0) throw Error(`deep env down didn't finish clean (exit ${ran.code ?? ran.signal}; stdout ${ran.stdout.trim().slice(0, 800)}; stderr ${ran.stderr.trim().slice(0, 800)})`);
  return ran.ms;
};

const reading = () => ({ load: loadavg()[0], mark: idleMark() });
const closed = ({ load, mark }) => ({ loads: { start: load, end: loadavg()[0] }, idle: idleSince(mark) });

let measuring;
const measured = () => {
  measuring ??= (async () => {
    const worktree = makeWorktree();
    hub = await startHub(worktree);
    await timeRepoOwnStart(worktree);
    await envUp(worktree);
    await envDown(worktree);
    const added = { runs: [], own: [], up: [], loads: [], idle: [] };
    const teardown = { runs: [], loads: [], idle: [] };
    for (let i = 0; i < RUNS; i++) {
      const upRun = reading();
      const own = await timeRepoOwnStart(worktree);
      const up = await envUp(worktree);
      const upRead = closed(upRun);
      added.own.push(own);
      added.up.push(up);
      added.runs.push(Math.max(0, up - own));
      added.loads.push(upRead.loads);
      added.idle.push(upRead.idle);
      const downRun = reading();
      const down = await envDown(worktree);
      const downRead = closed(downRun);
      teardown.runs.push(down);
      teardown.loads.push(downRead.loads);
      teardown.idle.push(downRead.idle);
    }
    return { added, teardown, machine: fingerprint() };
  })();
  return measuring;
};

const shown = (values) => values.map((v) => (v === null ? 'null' : Math.round(v))).join(', ');
const settle = (t, verdict, said) => {
  t.diagnostic(`${AC8}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}; ${said}`);
  if (verdict.status === 'INCONCLUSIVE') { t.skip(`INCONCLUSIVE: ${verdict.reason}; ${said}`); return; }
  assert.equal(verdict.status, 'PASS', `${verdict.status}: ${verdict.reason ?? ''}; ${said}`);
};

test(`${AC8}: deep env up adds under 1 s beyond the repo's own start, on the reference Mac`, { timeout: 900_000 }, async (t) => {
  const { added, machine } = await measured();
  const verdict = judgeLimit({ limit: ADDED_LIMIT_MS, runs: added.runs, fingerprint: machine, loads: added.loads, idle: added.idle });
  settle(t, verdict, `added ms ${shown(added.runs)} (deep env up ${shown(added.up)}; the repo's own start ${shown(added.own)}); idle thousandths ${shown(added.idle)}; one-minute loads ${added.loads.map(({ start, end }) => `${start.toFixed(1)}-${end.toFixed(1)}`).join(', ')}`);
});

test(`${AC8}: deep env down tears the stack down in under 5 s, on the reference Mac`, { timeout: 900_000 }, async (t) => {
  const { teardown, machine } = await measured();
  const verdict = judgeLimit({ limit: TEARDOWN_LIMIT_MS, runs: teardown.runs, fingerprint: machine, loads: teardown.loads, idle: teardown.idle });
  settle(t, verdict, `teardown ms ${shown(teardown.runs)}; idle thousandths ${shown(teardown.idle)}; one-minute loads ${teardown.loads.map(({ start, end }) => `${start.toFixed(1)}-${end.toFixed(1)}`).join(', ')}`);
});
