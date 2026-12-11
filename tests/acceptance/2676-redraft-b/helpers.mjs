import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const AC5 = '#2676.21908497';
export const MESSAGES_PER_SECOND = 2_000;
export const INSTRUCTIONS_PER_SECOND_UNDER = 1_000_000;
export const SETTLE_MS = 15_000;
export const READ_MS = 60_000;

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
export const loadReading = () => `1-minute load ${loadavg()[0].toFixed(1)} on ${availableParallelism()} cores`;

export function alive(pid) {
  try { process.kill(pid, 0); } catch (error) { return error.code === 'EPERM'; }
  const stat = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();
  return stat !== '' && !stat.startsWith('Z');
}

export function hubEnv(home) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(DEEP_|CLAUDE|GIT_|XDG_|OTEL_)/.test(key) && key !== 'NODE_OPTIONS') env[key] = value;
  return { ...env, HOME: home, LC_ALL: 'C' };
}

export async function startHub() {
  if (!existsSync(CLI)) throw Error('BLOCKED: an unbuilt checkout: packages/cli/dist/main.js is missing');
  const tmp = realpathSync(mkdtempSync('/tmp/dh2676b-'));
  const home = join(tmp, 'home');
  mkdirSync(home);
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: REPO, env: hubEnv(home), stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (d) => (said += d));
  const ready = await new Promise((resolve) => {
    let head = '';
    const timer = setTimeout(() => resolve(false), 120_000);
    child.stdout.setEncoding('utf8').on('data', (d) => {
      head += d;
      if (head.includes('\n')) { clearTimeout(timer); try { resolve(JSON.parse(head.split('\n')[0]).ready === true); } catch { resolve(false); } }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(false); });
  });
  const hub = { pid: child.pid, child, tmp, said: () => said.replaceAll(tmp, '<tmp>') };
  if (!ready) {
    await stopHub(hub, []);
    throw Error(`BLOCKED: the hub never said it was ready: ${hub.said().slice(0, 1500)}`);
  }
  return hub;
}

export async function stopHub(hub, streams) {
  if (alive(hub.pid)) try { process.kill(hub.pid, 'SIGKILL'); } catch { }
  for (const { pid } of streams) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { }
  rmSync(hub.tmp, { recursive: true, force: true });
}

export function reportStreamsOf(hubPid) {
  return spawnSync('ps', ['-A', '-ww', '-o', 'pid=,ppid=,command='], { encoding: 'utf8' }).stdout.split('\n')
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line))
    .filter((m) => m && Number(m[2]) === hubPid && m[3].includes('/usr/bin/log stream'))
    .map((m) => ({ pid: Number(m[1]), command: m[3] }));
}

export async function keptReportStreams(hubPid) {
  let streams = reportStreamsOf(hubPid);
  for (const until = Date.now() + 30_000; streams.length !== 1 && Date.now() < until; streams = reportStreamsOf(hubPid)) await sleep(500);
  return streams;
}

export function writeSystemLog(perSecond) {
  const tag = `deepbuild-2676b-${process.pid}`;
  const logger = spawn('/usr/bin/logger', [], { stdio: ['pipe', 'ignore', 'ignore'] });
  const seen = spawn('/usr/bin/log', ['stream', '--style', 'ndjson', '--predicate', `process == "logger" AND eventMessage BEGINSWITH "${tag}"`], { stdio: ['ignore', 'pipe', 'ignore'] });
  let counted = 0;
  let counting = false;
  let rest = '';
  seen.stdout.setEncoding('utf8').on('data', (d) => {
    const lines = (rest + d).split('\n');
    rest = lines.pop();
    if (counting) counted += lines.filter((line) => line.includes(tag)).length;
  });
  const from = performance.now();
  let written = 0;
  const timer = setInterval(() => {
    const due = Math.floor(((performance.now() - from) / 1000) * perSecond);
    let text = '';
    for (; written < due; written++) text += `${tag} ${written}\n`;
    if (text) logger.stdin.write(text);
  }, 20);
  return {
    count() { counting = true; counted = 0; return () => counted; },
    stop() {
      clearInterval(timer);
      logger.stdin.end();
      for (const p of [logger, seen]) if (p.pid && alive(p.pid)) try { p.kill('SIGTERM'); } catch { }
    },
  };
}
