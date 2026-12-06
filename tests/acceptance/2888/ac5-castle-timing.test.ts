import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { useGpu } from '../2033/helpers.ts';
import { GPU_LEASE, mainBin, median, takeGpuLease } from '../2704/helpers.ts';
import { AC, REPO, arr, isObject, runGpu, skipOffReference, tilde, useDir, type JsonObject } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const HD: [number, number] = [1920, 1080];
const FRAMES = 40;
const KEPT = 30;
const ROUNDS = 5;
type Side = 'merge base' | 'change';

interface Bench {
  fingerprint: () => JsonObject;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  judgeLimit: (o: { limit: number; runs: number[]; fingerprint: JsonObject; loads: { start: number; end: number }[]; idle: (number | null)[] }) => JsonObject;
}

function castleGpuP50(bin: string, out: string, what: string): number {
  const look = JSON.parse(readFileSync(join(REPO, 'packs', 'examples', 'castle.look.json'), 'utf8')) as JsonObject;
  const [reply] = runGpu(bin, out, [{
    call: 'view3d', doc: join(REPO, 'packs', 'examples', 'castle.json'), look, size: HD, packs: [join(REPO, 'packs', 'composites-1.0.0')],
    frames: FRAMES, fps: 30, timings: true, capture: [],
  }]);
  expect(reply!['code'], `${what}: the castle is drawn, not refused: ${JSON.stringify(reply).slice(0, 1500)}`).toBeUndefined();
  const frames = arr(reply!['frames'], `${what}: frames`);
  expect(frames.length, `${what}: every frame is reported`).toBe(FRAMES);
  const ms = frames.slice(FRAMES - KEPT).map((f, k) => {
    const v = isObject(f) ? f['gpu_ms'] : undefined;
    expect(typeof v === 'number' && Number.isFinite(v) && v > 0, `${what}, frame ${FRAMES - KEPT + k}: gpu_ms is the frame's GPU time (got ${JSON.stringify(v)})`).toBe(true);
    return v as number;
  });
  return median(ms);
}

describe(`${AC[5]} the castle's frame on the GPU against the merge base`, () => {
  it(`${AC[5]} on the castle at 1080p the frame's GPU time at p50, over five rounds alternated with the merge base, is no higher than the merge base's`, async (ctx) => {
    skipOffReference(ctx.skip);
    const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
    const main = await mainBin();
    const bins: Record<Side, string> = { 'merge base': main.bin, change: gpu() };
    const lease = takeGpuLease(GPU_LEASE);
    if (!lease.ok) return ctx.skip(`INCONCLUSIVE: ${tilde(lease.reason)}; this is not a pass`);
    const p50: Record<Side, number[]> = { 'merge base': [], change: [] };
    const idle: (number | null)[] = [];
    const loads: { start: number; end: number }[] = [];
    try {
      for (const side of ['merge base', 'change'] as Side[]) castleGpuP50(bins[side], dir(), `warm-up, ${side}`);
      for (let round = 1; round <= ROUNDS; round++) {
        const order: Side[] = round % 2 === 1 ? ['merge base', 'change'] : ['change', 'merge base'];
        for (const side of order) {
          const mark = bench.idleMark();
          const start = loadavg()[0]!;
          p50[side].push(castleGpuP50(bins[side], dir(), `round ${round}, ${side}`));
          if (side === 'change') { idle.push(bench.idleSince(mark)); loads.push({ start, end: loadavg()[0]! }); }
        }
        if (!lease.ours()) return ctx.skip(`INCONCLUSIVE: another job took the machine's GPU lease during round ${round}; this is not a pass`);
      }
    } finally { lease.release(); }
    const limit = median(p50['merge base']);
    const verdict = bench.judgeLimit({ limit, runs: p50.change, fingerprint: bench.fingerprint(), loads, idle });
    console.log(`#2888 AC5: the castle at ${HD.join(' × ')}, frame GPU time p50 by round: the merge base ${main.commit.slice(0, 9)} ${p50['merge base'].map((v) => v.toFixed(3)).join(', ')} ms (median ${limit.toFixed(3)}); the change ${p50.change.map((v) => v.toFixed(3)).join(', ')} ms; idle cores ${JSON.stringify(idle)}; ${String(verdict['status'])}${verdict['reason'] ? `: ${String(verdict['reason'])}` : ''}`);
    if (verdict['status'] === 'INCONCLUSIVE' || verdict['status'] === 'BLOCKED') return ctx.skip(`INCONCLUSIVE: ${tilde(String(verdict['reason']))}; this is not a pass`);
    expect(verdict['status'], `the change's frame GPU time p50 per round ${p50.change.map((v) => v.toFixed(3)).join(', ')} ms against the merge base's ${limit.toFixed(3)} ms: ${String(verdict['reason'] ?? '')}`).toBe('PASS');
  }, 7_200_000);
});
