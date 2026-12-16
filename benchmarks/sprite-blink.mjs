import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { framesHold } from '../packages/jobs/asset-tools/check/pixel.mjs';
import { encodeRgba } from '../packages/jobs/meshgen/tool/png.mjs';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../scripts/benchmark.mjs';

const RUNS = 5;
const LIMITS = { blink_ms: 5 };
const [SIDE, FRAMES] = [128, 16];
const PALETTE = JSON.parse(readFileSync(new URL('../packages/jobs/meshgen/tool/pixel.json', import.meta.url), 'utf8')).palettes.dawn16;

function sheet() {
  const rgbs = PALETTE.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  let seed = 2425;
  const next = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0);
  const art = Array.from({ length: SIDE * SIDE }, () => next() % rgbs.length);
  const width = SIDE * FRAMES;
  const rgba = new Uint8Array(width * SIDE * 4);
  for (let f = 0; f < FRAMES; f++) for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const c = next() % 400 === 0 ? (art[y * SIDE + x] + 1) % rgbs.length : art[y * SIDE + x];
    rgba.set([...rgbs[c], 255], (y * width + f * SIDE + x) * 4);
  }
  return encodeRgba(width, SIDE, rgba);
}

if (process.argv[2] === 'judge') {
  const { current } = JSON.parse(readFileSync(0, 'utf8'));
  const read = current?.targets?.blink_ms;
  const targets = { blink_ms: judgeLimit({ limit: LIMITS.blink_ms, runs: read?.runs, loads: read?.loads, idle: read?.idle, fingerprint: current?.fingerprint }) };
  const { status, reason } = targets.blink_ms;
  console.log(JSON.stringify({ task: 'sprite-blink-reading', status, targets, ...(status === 'PASS' ? {} : { reason: `blink_ms ${status}: ${reason}` }) }));
} else {
  const bytes = sheet();
  const timed = (plant) => {
    if (plant) process.env.DEEP_2425_PLANT = plant;
    else delete process.env.DEEP_2425_PLANT;
    const t = performance.now();
    const found = framesHold(bytes, 'dawn16', { loop: true });
    const ms = performance.now() - t;
    if (!plant && !found.some((f) => f.startsWith('sprite.blink'))) throw Error(`sprite.frames read the benchmark's blinking sheet without sprite.blink: ${found.join(' | ')}`);
    return ms;
  };
  timed();
  timed('frames_box_baseline_only');
  const readings = Array.from({ length: RUNS }, () => {
    const mark = idleMark();
    const load = loadavg()[0];
    const added = [];
    while (added.length < 5 || performance.now() - mark.at < 150) added.push(timed() - timed('frames_box_baseline_only'));
    return { ms: Math.max(0, added.sort((a, b) => a - b)[added.length >> 1]), idle: idleSince(mark), load: { start: load, end: loadavg()[0] } };
  });
  delete process.env.DEEP_2425_PLANT;
  const blink_ms = { runs: readings.map((r) => Math.round(r.ms * 100) / 100), idle: readings.map((r) => r.idle), loads: readings.map((r) => r.load) };
  console.log(JSON.stringify({ task: 'sprite-blink-reading', fingerprint: fingerprint(), side: SIDE, frames: FRAMES, targets: { blink_ms } }));
}
