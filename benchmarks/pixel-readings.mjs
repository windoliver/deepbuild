import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { gridHolds } from '../packages/jobs/asset-tools/check/pixel.mjs';
import { encodeRgba } from '../packages/jobs/meshgen/tool/png.mjs';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../scripts/benchmark.mjs';

const RUNS = 5;
const LIMITS = { readings_ms: 5 };
const [ART, SCALE] = [128, 4];
const SIDE = ART * SCALE;
const PALETTE = JSON.parse(readFileSync(new URL('../packages/jobs/meshgen/tool/pixel.json', import.meta.url), 'utf8')).palettes.dawn16;

function sheet() {
  const rgbs = PALETTE.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  let seed = 2373;
  const next = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0);
  const art = Array.from({ length: ART * ART }, () => next() % rgbs.length);
  const rgba = new Uint8Array(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) rgba.set([...rgbs[art[Math.floor(y / SCALE) * ART + Math.floor(x / SCALE)]], 255], (y * SIDE + x) * 4);
  return encodeRgba(SIDE, SIDE, rgba);
}

if (process.argv[2] === 'judge') {
  const { current } = JSON.parse(readFileSync(0, 'utf8'));
  const read = current?.targets?.readings_ms;
  const targets = { readings_ms: judgeLimit({ limit: LIMITS.readings_ms, runs: read?.runs, loads: read?.loads, idle: read?.idle, fingerprint: current?.fingerprint }) };
  const { status, reason } = targets.readings_ms;
  console.log(JSON.stringify({ task: 'pixel-grid-readings', status, targets, ...(status === 'PASS' ? {} : { reason: `readings_ms ${status}: ${reason}` }) }));
} else {
  const assets = [{ name: 'sheet', bytes: sheet() }];
  const timed = (plant) => {
    if (plant) process.env.DEEP_2373_PLANT = plant;
    else delete process.env.DEEP_2373_PLANT;
    const t = performance.now();
    const found = gridHolds(assets, 'dawn16', 16);
    const ms = performance.now() - t;
    if (!plant && !found.some((f) => f.startsWith('pixel.upscaled'))) throw Error(`pixel.grid read the benchmark's sheet, enlarged ${SCALE} times, without pixel.upscaled: ${found.join(' | ')}`);
    return ms;
  };
  timed();
  timed('grid_colors_alpha_size_only');
  const readings = Array.from({ length: RUNS }, () => {
    const mark = idleMark();
    const load = loadavg()[0];
    const added = [];
    while (added.length < 5 || performance.now() - mark.at < 150) added.push(timed() - timed('grid_colors_alpha_size_only'));
    return { ms: Math.max(0, added.sort((a, b) => a - b)[added.length >> 1]), idle: idleSince(mark), load: { start: load, end: loadavg()[0] } };
  });
  delete process.env.DEEP_2373_PLANT;
  const readings_ms = { runs: readings.map((r) => Math.round(r.ms * 100) / 100), idle: readings.map((r) => r.idle), loads: readings.map((r) => r.load) };
  console.log(JSON.stringify({ task: 'pixel-grid-readings', fingerprint: fingerprint(), side: SIDE, targets: { readings_ms } }));
}
