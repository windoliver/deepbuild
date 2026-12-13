import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { fingerprint, idleMark, idleSince, judgeLimit, references } from '../../../scripts/benchmark.mjs';

export const ID = '#534.e281f3dd';
export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const RUN_MS = 400;

export const PLANTED_LOAD = 2 * os.cpus().length + 1;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
let built = null;

export function logicBin() {
  if (built) return built;
  const target = process.env.CARGO_TARGET_DIR ? resolve(CHECKOUT, process.env.CARGO_TARGET_DIR) : join(CHECKOUT, 'target');
  const env = { ...process.env, ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env.PATH ?? ''}` } : {}) };
  const args = ['build', '--locked', '--release', '-p', 'deep-logic', '--bin', 'deep-logic'];
  // deadline: a cold release build of deep-logic and wasmtime takes minutes; the file's 20-minute cap holds the rest
  const run = spawnSync('cargo', args, { cwd: CHECKOUT, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL' });
  if (run.error || run.status !== 0) throw new Error(`BLOCKED: cargo ${args.join(' ')} failed (${run.error?.message ?? `exit ${run.status}`}): ${(run.stderr ?? '').slice(-3000)}`);
  built = join(target, 'release', 'deep-logic');
  if (!existsSync(built)) throw new Error(`BLOCKED: cargo built no ${built}`);
  return built;
}

function driver(bin) {
  const child = spawn(bin, [], { cwd: CHECKOUT, stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  child.stdin.on('error', () => {});
  const waiting = [];
  createInterface({ input: child.stdout }).on('line', (line) => waiting.shift()?.(line));
  const closed = new Promise((done) => child.on('close', (code, signal) => {
    while (waiting.length) waiting.shift()(null);
    done({ code, signal });
  }));
  const call = (line) => new Promise((done, failed) => {
    const started = performance.now();
    waiting.push((text) => (text === null
      ? failed(new Error(`deep-logic ended before it answered ${line.call}: ${stderr.slice(-2000)}`))
      : done({ reply: JSON.parse(text), ms: performance.now() - started })));
    child.stdin.write(`${JSON.stringify(line)}\n`);
  });
  const end = () => {
    child.stdin.end();
    return closed;
  };
  return { call, end };
}

export const shown = (value) => JSON.stringify(value)?.slice(0, 1500);

export async function answered(d, line) {
  const { reply, ms } = await d.call(line);
  assert.equal(reply?.ok, true, `deep-logic answered ${line.call} with ${shown(reply)}`);
  return { reply, ms };
}

export async function once(work) {
  const d = driver(logicBin());
  try {
    return await work(d);
  } finally {
    await d.end();
  }
}

export async function fiveRuns(work) {
  const runs = [];
  for (let n = 0; n <= 5; n++) {
    const start = os.loadavg()[0];
    const mark = idleMark();
    const reading = await once(work);
    const idle = idleSince(mark);
    const end = os.loadavg()[0];
    if (n > 0) runs.push({ reading, idle, load: { start, end } });
  }
  return runs;
}

export const lasted = (started, count, least) => count >= least && performance.now() - started >= RUN_MS;

export const median = (xs) => {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
};

function unfit(machine, idle) {
  const why = [];
  const reference = references.find((r) => r.model === machine?.model && r.chip === machine?.chip && r.memoryBytes === machine?.memoryBytes);
  if (!reference) why.push(`this machine (${machine?.model ?? 'no model'}, ${machine?.chip ?? 'no chip'}) is not a reference Mac`);
  if (machine?.power !== 'ac') why.push(`power is ${shown(machine?.power ?? null)}, not mains`);
  if (machine?.lowPowerMode !== false) why.push(`Low Power Mode is ${shown(machine?.lowPowerMode ?? null)}`);
  if (machine?.thermalState !== 'nominal') why.push(`the thermal state is ${shown(machine?.thermalState ?? null)}`);
  if (!machine?.macosBuild) why.push('the macOS build is missing');
  idle.forEach((cores, k) => {
    if (!Number.isFinite(cores) || cores < 1000) why.push(`run ${k + 1} left ${shown(cores ?? null)} thousandths of a core idle`);
  });
  return why.join('; ');
}

export function judge(t, what, limit, runs) {
  const machine = fingerprint();
  const readings = runs.map(({ reading }) => reading);
  const idle = runs.map((run) => run.idle);
  const loads = runs.map(({ load }) => load);
  const verdict = judgeLimit({ limit, runs: readings, fingerprint: machine, loads, idle });
  const line = `${ID} ${what}: ${verdict.status}, runs ${readings.map((r) => Number(r.toFixed(4))).join(', ')} against ${limit}; idle ${shown(idle)} thousandths of a core; planted loads ${shown(loads)}${verdict.reason ? `; ${verdict.reason}` : ''}`;
  console.log(line);
  if (verdict.status === 'BLOCKED') throw new Error(`BLOCKED: ${line}`);
  assert.notEqual(verdict.status, 'FAIL', line);
  if (verdict.status === 'INCONCLUSIVE') {
    const within = readings.every((r) => r <= limit);
    const over = readings.every((r) => r > limit * (1 + verdict.margin));
    const why = unfit(machine, idle) || (within || over ? '' : `the five runs are neither all within ${limit} nor all over it by the margin`);
    assert.ok(why !== '', `INCONCLUSIVE on a fit reference Mac with every run leaving a core or more idle and the five runs on one side of the limit, so the judge read the load: ${line}`);
    t.skip(`INCONCLUSIVE: ${why}; ${line}`);
    return;
  }
  assert.equal(verdict.status, 'PASS', line);
}
