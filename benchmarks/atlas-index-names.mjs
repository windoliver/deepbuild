import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { idleMark, idleSince } from '../scripts/benchmark.mjs';
import { judgeOrMeasure, judgeRelease, timeRelease } from './release-task.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const TASK = 'atlas-index-names';
const BIN = 'deep-canvas-render';
const N = 65_536;
const ATLAS = 'a'.repeat(64);
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const names = Array.from({ length: N }, (_, k) => `t${String(k).padStart(5, '0')}`);
const index = Buffer.from(`${JSON.stringify({ ...Object.fromEntries(names.map((n, k) => [n, k])), atlas: ATLAS })}\n`);
const sha = createHash('sha256').update(index).digest('hex');
const numbers = () => {
  const b = Buffer.alloc(2 * N);
  names.forEach((_, k) => b.writeUInt16LE(k, 2 * k));
  return { dtype: 'u16', len: N, data: b.toString('base64') };
};

function doc(tile) {
  const set = { id: 'tiles', kind: 'marks@1', name: 'tiles', order: 'a1', params: { mark: 'image', n: N, atlas: { asset: ATLAS, index: sha, cell: [1, 1], padding: 0 }, grid: { shape: 'square', cell: [1, 1], size: [256, 256] }, columns: { tile } } };
  return { format: 1, id: TASK, profile: 'figure', title: TASK, description: 'The #2387 budget fixture.', size: [256, 256], items: { tiles: set } };
}

function checkMs(store, tile) {
  const t0 = process.hrtime.bigint();
  const out = spawnSync(join(root, 'target', 'release', BIN), ['check'], { input: `${JSON.stringify({ doc: doc(tile), store })}\n`, encoding: 'utf8', maxBuffer: 1 << 28 });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  if (out.status !== 0 || !out.stdout.includes('"ok"')) throw Error(`${BIN} check exited ${out.status}: ${(out.stdout || out.stderr).slice(0, 1500)}`);
  return ms;
}

function once(store) {
  const loadStart = loadavg()[0], mark = idleMark();
  const plain = median([0, 1, 2].map(() => checkMs(store, numbers())));
  const named = median([0, 1, 2].map(() => checkMs(store, { dtype: 'str', len: N, data: names })));
  return { numbers_ms: plain, names_ms: named, resolve_ms: named - plain, loadStart, loadEnd: loadavg()[0], idle: idleSince(mark) };
}

function measure() {
  const store = mkdtempSync(join(tmpdir(), 'deep-2387-names-'));
  try {
    writeFileSync(join(store, sha), index);
    timeRelease(TASK, ['-p', 'deep-marks-render', '--bin', BIN], () => once(store));
  } finally {
    rmSync(store, { recursive: true, force: true });
  }
}

judgeOrMeasure(TASK, (current) => judgeRelease(TASK, current), measure);
