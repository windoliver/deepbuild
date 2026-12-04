import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { idleMark, idleSince } from '../scripts/benchmark.mjs';

const SIZE = [1920, 1080];
const WARM_FRAMES = 30;
const TIMED_FRAMES = 300;
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

export async function readingLens({ root, release, once, runs }) {
  const fingerprint = release('deep-gpu-layer', 'deep-gpu');
  const { BLOCKS, bookDocument, frameOfTexel } = await import(join(root, 'tests', 'acceptance', '1184', 'page.ts'));
  const look2d = JSON.parse(readFileSync(join(root, 'tests', 'acceptance', '465', 'fixtures', 'look.json'), 'utf8'));
  const look = { ...look2d, id: 'desk-1184', basis: 'physical', palette: { ...look2d.palette, graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', lagoon: '#1aa3c8' },
    roles: { ...look2d.roles, ground: 'stone', ink: 'graphite', muted: 'slate', accent: 'lagoon' }, tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' } };
  const dir = mkdtempSync(join(tmpdir(), 'deep-canvas-bench-'));
  try {
    const doc = join(dir, 'book.json');
    writeFileSync(doc, JSON.stringify(bookDocument({ id: 'book-budget', reading: 'lens', lens: { zoom: 2, radius: 72, card_size: 13 }, pencilRolls: true, span: 12, fps: 30 })));
    const side = (pointer) => ({ call: 'view3d', doc, look, size: SIZE, fps: 30, frames: WARM_FRAMES + TIMED_FRAMES, timings: true, ...(pointer ? { viewer: [{ frame: 0, pointer }] } : {}) });
    const calls = [side(null), side(frameOfTexel(BLOCKS[1].centre))];
    const measured = runs(() => {
      const loadStart = loadavg()[0], mark = idleMark();
      const answer = once('deep-gpu', ['run'], { out: dir, calls });
      if (answer.ok !== true || answer.replies.some((r) => r.code || !Array.isArray(r.frames))) throw Error(`deep-gpu answered ${JSON.stringify(answer).slice(0, 1500)}`);
      const [plain, lensed] = answer.replies.map((r) => {
        const timed = r.frames.slice(WARM_FRAMES);
        return { gpu: median(timed.map((f) => f.gpu_ms)), cpu: median(timed.map((f) => f.cpu_ms)) };
      });
      return { lens_gpu_ms: Math.max(0, lensed.gpu - plain.gpu), lens_cpu_ms: Math.max(0, lensed.cpu - plain.cpu), plain_gpu_ms: plain.gpu, plain_cpu_ms: plain.cpu, loadStart, loadEnd: loadavg()[0], idle: idleSince(mark) };
    });
    console.log(JSON.stringify({ task: 'canvas-reading-lens', fingerprint, runs: measured }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
