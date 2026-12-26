import { readFileSync } from 'node:fs';
import { seamsHold } from '../packages/jobs/asset-tools/check/pixel.mjs';
import { encodeRgba } from '../packages/jobs/asset-tools/pixel/png.mjs';
import { fiveMedians, judgeInput, report } from './one-target.mjs';

const [TASK, TARGET, LIMIT] = ['tiles-seams-200', 'seams_ms', 50];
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

if (process.argv[2] === 'judge') judgeInput(TASK, TARGET, LIMIT);
else {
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
  report(TASK, TARGET, fiveMedians(timed), (ms) => Math.round(ms * 100) / 100, { side: SIDE, tiles: COUNT });
}
