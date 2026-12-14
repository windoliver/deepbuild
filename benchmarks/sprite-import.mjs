import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { importSprites } from '../packages/jobs/import/sprites/sprites.mjs';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../scripts/benchmark.mjs';

const RUNS = 5;
const [TARGET, LIMIT] = ['import_ms', 1000];
const MODES = {
  walk: { task: 'sprite-import-tags-slices', file: '2377/walk.aseprite', params: { from: 'sprites' }, wrote: ['slices', 'plays'] },
  layers: { task: 'sprite-import-layers', file: '2378/stack.aseprite', params: { from: 'sprites', layers: 'merge' }, wrote: ['frame.0', 'dropped'] },
};

function judged(current) {
  const TASK = Object.values(MODES).find((m) => m.task === current?.task)?.task;
  if (!TASK) return { task: current?.task ?? null, status: 'BLOCKED', reason: `the report names no task ${Object.values(MODES).map((m) => m.task).join(' or ')}` };
  const read = current?.targets?.[TARGET];
  const verdict = judgeLimit({ limit: LIMIT, runs: read?.runs, loads: read?.loads, idle: read?.idle, fingerprint: current?.fingerprint });
  return { task: TASK, status: verdict.status, targets: { [TARGET]: verdict }, ...(verdict.status === 'PASS' ? {} : { reason: `${TARGET} ${verdict.status}: ${verdict.reason}` }) };
}

const mode = process.argv[2];
if (mode === 'judge') {
  console.log(JSON.stringify(judged(JSON.parse(readFileSync(0, 'utf8')).current)));
} else if (Object.hasOwn(MODES, mode)) {
  const { task: TASK, file, params, wrote } = MODES[mode];
  const FILE = readFileSync(new URL(`../packages/jobs/import/fixtures/${file}`, import.meta.url));
  const once = () => {
    const t = performance.now();
    const out = importSprites(params, FILE);
    const ms = performance.now() - t;
    if (wrote.some((o) => !out[o])) throw Error(`the sprite import wrote no ${wrote.join(' or ')}, so it stops before timing a whole import`);
    return ms;
  };
  once();
  const readings = Array.from({ length: RUNS }, () => {
    const mark = idleMark();
    const load = loadavg()[0];
    const ms = once();
    return { ms, idle: idleSince(mark), load: { start: load, end: loadavg()[0] } };
  });
  console.log(JSON.stringify({ task: TASK, fingerprint: fingerprint(), targets: { [TARGET]: { runs: readings.map((r) => Math.round(r.ms * 1000) / 1000), idle: readings.map((r) => r.idle), loads: readings.map((r) => r.load) } } }));
} else {
  console.error('sprite-import.mjs walk | layers | judge');
  process.exit(1);
}
