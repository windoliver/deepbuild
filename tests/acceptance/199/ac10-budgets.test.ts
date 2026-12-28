import { loadavg } from 'node:os';
import { describe, expect, it } from 'vitest';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../../../scripts/benchmark.mjs';
import { chunksOf, type V3 } from './formula.ts';
import { ITEM, SLOW, channels, framesOf, inconclusive, meshItem, none, reading, requireMetal, runGpu, sceneDoc, stepped, useBin, useFolder, viewCall, type JsonObject } from './helpers.ts';
import { FLYOVER, MIB, flyover, useBuilt } from './terrain.ts';
import { FIELD, grouped, lineBoxes } from './trees.ts';

const gpu = useBin('deep-gpu');
const folder = useFolder();
const land = useBuilt('heightmap');
const SELECT_MS = 0.5;
const SHOWPIECE_GPU_MS = 10;
const RUNS = 5;
const MOVING = 30;
const STILL = 10;
const FPS = 30;
interface Verdict { status: string; reason?: string }

function judged(limit: number, what: string, run: () => number): void {
  const runs: number[] = []; const loads: { start: number; end: number }[] = []; const idle: (number | null)[] = [];
  run();
  for (let k = 0; k < RUNS; k++) {
    const mark = idleMark(); const start = loadavg()[0]!;
    runs.push(run());
    idle.push(idleSince(mark)); loads.push({ start, end: loadavg()[0]! });
  }
  const verdict = judgeLimit({ limit, runs, fingerprint: fingerprint(), loads, idle }) as Verdict;
  const said = `${what} took ${runs.map((ms) => ms.toFixed(3)).join(', ')} ms against ${limit} ms, load ${loads.map((l) => l.end.toFixed(0)).join(', ')}`;
  console.log(`#199.ae76ad69: ${verdict.status} ${said}`);
  if (verdict.status === 'INCONCLUSIVE' || verdict.status === 'BLOCKED') inconclusive(`${said}: ${verdict.reason}`);
  expect(verdict.status, `${said}: ${verdict.reason ?? ''}`).toBe('PASS');
}
const p95 = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.ceil(values.length * 0.95) - 1)]!;

function flyoverBudget(bytes: number): void {
  requireMetal();
  const { w, tree } = land();
  const over: string[] = [];
  let uploaded = 0;
  judged(SHOWPIECE_GPU_MS, `the settled flyover's p95 frame at ${bytes / MIB} MB`, () => {
    const out = folder();
    const [reply] = runGpu(gpu(), out, [viewCall(out, { doc: flyover(tree.tree, tree.sha, bytes), store: w.store, cls: 'live', fps: FLYOVER.fps, frames: FLYOVER.frames, more: { timings: true } })]);
    const limit = reading(reply!, 'upload_bytes_per_frame', 'the view3d reply');
    const frames = framesOf(reply!, 'the timed flyover');
    frames.forEach((f, n) => {
      const sent = reading(f, 'upload_bytes', `frame ${n}`);
      uploaded += sent;
      if (sent > limit) over.push(`frame ${n} uploaded ${sent} bytes, over the class's ${limit} a frame`);
    });
    const settled = frames.filter((f) => f['settling'] !== true).map((f, n) => reading(f, 'gpu_ms', `settled frame ${n}`));
    expect(settled.length, 'frames of the flyover that are settled').toBeGreaterThanOrEqual(30);
    return p95(settled);
  });
  none(over, 'uploads against the class\'s upload bytes per frame');
  expect(uploaded, 'bytes the flyover uploaded').toBeGreaterThan(0);
}

describe('#199.ae76ad69 budgets on the reference Mac', () => {
  it('#199.ae76ad69 selection over 10,000 candidate chunks takes under 0.5 ms per camera change and nothing while the camera is still, a reading that counts only on the reference Mac at rest', () => {
    requireMetal();
    const store = folder();
    const tree = grouped(store, lineBoxes(FIELD.leaves, FIELD.leaf), FIELD.cells);
    expect(chunksOf(tree.tree).length, 'the fixture tree\'s chunks').toBe(FIELD.chunks);
    const eyes: V3[] = Array.from({ length: MOVING + STILL }, (_, n) => [40_000 + 200 * Math.min(n, MOVING - 1), 3000, 9000]);
    const doc: JsonObject = sceneDoc('select-10000', {
      items: { [ITEM]: meshItem(tree.sha) }, eye: eyes[0]!, target: [43_000, 0, 0], near: 10, far: 200_000,
      extra: { budget: { class: 'showpiece' }, residency: { bytes: 512 * MIB }, ...channels(stepped(FPS, eyes)) },
    });
    const still: string[] = [];
    judged(SELECT_MS, 'the slowest selection over 10,000 chunks', () => {
      const out = folder();
      const [reply] = runGpu(gpu(), out, [viewCall(out, { doc, store, cls: 'live', fps: FPS, frames: MOVING + STILL, more: { timings: true } })]);
      const ms = framesOf(reply!, 'the timed selection').map((f, n) => reading(f, 'select_ms', `frame ${n}`));
      ms.slice(MOVING).forEach((v, k) => { if (v !== 0) still.push(`frame ${MOVING + k}, with the camera still, spent ${v} ms selecting`); });
      return Math.max(...ms.slice(1, MOVING));
    });
    none(still, 'selection while the camera is still');
  }, SLOW);

  it('#199.ae76ad69 at residency.bytes of 64 MB the flyover\'s uploads stay within the class\'s upload bytes per frame, and once settled its p95 frame time stays within the showpiece class\'s 10 ms, a reading that counts only on the reference Mac at rest', () => {
    flyoverBudget(64 * MIB);
  }, SLOW);

  it('#199.ae76ad69 at residency.bytes of 512 MB the flyover\'s uploads stay within the class\'s upload bytes per frame, and once settled its p95 frame time stays within the showpiece class\'s 10 ms, a reading that counts only on the reference Mac at rest', () => {
    flyoverBudget(512 * MIB);
  }, SLOW);
});
