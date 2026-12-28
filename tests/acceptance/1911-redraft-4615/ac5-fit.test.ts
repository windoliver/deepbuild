import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import {
  AC, CHECK, TOOL, brief, chestGlb, extentPx, failure, keptNothing, measure, numbersIn, proof, runJob, sha256, unwrapDone, unwrapParams,
  withWorld, writeInput, type Done,
} from './helpers.ts';

const SMALL = 64;

describe(AC[5], () => {
  test('AC5 #1911.d27350da the chest at 64 px/m into 64 px fails naming a resolution N at which the job is done with uv1 inside the square while N − 1 still fails, stores nothing, and leaves the input .glb\'s hash as it was', async () => {
    await withWorld(async (w) => {
      const glb = chestGlb();
      const path = writeInput(w, 'chest', glb);
      const before = sha256(readFileSync(path));
      const ran = await runJob(w, TOOL, unwrapParams(64, SMALL), path);
      const { check, reason } = failure(ran);
      expect(check).toBe(CHECK);
      expect(await keptNothing(w, ran)).toEqual([]);
      expect(sha256(readFileSync(path))).toBe(before);
      expect(before).toBe(sha256(glb));
      const candidates = [...new Set(numbersIn(reason).filter((n) => Number.isInteger(n) && n > SMALL && n <= 65536))].sort((a, b) => a - b).slice(0, 3);
      let fits: { n: number; done: Done } | undefined;
      for (const n of candidates) {
        const done = await unwrapDone(w, TOOL, unwrapParams(64, n), path).catch(() => undefined);
        if (done) { fits = { n, done }; break; }
      }
      expect(fits, `no resolution the reason names (${candidates.join(', ') || 'none'}) is done; reason ${reason}`).toBeDefined();
      const m = measure(fits!.done.unwrapped, 64, fits!.n);
      const extent = extentPx(fits!.done.unwrapped, m, fits!.n);
      expect(extent.min).toBeGreaterThanOrEqual(0);
      expect(extent.max).toBeLessThanOrEqual(fits!.n);
      const below = await runJob(w, TOOL, unwrapParams(64, fits!.n - 1), path);
      expect(below.status, brief(below)).toBe('failed');
      expect(sha256(readFileSync(path))).toBe(before);
      proof('ac5-fit.json', { reason, named: fits!.n, outputs: fits!.done.run.outputs, extent_px: extent, below: below.outcome.value.reason });
    });
  });
});
