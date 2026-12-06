import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fingerprint, idleMark, idleSince, parsePeakRss } from '../../../scripts/benchmark.mjs';

const RUNS = 5;
const WARMUP = '64';
const UPDATES = '200';
const MANY = 9;

const [bin, panel] = process.argv.slice(2);
const scratch = mkdtempSync(join(tmpdir(), 'deep-4375-loads-'));
const p95 = (xs) => [...xs].sort((a, b) => a - b)[Math.ceil(0.95 * xs.length) - 1];

function benchUnderTime(panels, name) {
  const out = join(scratch, `${name}.json`);
  const run = spawnSync('/usr/bin/time', ['-l', bin, 'bench', '--panel', panel, '--panels', String(panels), '--warmup', WARMUP, '--updates', UPDATES, '--out', out], { encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (run.status !== 0) throw Error(`deep-panel-runtime bench --panels ${panels} exited ${run.status ?? run.signal}: ${String(run.stderr).slice(-2000)}`);
  const report = JSON.parse(readFileSync(out, 'utf8'));
  return { report, peakBytes: parsePeakRss(run.stderr, 'darwin') };
}

function onePairOfBenches(name) {
  const one = benchUnderTime(1, `${name}-one`);
  const many = benchUnderTime(MANY, `${name}-many`);
  return {
    updateP95Ms: p95(one.report.updateNs) / 1e6,
    nodes: one.report.nodes,
    onePanelPeakBytes: one.peakBytes,
    manyPanelsPeakBytes: many.peakBytes,
    perPanelPeakMb: (many.peakBytes - one.peakBytes) / (MANY - 1) / 1e6,
  };
}

onePairOfBenches('warm-up');
const runs = [], idle = [], loads = [];
for (let k = 0; k < RUNS; k++) {
  const start = loadavg()[0], mark = idleMark();
  runs.push(onePairOfBenches(`run-${k + 1}`));
  idle.push(idleSince(mark));
  loads.push({ start, end: loadavg()[0] });
}
console.log(JSON.stringify({ fingerprint: fingerprint(), runs, idle, loads }));
