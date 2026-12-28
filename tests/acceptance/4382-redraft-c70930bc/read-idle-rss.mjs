import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fingerprint, idleMark, idleSince } from '../../../scripts/benchmark.mjs';

const RUNS = 5;
const FIRST_FRAME_WAIT_MS = 60_000;
const SETTLE_MS = 5_000;
const IDLE_MS = 20_000;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function residentBytes(pid) {
  const ps = spawnSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' });
  const kib = Number(ps.stdout.trim());
  if (ps.status !== 0 || !Number.isFinite(kib) || kib <= 0) throw Error(`pid ${pid} is not running, so it has no resident size`);
  return kib * 1024;
}

async function stopped(child, exited) {
  if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
  const killer = setTimeout(() => child.kill('SIGKILL'), 5_000);
  await exited;
  clearTimeout(killer);
}

async function launchedIdle({ name, argv }, timed) {
  const sandbox = mkdtempSync(join(tmpdir(), 'deep-4382-c70930bc-home-'));
  const home = join(sandbox, 'home');
  mkdirSync(home);
  const started = performance.now();
  const child = spawn(argv[0], argv.slice(1), { env: { ...process.env, HOME: home }, stdio: ['ignore', 'ignore', 'pipe'] });
  const exited = new Promise((done) => child.on('exit', done));
  let stderr = '';
  let firstFrameMs = null;
  const framed = new Promise((done) => {
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
      if (firstFrameMs === null && /first-frame-ms /.test(stderr)) {
        firstFrameMs = Math.round((performance.now() - started) * 10) / 10;
        done();
      }
    });
  });
  try {
    await Promise.race([framed, exited, sleep(FIRST_FRAME_WAIT_MS)]);
    if (firstFrameMs === null) throw Error(`${name} drew no first frame (${child.exitCode !== null || child.signalCode !== null ? `it ended with ${child.signalCode ?? `exit code ${child.exitCode}`}` : `none in ${FIRST_FRAME_WAIT_MS} ms`}): ${stderr.slice(-1500)}`);
    if (!timed) return null;
    await sleep(SETTLE_MS);
    const load = loadavg()[0];
    const mark = idleMark();
    await sleep(IDLE_MS);
    if (child.exitCode !== null || child.signalCode !== null) throw Error(`${name} ended during its idle window with ${child.signalCode ?? `exit code ${child.exitCode}`}: ${stderr.slice(-1500)}`);
    const rssBytes = residentBytes(child.pid);
    return { rssBytes, idle: idleSince(mark), load: { start: load, end: loadavg()[0] }, firstFrameMs, upMs: Math.round(performance.now() - started) };
  } finally {
    await stopped(child, exited);
    rmSync(sandbox, { recursive: true, force: true });
  }
}

const { programs } = JSON.parse(process.argv[2]);
const readings = Object.fromEntries(programs.map(({ name }) => [name, { runs: [], idle: [], loads: [], firstFrameMs: [], upMs: [] }]));
for (const program of programs) await launchedIdle(program, false);
for (let run = 0; run < RUNS; run += 1) {
  for (const program of programs) {
    const one = await launchedIdle(program, true);
    const into = readings[program.name];
    into.runs.push(one.rssBytes);
    into.idle.push(one.idle);
    into.loads.push(one.load);
    into.firstFrameMs.push(one.firstFrameMs);
    into.upMs.push(one.upMs);
  }
}
console.log(JSON.stringify({ fingerprint: fingerprint(), settleMs: SETTLE_MS, idleMs: IDLE_MS, programs: readings }));
