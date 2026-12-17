import { spawnSync } from 'node:child_process';
import { cpus, loadavg } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const LIMIT_MS = 0.5;
const RUNS = 5;
const FRAMES = 300;
const WARM_FRAMES = 30;
const SIZE = '1936x1584';
// deadline: one deep-gpu process opens its device and window and draws 330 frames in seconds; five minutes means it hung
const RUN_LIMIT_MS = 300_000;

const [mode, repo, bin, scene, out] = process.argv.slice(2);
const { fingerprint, idleMark, idleSince, judgeLimit } = await import(pathToFileURL(join(repo, 'scripts', 'benchmark.mjs')).href);

const five = (value) => Array.from({ length: RUNS }, () => value);

function machineCheck(machine) {
  const cores = cpus().length;
  const probe = judgeLimit({ limit: 1, runs: five(0), fingerprint: machine, loads: five({ start: 0, end: 0 }), idle: five(cores * 1000) });
  return { fit: probe.status === 'PASS', reason: probe.reason ?? probe.status, cores, pinned: loadavg()[0], machine };
}

function p95(times) {
  if (!times.length) return null;
  const sorted = [...times].sort((a, b) => a - b);
  return sorted[Math.ceil(0.95 * sorted.length) - 1];
}

function framesCall(from, count) {
  return { call: 'frames', scene, path: 'zero_copy', timings: true, hash: false, from, count };
}

function oneRun() {
  const line = JSON.stringify({ out, calls: [framesCall(0, WARM_FRAMES), framesCall(WARM_FRAMES, FRAMES)] });
  const run = spawnSync(bin, ['run'], {
    cwd: repo,
    input: `${line}\n`,
    encoding: 'utf8',
    maxBuffer: 1 << 30,
    killSignal: 'SIGKILL',
    // deadline: RUN_LIMIT_MS, a hung deep-gpu process
    timeout: RUN_LIMIT_MS,
  });
  const summary = { p95: null, frames: 0, missing: [], paths: [], sizes: [], exit: run.status, problem: '' };
  const last = (run.stdout ?? '').split('\n').filter((l) => l.trim() !== '').at(-1);
  let answer = null;
  try {
    answer = last === undefined ? null : JSON.parse(last);
  } catch {
    answer = null;
  }
  const timed = answer?.replies?.[1];
  if (run.error || run.status !== 0 || answer?.ok !== true || !Array.isArray(timed?.frames)) {
    summary.problem = `deep-gpu run exited ${run.status}${run.error ? ` (${run.error.message})` : ''}, answered ${(last ?? '').slice(0, 1500)}; stderr ${(run.stderr ?? '').slice(-1500)}`;
    return summary;
  }
  const times = [];
  for (const frame of timed.frames) {
    const ms = frame?.draw_ms;
    if (frame?.drawn !== true || typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) summary.missing.push(frame?.frame ?? null);
    else times.push(ms);
    if (!summary.paths.includes(String(frame?.path))) summary.paths.push(String(frame?.path));
    const size = Array.isArray(frame?.size) ? frame.size.join('x') : String(frame?.size);
    if (!summary.sizes.includes(size)) summary.sizes.push(size);
  }
  summary.frames = timed.frames.length;
  summary.p95 = p95(times);
  return summary;
}

if (mode === 'probe') {
  process.stdout.write(`${JSON.stringify(machineCheck(fingerprint()))}\n`);
} else {
  const warm = oneRun();
  const runs = [];
  const loads = [];
  const idle = [];
  for (let k = 0; k < RUNS; k++) {
    const start = loadavg()[0];
    const mark = idleMark();
    runs.push(oneRun());
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0] });
  }
  const machine = fingerprint();
  const check = machineCheck(machine);
  const verdict = judgeLimit({ limit: LIMIT_MS, runs: runs.map((r) => (r.p95 === null ? Number.NaN : r.p95)), fingerprint: machine, loads, idle });
  process.stdout.write(`${JSON.stringify({ ...check, limit: LIMIT_MS, frames: FRAMES, size: SIZE, warm, runs, loads, idle, verdict })}\n`);
}
