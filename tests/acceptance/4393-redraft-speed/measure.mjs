import { rmSync } from 'node:fs';
import { loadavg } from 'node:os';
import { fingerprint, idleMark, idleSince } from '../../../scripts/benchmark.mjs';
import { CORES, FIELDS, VERTICES, lastJson, ran, scratch, threadEnv, writtenLines } from '../4393/helpers.mjs';
import { STAGES, withBuilds } from '../4393/stages.mjs';

const RUNS = 5;
const ROUNDS = '7';
const TIMED_STAGES = [
  'deep-show scene3d build, 10,000 items',
  'deep-replica --chrome-fx-check, the #1436 chrome-fx@1 pack on the CPU interpreter',
];
const CAP_THREADS = 4;

function fiveAfterWarmUp(once) {
  once();
  const runs = [], idle = [], loads = [];
  for (let k = 0; k < RUNS; k++) {
    const start = loadavg()[0], mark = idleMark();
    const { value, ownCpuSeconds = 0 } = once();
    const wallSeconds = (performance.now() - mark.at) / 1000;
    const left = idleSince(mark);
    runs.push(value);
    idle.push(left === null ? null : Math.min(CORES * 1000, left + Math.round((1000 * ownCpuSeconds) / wallSeconds)));
    loads.push({ start, end: loadavg()[0] });
  }
  return { runs, idle, loads };
}

function exprReadings(baseProbe, changeProbe) {
  const dir = scratch('timing');
  try {
    const fields = writtenLines(dir, 'fields.txt', FIELDS);
    const p50 = (probe, mode) => lastJson(ran(probe, ['time', mode, fields, String(VERTICES), ROUNDS], { env: threadEnv(1) }).stdout);
    const taken = fiveAfterWarmUp(() => ({ value: { base: p50(baseProbe, 'scalar'), scalar: p50(changeProbe, 'scalar'), batch: p50(changeProbe, 'batch') } }));
    const share = (key) => taken.runs.map((r) => r[key].p50_ns / r.base.p50_ns);
    return { scalar: { ...taken, runs: share('scalar') }, batch: { ...taken, runs: share('batch') }, raw: taken.runs };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function blockedOr(read) {
  try {
    return read();
  } catch (error) {
    return { blocked: error.message.slice(0, 1500) };
  }
}

function stageReadings(stages, against) {
  return Object.fromEntries(TIMED_STAGES.map((name) => [name, blockedOr(() => {
    const raw = [];
    const taken = fiveAfterWarmUp(() => {
      const one = stages[name](threadEnv(1));
      const many = stages[name](threadEnv(against));
      raw.push({ one: one.ms, many: many.ms });
      return { value: many.ms / one.ms, ownCpuSeconds: one.cpu + many.cpu };
    });
    return { ...taken, raw };
  })]));
}

function capReadings(stages, extra) {
  return Object.fromEntries(TIMED_STAGES.map((name) => [name, blockedOr(() => {
    const env = threadEnv(CAP_THREADS, extra);
    return [0, 1, 2].map(() => {
      const reading = stages[name](env);
      return reading.cpu / reading.real;
    });
  })]));
}

const [mode, ...rest] = process.argv.slice(2);
const option = (key) => rest.find((arg) => arg.startsWith(`${key}=`))?.slice(key.length + 1);
const stages = withBuilds(STAGES, Object.fromEntries((option('failed') ?? '').split(',').filter(Boolean).map((bin) => [bin, 'its release build failed before this run'])));
const machine = fingerprint();
if (mode === 'expr') {
  const [baseProbe, changeProbe] = rest;
  console.log(JSON.stringify({ fingerprint: machine, cores: CORES, ...exprReadings(baseProbe, changeProbe) }));
} else if (mode === 'stages') {
  const against = Number(option('against') ?? CORES);
  console.log(JSON.stringify({ fingerprint: machine, cores: CORES, against, stages: stageReadings(stages, against) }));
} else if (mode === 'cap') {
  const extra = option('plant') ? { DEEP_THREADS_PLANT: option('plant') } : {};
  console.log(JSON.stringify({ fingerprint: machine, cores: CORES, threads: CAP_THREADS, cap: capReadings(stages, extra) }));
} else {
  console.error('usage: measure.mjs expr <base probe> <change probe> | stages [against=<threads>] [failed=<bins>] | cap [plant=<name>] [failed=<bins>]');
  process.exit(2);
}
