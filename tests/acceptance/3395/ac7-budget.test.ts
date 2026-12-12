import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DARK_SKY, TIMEOUT, buildGpu, framesOf, inconclusive, judgeLimit, load, num, p95, requireMetal, sessionDoc, timedFiles, timingProblem, useDir, useGpu,
  type JsonObject, type Size,
} from '../1634/helpers.ts';
import { fence } from '../3257/chains.ts';
import { writeMap, type Asset } from '../3257/helpers.ts';
import { AC, buildBase, draw, lookAt, useBase, viewCall } from './helpers.ts';

const bin = useGpu();
const base = useBase();
const dir = useDir();
const FILE = 'tests/acceptance/3395/ac7-budget.test.ts';
const HD: Size = [1920, 1080];
const FRAMES = 120;
const RUNS = 5;
const LIMITS = { mask: 1.1, opaque: 1.05 } as const;
type Scene = keyof typeof LIMITS;

function field(id: string, sha: string, mode: Scene): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: lookAt({ position: [0, 0, 0], target: [0, 0, -1] }), sky: DARK_SKY,
    mat: { kind: 'material@1', params: { base_color: [1, 1, 1, 1], unlit: true, alpha_mode: mode, maps: { base_color: sha } } },
  };
  for (let r = 0; r < 25; r++) for (let c = 0; c < 40; c++) {
    const d = 16 * 2 ** (r / 8) + 0.01 * c;
    items[`card_${r}_${c}`] = { kind: 'slab@1', params: { size: [2, 2, 0.002], uv0: { planar: { axis: 'z' } }, uv_scale: 2 }, at: { pos: [((c - 19.5) / 20) * 0.95 * d, ((r - 12) / 12.5) * 0.5 * d - 1, -d - 0.001] }, material: 'mat' };
  }
  return sessionDoc(id, HD, 'showpiece', items);
}
const fieldCall = (out: string, map: Asset, mode: Scene, timed: boolean): JsonObject =>
  viewCall(out, `field-${mode}`, field(`field-${mode}`, map.sha, mode), [map], ['final'], timed ? { fps: 60, frames: FRAMES, capture: [], timings: true } : {});
function p95Of(b: string, out: string, map: Asset): Record<Scene, number> {
  const [mask, opaque] = draw(b, out, [fieldCall(out, map, 'mask', true), fieldCall(out, map, 'opaque', true)]).map((r, i) =>
    p95(framesOf(out, r, HD, `the field, ${i ? 'opaque' : 'mask'}`).map((f) => num(f.raw['gpu_ms'], `frame ${f.frame}: gpu_ms`))));
  return { mask: mask!, opaque: opaque! };
}

describe(`${AC[7]} 1,000 mask cards cost what they cost on the merge base`, () => {
  it(`${AC[7]} at 1080p 1,000 mask cards take under 1.1 times the merge base's GPU time at p95, and a scene with no mask map takes no longer, on the reference Mac`, () => {
    expect(timedFiles(), `scripts/lanes.mjs runs ${FILE} as a timed file`).toContain(FILE);
    requireMetal();
    const out = dir();
    const map = writeMap(out, 'fence', fence());
    const finalOf = (b: string): string => String(framesOf(out, draw(b, out, [fieldCall(out, map, 'mask', false)])[0]!, HD, 'the mask field')[0]!.raw['final']);
    expect(finalOf(bin()), 'the mask field this checkout draws differs from the merge base\'s, so the timing sees the change').not.toBe(finalOf(base()));

    const problem = timingProblem();
    if (problem) inconclusive(`the budget is judged only where the perf lane can judge a timing: ${problem}`);
    const scratch = mkdtempSync(join(tmpdir(), 'deep-3395-release-'));
    try {
      const [was, is] = [buildBase(scratch, true), buildGpu(scratch, true)];
      expect(was.error, 'the merge base builds for release').toBe('');
      expect(is.error, 'this checkout builds for release').toBe('');
      const run = (k: number): Record<Scene, number> => {
        const [first, second] = k % 2 ? [is.bin, was.bin] : [was.bin, is.bin];
        const a = p95Of(first, out, map); const b = p95Of(second, out, map);
        const [before, after] = k % 2 ? [b, a] : [a, b];
        return { mask: after.mask / before.mask, opaque: after.opaque / before.opaque };
      };
      run(0);
      const ratios: Record<Scene, number>[] = [];
      const loads: { start: number; end: number }[] = [];
      for (let k = 1; k <= RUNS; k++) { const start = load(); ratios.push(run(k)); loads.push({ start, end: load() }); }
      const verdicts = (Object.keys(LIMITS) as Scene[]).map((s) => ({ s, v: judgeLimit(LIMITS[s], ratios.map((r) => r[s]), loads) }));
      for (const { s, v } of verdicts) console.log(`${AC[7]}: ${s} cards, this checkout's p95 GPU time over the merge base's per run ${ratios.map((r) => r[s].toFixed(3)).join(', ')} against ${LIMITS[s]} → ${String(v['status'])}`);
      expect(verdicts.filter(({ v }) => v['status'] === 'FAIL').map(({ s, v }) => `${s}: ${JSON.stringify(v)}`), 'no scene over its limit').toEqual([]);
      const open = verdicts.filter(({ v }) => v['status'] !== 'PASS');
      if (open.length) inconclusive(open.map(({ s, v }) => `${s}: ${JSON.stringify(v)}`).join('; '));
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }, 4 * TIMEOUT);
});
