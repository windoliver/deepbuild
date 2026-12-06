import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [app, ...args] = process.argv.slice(2);
if (!app) throw Error('usage: node docs/spikes/4382/measure.mjs <release binary> [args...]');
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const runs = 5;

function coldStart() {
  return new Promise((done, fail) => {
    const started = performance.now();
    const child = spawn(app, args, { env: { ...process.env, DEEP_APP_EXIT_AFTER_FIRST_FRAME: '1' }, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '', ms = null;
    const timer = setTimeout(() => {
      child.kill();
      setTimeout(() => child.kill('SIGKILL'), 5000).unref();
    }, 30000);
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
      if (ms === null && /first-frame-ms /.test(stderr)) ms = performance.now() - started;
    });
    child.on('error', fail);
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (ms === null) fail(Error(`no first frame: ${stderr}`));
      else if (code !== 0 || signal) fail(Error(`the app ended with ${signal ?? `exit code ${code}`} after its first frame: ${stderr}`));
      else done(Math.round(ms * 10) / 10);
    });
  });
}

function cpuSeconds(pid) {
  const ps = spawnSync('ps', ['-o', 'time=,rss=', '-p', String(pid)], { encoding: 'utf8' });
  const [time, rss] = ps.stdout.trim().split(/\s+/);
  if (ps.status !== 0 || !time || !rss) throw Error(`the app (pid ${pid}) is not running`);
  const [days, clock] = time.includes('-') ? time.split('-') : ['0', time];
  const parts = clock.split(':').map(Number);
  return { cpu: Number(days) * 86400 + parts.reduce((total, part) => total * 60 + part, 0), rssBytes: Number(rss) * 1024 };
}

async function idle() {
  const child = spawn(app, args, { env: { ...process.env, DEEP_SHELL_LOG_FRAMES: '1' }, stdio: ['ignore', 'ignore', 'pipe'] });
  let frames = 0, counting = false;
  child.stderr.on('data', (chunk) => {
    if (counting) frames += (String(chunk).match(/^frame /gm) ?? []).length;
  });
  const exited = new Promise((done) => child.on('exit', done));
  try {
    await sleep(5000);
    counting = true;
    const start = cpuSeconds(child.pid);
    await sleep(20000);
    const end = cpuSeconds(child.pid);
    if (child.exitCode !== null || child.signalCode !== null) throw Error('the app exited during the idle window');
    return { cpuPercent: ((end.cpu - start.cpu) / 20) * 100, rssBytes: end.rssBytes, frames };
  } finally {
    child.kill();
    await exited;
  }
}

const directory = mkdtempSync(join(tmpdir(), 'deep-shell-'));
try {
  const stripped = join(directory, 'app');
  copyFileSync(app, stripped);
  const strip = spawnSync('strip', [stripped], { encoding: 'utf8' });
  if (strip.status !== 0) throw Error(`strip failed: ${strip.error?.message ?? strip.stderr}`);
  const therm = spawnSync('pmset', ['-g', 'therm'], { encoding: 'utf8' }).stdout.trim();
  const load = spawnSync('sysctl', ['-n', 'vm.loadavg'], { encoding: 'utf8' }).stdout.trim();
  const result = { app: app.replace(process.env.HOME, '~'), load, therm, firstLaunchMs: await coldStart(), coldStartMs: [], idleCpuPercent: [], idleFrames: [], memoryBytes: [], strippedBytes: statSync(stripped).size };
  for (let run = 0; run < runs; run++) {
    result.coldStartMs.push(await coldStart());
    const { cpuPercent, rssBytes, frames } = await idle();
    result.idleCpuPercent.push(Math.round(cpuPercent * 100) / 100);
    result.idleFrames.push(frames);
    result.memoryBytes.push(rssBytes);
  }
  console.log(JSON.stringify(result, null, 2));
} finally {
  rmSync(directory, { recursive: true, force: true });
}
