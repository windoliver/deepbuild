import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../scripts/benchmark.mjs';

export function judged(current, task, target, limit) {
  const read = current?.targets?.[target];
  const verdict = judgeLimit({ limit, runs: read?.runs, loads: read?.loads, idle: read?.idle, fingerprint: current?.fingerprint });
  const { status, reason } = verdict;
  return { task, status, targets: { [target]: verdict }, ...(status === 'PASS' ? {} : { reason: `${target} ${status}: ${reason}` }) };
}

export function judgeInput(task, target, limit) {
  const { current } = JSON.parse(readFileSync(0, 'utf8'));
  console.log(JSON.stringify(judged(current, task, target, limit)));
}

export const median = (xs) => xs.sort((a, b) => a - b)[xs.length >> 1];

export const fiveRuns = (read) => Array.from({ length: 5 }, () => {
  const mark = idleMark();
  const load = loadavg()[0];
  const value = read(mark.at);
  return { value, idle: idleSince(mark), load: { start: load, end: loadavg()[0] } };
});

export const fiveMedians = (once) => fiveRuns((started) => {
  const times = [];
  while (times.length < 5 || performance.now() - started < 150) times.push(once());
  return median(times);
});

export function report(task, target, readings, round, sizes) {
  const runs = { runs: readings.map((r) => round(r.value)), idle: readings.map((r) => r.idle), loads: readings.map((r) => r.load) };
  console.log(JSON.stringify({ task, fingerprint: fingerprint(), ...sizes, targets: { [target]: runs } }));
}
