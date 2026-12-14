import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { seamsHold } from '../packages/jobs/asset-tools/check/pixel.mjs';
import { encodeRgba } from '../packages/jobs/asset-tools/pixel/png.mjs';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../scripts/benchmark.mjs';

const RUNS = 5;
const LIMITS = { seams_ms: 50 };
const [SIDE, COUNT] = [16, 200];
const PALETTE = JSON.parse(readFileSync(new URL('../packages/jobs/asset-tools/pixel/pixel.json', import.meta.url), 'utf8')).palettes.dawn16;

function tiles() {
  const rgbs = PALETTE.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  let seed = 2374;
  const next = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let z = Math.imul(seed ^ (seed >>> 15), seed | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return (z ^ (z >>> 14)) >>> 0;
  };
  return Object.fromEntries(Array.from({ length: COUNT }, (_, t) => {
    const rgba = new Uint8Array(SIDE * SIDE * 4);
    for (let i = 0; i < SIDE * SIDE; i++) rgba.set([...rgbs[next() % rgbs.length], 255], i * 4);
    return [`tile${t}`, encodeRgba(SIDE, SIDE, rgba)];
  }));
}

if (process.argv[2] === 'judge') {
  const { current } = JSON.parse(readFileSync(0, 'utf8'));
  const read = current?.targets?.seams_ms;
  const targets = { seams_ms: judgeLimit({ limit: LIMITS.seams_ms, runs: read?.runs, loads: read?.loads, idle: read?.idle, fingerprint: current?.fingerprint }) };
  const { status, reason } = targets.seams_ms;
  console.log(JSON.stringify({ task: 'tiles-seams-200', status, targets, ...(status === 'PASS' ? {} : { reason: `seams_ms ${status}: ${reason}` }) }));
} else {
  const set = tiles();
  const bases = Object.keys(set);
  const timed = () => {
    const t = performance.now();
    const held = seamsHold(set, { bases, wrap: 'both' });
    const ms = performance.now() - t;
    if (Object.keys(held.readings).length !== COUNT * 6) throw Error(`tiles.seams read ${Object.keys(held.readings).length} of the ${COUNT * 6} readings of ${COUNT} tiles`);
    return ms;
  };
  timed();
  const readings = Array.from({ length: RUNS }, () => {
    const mark = idleMark();
    const load = loadavg()[0];
    const taken = [];
    while (taken.length < 5 || performance.now() - mark.at < 150) taken.push(timed());
    return { ms: taken.sort((a, b) => a - b)[taken.length >> 1], idle: idleSince(mark), load: { start: load, end: loadavg()[0] } };
  });
  const seams_ms = { runs: readings.map((r) => Math.round(r.ms * 100) / 100), idle: readings.map((r) => r.idle), loads: readings.map((r) => r.load) };
  console.log(JSON.stringify({ task: 'tiles-seams-200', fingerprint: fingerprint(), side: SIDE, tiles: COUNT, targets: { seams_ms } }));
}
