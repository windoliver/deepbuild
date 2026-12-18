import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { encodeRgba } from '../packages/jobs/meshgen/tool/png.mjs';
import { snapper } from '../packages/jobs/meshgen/tool/pixel.mjs';
import { HOLD } from '../packages/jobs/meshgen/tool/hold.mjs';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../scripts/benchmark.mjs';

const RUNS = 5;
const LIMITS = { hold_added: 0.2 };
const [ASKED, BLOCK, FRAMES] = [64, 4, 24];
const SIDE = ASKED * BLOCK;
const PALETTE = JSON.parse(readFileSync(new URL('../packages/jobs/meshgen/tool/pixel.json', import.meta.url), 'utf8')).palettes.dawn16;

function result() {
  const rgbs = PALETTE.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  let seed = 2425;
  const next = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0);
  const sprite = Array.from({ length: ASKED * ASKED }, () => next() % rgbs.length);
  return Array.from({ length: FRAMES }, (_, f) => {
    const rgba = new Uint8Array(SIDE * SIDE * 4);
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
      const [bx, by] = [Math.floor(x / BLOCK), Math.floor(y / BLOCK)];
      const c = rgbs[sprite[by * ASKED + ((bx + (by < ASKED / 2 ? f >> 2 : 0)) % ASKED)]];
      for (let k = 0; k < 3; k++) rgba[(y * SIDE + x) * 4 + k] = Math.min(255, Math.max(0, c[k] + (next() % 7) - 3));
      rgba[(y * SIDE + x) * 4 + 3] = 255;
    }
    return encodeRgba(SIDE, SIDE, rgba);
  });
}

if (process.argv[2] === 'judge') {
  const { current } = JSON.parse(readFileSync(0, 'utf8'));
  const read = current?.targets?.hold_added;
  const targets = { hold_added: judgeLimit({ limit: LIMITS.hold_added, runs: read?.runs, loads: read?.loads, idle: read?.idle, fingerprint: current?.fingerprint }) };
  const { status, reason } = targets.hold_added;
  console.log(JSON.stringify({ task: 'pixel-hold-24', status, targets, ...(status === 'PASS' ? {} : { reason: `hold_added ${status}: ${reason}` }) }));
} else {
  const frames = result();
  const snapAll = (hold) => {
    const t = performance.now();
    const { snap } = snapper([ASKED, ASKED], 'dawn16', { hold });
    for (const [i, bytes] of frames.entries()) if (!snap(bytes, `frame.${i}`).bytes) throw Error(`the snap refused the benchmark's frame.${i}`);
    return performance.now() - t;
  };
  snapAll(HOLD);
  snapAll(0);
  const readings = Array.from({ length: RUNS }, () => {
    const mark = idleMark();
    const load = loadavg()[0];
    const [held, alone] = [[], []];
    while (held.length < 3 || performance.now() - mark.at < 500) { held.push(snapAll(HOLD)); alone.push(snapAll(0)); }
    const median = (xs) => xs.sort((a, b) => a - b)[xs.length >> 1];
    return { share: Math.max(0, median(held) / median(alone) - 1), idle: idleSince(mark), load: { start: load, end: loadavg()[0] } };
  });
  const hold_added = { runs: readings.map((r) => Math.round(r.share * 1000) / 1000), idle: readings.map((r) => r.idle), loads: readings.map((r) => r.load) };
  console.log(JSON.stringify({ task: 'pixel-hold-24', fingerprint: fingerprint(), frames: FRAMES, side: SIDE, targets: { hold_added } }));
}
