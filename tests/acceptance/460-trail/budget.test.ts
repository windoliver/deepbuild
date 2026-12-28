import { loadavg } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { GPU_LEASE, mainBin, median, takeGpuLease } from '../2704/helpers.ts';
import { notReference } from '../2033/helpers.ts';
import {
  AC, CASTLE_FPS, HD, REPO, castleView, framesByNumber, frameNumbered, num, run, tilde, trailRows, useDir, useGpu, type JsonObject,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const FRAMES = 40;
const KEPT = 30;
const ROUNDS = 5;
const TRAIL_LIMIT_MS = 2000;
type Side = 'merge base' | 'change';

interface Load { start: number; end: number }
interface Bench {
  fingerprint: () => JsonObject;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  judgeLimit: (o: { limit: number; runs: number[]; fingerprint: JsonObject; loads: Load[]; idle: (number | null)[] }) => JsonObject;
}
const bench = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;

function skipOffReference(skip: (note?: string) => never): void {
  const why = notReference();
  if (why) skip(`INCONCLUSIVE: ${why}; this is not a pass`);
}

const oneTrailedFrame = (): JsonObject => ({ call: 'view3d', ...castleView(HD), frames: 1, capture: [0], targets: ['final'], trail: true });

function trailedFrameMs(bin: string, what: string): { wall: number; trail: number } {
  const start = performance.now();
  const [reply] = run(bin, dir(), [oneTrailedFrame()]);
  const wall = performance.now() - start;
  const frame = frameNumbered(framesByNumber(reply!, what), 0, what);
  expect(trailRows(frame['trail'], `${what}: trail`).length, `${what}: the frame carries its trail`).toBeGreaterThan(0);
  return { wall, trail: num(frame['trail_ms'], `${what}: trail_ms`) };
}

function castleGpuP50(bin: string, what: string): number {
  const [reply] = run(bin, dir(), [{ call: 'view3d', ...castleView(HD), frames: FRAMES, fps: CASTLE_FPS, timings: true, capture: [] }]);
  const frames = framesByNumber(reply!, what);
  expect(frames.size, `${what}: every frame is reported`).toBe(FRAMES);
  return median(Array.from({ length: KEPT }, (_, k) => num(frameNumbered(frames, FRAMES - KEPT + k, what)['gpu_ms'], `${what}, frame ${FRAMES - KEPT + k}: gpu_ms`)));
}

const verdictLine = (name: string, runs: number[], v: JsonObject, loads: Load[], idle: (number | null)[]): string =>
  `${name}: ${runs.map((r) => r.toFixed(3)).join(', ')} ms against ${String(v['limit'])}; load ${loads.map((l) => `${l.start.toFixed(1)}→${l.end.toFixed(1)}`).join(', ')}; idle cores (thousandths) ${JSON.stringify(idle)}; ${String(v['status'])}${v['reason'] ? `: ${tilde(String(v['reason']))}` : ''}`;

describe(`${AC[15]} the trail's budget on the reference Mac`, () => {
  it(`${AC[15]} with the trail off nothing is added: the castle's 1080p frame time on the GPU at p50, over five rounds alternated with the merge base, is no higher than the merge base's`, async (ctx) => {
    skipOffReference(ctx.skip);
    const change = gpu();
    trailedFrameMs(change, 'the castle at 1920 × 1080 with the trail on');
    const b = await bench();
    const main = await mainBin();
    const bins: Record<Side, string> = { 'merge base': main.bin, change };
    const lease = takeGpuLease(GPU_LEASE);
    if (!lease.ok) return ctx.skip(`INCONCLUSIVE: ${tilde(lease.reason)}; this is not a pass`);
    const p50: Record<Side, number[]> = { 'merge base': [], change: [] };
    const idle: (number | null)[] = [];
    const loads: Load[] = [];
    try {
      for (const side of ['merge base', 'change'] as Side[]) castleGpuP50(bins[side], `warm-up, ${side}`);
      for (let round = 1; round <= ROUNDS; round++) {
        for (const side of (round % 2 === 1 ? ['merge base', 'change'] : ['change', 'merge base']) as Side[]) {
          const mark = b.idleMark();
          const start = loadavg()[0]!;
          p50[side].push(castleGpuP50(bins[side], `round ${round}, ${side}, trail off`));
          if (side === 'change') { idle.push(b.idleSince(mark)); loads.push({ start, end: loadavg()[0]! }); }
        }
        if (!lease.ours()) return ctx.skip(`INCONCLUSIVE: another job took the machine's GPU lease during round ${round}; this is not a pass`);
      }
    } finally { lease.release(); }
    const v = b.judgeLimit({ limit: median(p50['merge base']), runs: p50.change, fingerprint: b.fingerprint(), loads, idle });
    const line = verdictLine(`${AC[15]} the castle at 1920 × 1080, trail off, GPU frame time p50 by round against the merge base ${main.commit.slice(0, 9)} (${p50['merge base'].map((x) => x.toFixed(3)).join(', ')} ms)`, p50.change, v, loads, idle);
    console.log(line);
    if (v['status'] === 'INCONCLUSIVE' || v['status'] === 'BLOCKED') return ctx.skip(`INCONCLUSIVE: ${line}; this is not a pass`);
    expect(v['status'], line).toBe('PASS');
  }, 7_200_000);

  it(`${AC[15]} with the trail on, one castle 1920 × 1080 frame and its trail take under 2 s, by the call's wall time and its trail_ms, in five runs`, async (ctx) => {
    skipOffReference(ctx.skip);
    const bin = gpu();
    trailedFrameMs(bin, 'warm-up');
    const b = await bench();
    const lease = takeGpuLease(GPU_LEASE);
    if (!lease.ok) return ctx.skip(`INCONCLUSIVE: ${tilde(lease.reason)}; this is not a pass`);
    const walls: number[] = [];
    const trails: number[] = [];
    const idle: (number | null)[] = [];
    const loads: Load[] = [];
    try {
      for (let k = 1; k <= ROUNDS; k++) {
        const mark = b.idleMark();
        const start = loadavg()[0]!;
        const ms = trailedFrameMs(bin, `run ${k}`);
        idle.push(b.idleSince(mark));
        loads.push({ start, end: loadavg()[0]! });
        walls.push(ms.wall);
        trails.push(ms.trail);
      }
      if (!lease.ours()) return ctx.skip('INCONCLUSIVE: another job took the machine\'s GPU lease during the runs; this is not a pass');
    } finally { lease.release(); }
    const fingerprint = b.fingerprint();
    const judged = [
      { name: `${AC[15]} the castle at 1920 × 1080 with its trail, the call's wall time`, runs: walls },
      { name: `${AC[15]} the castle at 1920 × 1080 with its trail, trail_ms`, runs: trails },
    ].map((j) => {
      const v = b.judgeLimit({ limit: TRAIL_LIMIT_MS, runs: j.runs, fingerprint, loads, idle });
      const line = verdictLine(j.name, j.runs, v, loads, idle);
      console.log(line);
      return { status: String(v['status']), line };
    });
    for (const j of judged) expect(j.status, j.line).not.toBe('FAIL');
    const unjudged = judged.filter((j) => j.status !== 'PASS');
    if (unjudged.length) return ctx.skip(`INCONCLUSIVE: ${unjudged.map((j) => j.line).join('; ')}; this is not a pass`);
  }, 3_600_000);
});
