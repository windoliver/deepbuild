import { loadavg } from 'node:os';
import { fingerprint, idleMark, idleSince } from '../../../scripts/benchmark.mjs';
import { CORES, probeRun } from '../4402/helpers.mjs';

const RUNS = 5;
const LOADS_A_SIDE = 3;
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const aboveTheMeshes = (reading) => reading.loader_peak_bytes - reading.mesh_bytes;

function oneRun(baseProbe, changeProbe, dir) {
  const base = [], change = [];
  let ownCpu = 0;
  for (let k = 0; k < LOADS_A_SIDE; k++) {
    for (const [probe, into] of [[baseProbe, base], [changeProbe, change]]) {
      const { reading, cpu } = probeRun(probe, ['load', dir]);
      into.push(reading);
      ownCpu += cpu;
    }
  }
  const p50 = (side, read) => median(side.map(read));
  return {
    time: p50(change, (r) => r.ms) / p50(base, (r) => r.ms),
    resident: p50(change, aboveTheMeshes) / p50(base, aboveTheMeshes),
    ownCpu,
    raw: { base, change },
  };
}

function fiveAfterWarmUp(baseProbe, changeProbe, dir) {
  oneRun(baseProbe, changeProbe, dir);
  const time = [], resident = [], idle = [], loads = [], raw = [];
  for (let k = 0; k < RUNS; k++) {
    const start = loadavg()[0], mark = idleMark();
    const run = oneRun(baseProbe, changeProbe, dir);
    const wallSeconds = (performance.now() - mark.at) / 1000;
    const left = idleSince(mark);
    time.push(run.time);
    resident.push(run.resident);
    idle.push(left === null ? null : Math.min(CORES * 1000, left + Math.round((1000 * run.ownCpu) / wallSeconds)));
    loads.push({ start, end: loadavg()[0] });
    raw.push(run.raw);
  }
  return { time: { runs: time, idle, loads }, resident: { runs: resident, idle, loads }, raw };
}

const [baseProbe, changeProbe, dir] = process.argv.slice(2);
if (!baseProbe || !changeProbe || !dir) {
  console.error('usage: measure.mjs <base probe> <change probe> <folder of heavy GLBs>');
  process.exit(2);
}
console.log(JSON.stringify({ fingerprint: fingerprint(), cores: CORES, ...fiveAfterWarmUp(baseProbe, changeProbe, dir) }));
