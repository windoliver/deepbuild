import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { framesHold } from '../packages/jobs/asset-tools/check/pixel.mjs';
import { encodeRgba } from '../packages/jobs/asset-tools/pixel/png.mjs';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../scripts/benchmark.mjs';

const RUNS = 5;
const TASKS = { 'sprite-frames-sheet': ['sheet_ms', 50], 'sprite-frames-readings': ['readings_ms', 2] };
const [SIDE, FRAMES] = [64, 8];
const LIFTS = [0, 0, 4, 3, 0, 0, 6, 3];
const GROUND = [1, 2, 5, 6];
const PALETTE = JSON.parse(readFileSync(new URL('../packages/jobs/asset-tools/pixel/pixel.json', import.meta.url), 'utf8')).palettes.dawn16;

function run() {
  const rgbs = PALETTE.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  const width = SIDE * FRAMES;
  const rgba = new Uint8Array(width * SIDE * 4);
  const fill = (f, x0, y0, w, h, c) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) rgba.set([...rgbs[c], 255], (y * width + f * SIDE + x) * 4);
  };
  LIFTS.forEach((lift, f) => {
    const stride = [0, 3, 8, 5][f % 4];
    fill(f, 26, 6 - lift + 6, 12, 12, 15);
    fill(f, 22, 18 - lift + 6, 20, 24, 11);
    fill(f, 26 - stride, 42 - lift + 6, 4, 14, 1);
    fill(f, 34 + stride, 42 - lift + 6, 4, 14, 1);
  });
  return encodeRgba(width, SIDE, rgba);
}

function judged(current) {
  const [target, limit] = TASKS[current?.task] ?? [];
  if (!target) return { task: current?.task ?? null, status: 'BLOCKED', reason: `the report names no task of ${Object.keys(TASKS).join(', ')}` };
  const read = current?.targets?.[target];
  const verdict = judgeLimit({ limit, runs: read?.runs, loads: read?.loads, idle: read?.idle, fingerprint: current?.fingerprint });
  return { task: current.task, status: verdict.status, targets: { [target]: verdict }, ...(verdict.status === 'PASS' ? {} : { reason: `${target} ${verdict.status}: ${verdict.reason}` }) };
}

const mode = process.argv[2];
if (mode === 'judge') {
  console.log(JSON.stringify(judged(JSON.parse(readFileSync(0, 'utf8')).current)));
} else if (mode === 'sheet' || mode === 'readings') {
  const sprite = run();
  const timed = (plant) => {
    if (plant) process.env.DEEP_2426_PLANT = plant;
    else delete process.env.DEEP_2426_PLANT;
    const t = performance.now();
    const found = framesHold(sprite, 'dawn16', { ground: GROUND, loop: true, blink_max: 1 });
    const ms = performance.now() - t;
    if (!plant && found.length) throw Error(`sprite.frames fails the benchmark's run, so it stops before reading every frame: ${found.join(' | ')}`);
    return ms;
  };
  const once = mode === 'sheet' ? () => timed() : () => timed() - timed('frames_merge_base_box');
  once();
  const readings = Array.from({ length: RUNS }, () => {
    const mark = idleMark();
    const load = loadavg()[0];
    const taken = [];
    while (taken.length < 5 || performance.now() - mark.at < 150) taken.push(once());
    return { ms: Math.max(0, taken.sort((a, b) => a - b)[taken.length >> 1]), idle: idleSince(mark), load: { start: load, end: loadavg()[0] } };
  });
  delete process.env.DEEP_2426_PLANT;
  const task = mode === 'sheet' ? 'sprite-frames-sheet' : 'sprite-frames-readings';
  const [target] = TASKS[task];
  console.log(JSON.stringify({ task, fingerprint: fingerprint(), frames: FRAMES, side: SIDE, targets: { [target]: { runs: readings.map((r) => Math.round(r.ms * 1000) / 1000), idle: readings.map((r) => r.idle), loads: readings.map((r) => r.load) } } }));
} else {
  console.error('sprite-frames.mjs sheet | readings | judge');
  process.exit(1);
}
