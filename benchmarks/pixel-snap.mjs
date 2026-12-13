import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { encodeRgba } from '../packages/jobs/meshgen/tool/png.mjs';
import { snapped } from '../packages/jobs/meshgen/tool/pixel.mjs';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../scripts/benchmark.mjs';

const RUNS = 5;
const LIMITS = { snap_ms: 100 };
const [ASKED, BLOCK] = [64, 16];
const SIDE = ASKED * BLOCK;
const PALETTE = JSON.parse(readFileSync(new URL('../packages/jobs/meshgen/tool/pixel.json', import.meta.url), 'utf8')).palettes.dawn16;

function result() {
  const rgbs = PALETTE.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  let seed = 2373;
  const next = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0);
  const sprite = Array.from({ length: ASKED * ASKED }, () => next() % rgbs.length);
  const sharp = new Float64Array(SIDE * SIDE * 3);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) sharp.set(rgbs[sprite[Math.floor(y / BLOCK) * ASKED + Math.floor(x / BLOCK)]], (y * SIDE + x) * 3);
  const across = new Float64Array(sharp.length);
  const at = (x, y) => (Math.min(SIDE - 1, Math.max(0, y)) * SIDE + Math.min(SIDE - 1, Math.max(0, x))) * 3;
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) for (let c = 0; c < 3; c++) across[(y * SIDE + x) * 3 + c] = (sharp[at(x - 1, y) + c] + sharp[at(x, y) + c] + sharp[at(x + 1, y) + c]) / 3;
  const rgba = new Uint8Array(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    for (let c = 0; c < 3; c++) rgba[(y * SIDE + x) * 4 + c] = Math.min(255, Math.max(0, Math.round((across[at(x, y - 1) + c] + across[at(x, y) + c] + across[at(x, y + 1) + c]) / 3) + (next() % 5) - 2));
    rgba[(y * SIDE + x) * 4 + 3] = 255;
  }
  return encodeRgba(SIDE, SIDE, rgba);
}

if (process.argv[2] === 'judge') {
  const { current } = JSON.parse(readFileSync(0, 'utf8'));
  const read = current?.targets?.snap_ms;
  const targets = { snap_ms: judgeLimit({ limit: LIMITS.snap_ms, runs: read?.runs, loads: read?.loads, idle: read?.idle, fingerprint: current?.fingerprint }) };
  const { status, reason } = targets.snap_ms;
  console.log(JSON.stringify({ task: 'pixel-snap-1024', status, targets, ...(status === 'PASS' ? {} : { reason: `snap_ms ${status}: ${reason}` }) }));
} else {
  const bytes = result();
  const snap = () => {
    const t = performance.now();
    const made = snapped(bytes, [ASKED, ASKED], 'dawn16');
    if (!made.bytes) throw Error(`the snap refused the benchmark's result: ${made.refused}`);
    return performance.now() - t;
  };
  snap();
  const readings = Array.from({ length: RUNS }, () => {
    const mark = idleMark();
    const load = loadavg()[0];
    const times = [];
    while (times.length < 5 || performance.now() - mark.at < 150) times.push(snap());
    return { ms: times.sort((a, b) => a - b)[times.length >> 1], idle: idleSince(mark), load: { start: load, end: loadavg()[0] } };
  });
  const snap_ms = { runs: readings.map((r) => Math.round(r.ms)), idle: readings.map((r) => r.idle), loads: readings.map((r) => r.load) };
  console.log(JSON.stringify({ task: 'pixel-snap-1024', fingerprint: fingerprint(), bytes: bytes.length, targets: { snap_ms } }));
}
