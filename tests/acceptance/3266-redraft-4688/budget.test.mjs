import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { READINGS, SPAN_S, filmDocument, motionCheck } from './film.mjs';
import { checkTimes, presented, releaseShow, run, scenarioOf } from './show.mjs';

const ID = '#3266.04c06af1';
const LIMIT_MS = 20;
const RUNS = 5;
const REQUIREMENTS = 8;
const RUN_SPAN_MS = 500;
const MOST_PROCESSES = 40;
const IDLE_CORE = 1000;

const os = createRequire(import.meta.url)('node:os');
const CORES = os.cpus().length;
const PLANTED_LOAD = 4 * Math.max(1, CORES) + 1;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();
const { fingerprint, idleMark, idleSince, judgeLimit } = await import('../../../scripts/benchmark.mjs');

const document = filmDocument();
const check = motionCheck();

function onePass(bin, scratch) {
  const evidence = mkdtempSync(join(scratch, 'evidence-'));
  try {
    const [shown, judged] = run(bin, scenarioOf(evidence, document, check, REQUIREMENTS));
    presented(shown);
    return checkTimes(judged, REQUIREMENTS, READINGS);
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

// deadline: the release build, one warm-up and five runs; well under the lane's 20-minute cap on a reference Mac.
test(`${ID} 64 readings over a 60 s film read in under 20 ms, on the reference Mac in the local preflight`, { timeout: 1_080_000 }, (t) => {
  assert.equal(check.expect.length, READINGS, 'the check states 64 readings');
  assert.deepEqual(check.over, ['0s', `${SPAN_S}s`], 'the readings are over the whole 60 s film');
  const scratch = mkdtempSync(join(tmpdir(), 'deep-3266-budget-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const bin = releaseShow(scratch);

  const warmStart = performance.now();
  onePass(bin, scratch);
  const warmMs = performance.now() - warmStart;
  const processes = Math.min(MOST_PROCESSES, Math.max(1, Math.ceil(RUN_SPAN_MS / Math.max(1, warmMs))));

  const runs = [];
  const loads = [];
  const idle = [];
  for (let k = 0; k < RUNS; k++) {
    const start = os.loadavg()[0];
    const mark = idleMark();
    const times = [];
    for (let p = 0; p < processes; p++) times.push(...onePass(bin, scratch));
    idle.push(idleSince(mark));
    loads.push({ start, end: os.loadavg()[0] });
    runs.push(mean(times));
  }

  const machine = fingerprint();
  const verdict = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
  const fitness = judgeLimit({
    limit: LIMIT_MS, runs: Array.from({ length: RUNS }, () => 0), fingerprint: machine,
    loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })), idle: Array.from({ length: RUNS }, () => IDLE_CORE),
  });
  const fit = fitness.status === 'PASS';
  const idleWhole = idle.every((cores) => typeof cores === 'number' && Number.isFinite(cores) && cores >= IDLE_CORE);
  const shown = `${READINGS} readings over a ${SPAN_S} s film, mean check_ms per run of ${processes} process(es) x ${REQUIREMENTS} requirements: ${runs.map((x) => x.toFixed(3)).join(', ')} against ${LIMIT_MS} ms; cores idle over each run (thousandths): ${idle.join(', ')}; planted one-minute load ${PLANTED_LOAD} on ${CORES} cores; fit reference Mac: ${fit} -> ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  t.diagnostic(`${ID} ${shown}`);

  assert.ok(['PASS', 'FAIL', 'INCONCLUSIVE'].includes(verdict.status), `the judge reads a verdict: ${JSON.stringify(verdict)}`);
  assert.notEqual(verdict.status, 'FAIL', shown);
  if (verdict.status === 'PASS') return;
  if (fit && idleWhole) assert.equal(verdict.status, 'PASS', `a fit reference Mac with one core or more idle over every run reads INCONCLUSIVE: ${shown}`);
  t.skip(`INCONCLUSIVE ${shown}`);
});
