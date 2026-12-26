import { readFileSync } from 'node:fs';
import { encodeRgba } from '../packages/jobs/meshgen/tool/png.mjs';
import { reduced } from '../packages/jobs/meshgen/tool/pixel.mjs';
import { fiveMedians, judgeInput, report } from './one-target.mjs';

const [TASK, TARGET, LIMIT] = ['pixel-reduce-1024', 'reduce_ms', 100];
const [ASKED, SIDE] = [64, 1024];
const PALETTE = JSON.parse(readFileSync(new URL('../packages/jobs/meshgen/tool/pixel.json', import.meta.url), 'utf8')).palettes.dawn16;

function result() {
  const rgbs = PALETTE.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  let seed = 2423;
  const next = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0);
  const shapes = Array.from({ length: 24 }, () => ({ x: 128 + (next() % 768), y: 128 + (next() % 768), r: 24 + (next() % 160), color: rgbs[next() % rgbs.length] }));
  const sharp = new Float64Array(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const shape = shapes.findLast((s) => (x + 0.5 - s.x) ** 2 + (y + 0.5 - s.y) ** 2 < s.r ** 2);
    if (shape) sharp.set([...shape.color, 255], (y * SIDE + x) * 4);
  }
  const at = (x, y) => (Math.min(SIDE - 1, Math.max(0, y)) * SIDE + Math.min(SIDE - 1, Math.max(0, x))) * 4;
  const across = new Float64Array(sharp.length);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) for (let c = 0; c < 4; c++) across[(y * SIDE + x) * 4 + c] = (sharp[at(x - 1, y) + c] + sharp[at(x, y) + c] + sharp[at(x + 1, y) + c]) / 3;
  const rgba = new Uint8Array(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) for (let c = 0; c < 4; c++) {
    const soft = Math.round((across[at(x, y - 1) + c] + across[at(x, y) + c] + across[at(x, y + 1) + c]) / 3);
    rgba[(y * SIDE + x) * 4 + c] = Math.min(255, Math.max(0, c < 3 ? soft + (next() % 5) - 2 : soft));
  }
  return encodeRgba(SIDE, SIDE, rgba);
}

if (process.argv[2] === 'judge') judgeInput(TASK, TARGET, LIMIT);
else {
  const bytes = result();
  const reduce = () => {
    const t = performance.now();
    const made = reduced(bytes, [ASKED, ASKED], { palette: 'dawn16' }, { plant: process.env.DEEP_HUB_PLANT });
    if (!made.bytes) throw Error(`the reduce refused the benchmark's result: ${made.refused}`);
    return performance.now() - t;
  };
  reduce();
  report(TASK, TARGET, fiveMedians(reduce), Math.round, { bytes: bytes.length });
}
