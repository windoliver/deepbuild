import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHECK, brief, chest, faultsAgainst, failure, keptNothing, measure, proof, sha256, smallestFit, unwrapFile, withWorld } from './helpers.ts';

describe('AC5 #1911.d27350da When the charts at the declared density can\'t fit resolution with padding, the job fails naming the smallest resolution that fits, stores nothing, and the input\'s hash is unchanged', () => {
  it('the chest at one pixel under its layout\'s extent fails naming the smallest resolution that fits, keeps nothing, leaves the input\'s hash, and passes at that resolution', async () => {
    await withWorld(async (w) => {
      const input = chest();
      const path = join(w.project, 'chest.json');
      writeFileSync(path, JSON.stringify(input));
      const hash = sha256(readFileSync(path));
      const large = await unwrapFile(w, path, { texel_density: 64, resolution: 4096, padding: 4 });
      expect(large.status, brief(large)).toBe('done');
      const fits = smallestFit(measure(input, large.out!, 4096));
      const small = await unwrapFile(w, path, { texel_density: 64, resolution: fits - 1, padding: 4 });
      const { check, reason } = failure(small);
      const kept = await keptNothing(w, small);
      const after = sha256(readFileSync(path));
      const exact = await unwrapFile(w, path, { texel_density: 64, resolution: fits, padding: 4 });
      proof('ac5-fit.json', { fits, small: small.outcome.value, kept, input: { before: hash, after }, exact: { outputs: exact.outputs, receipt: exact.receipt } });
      expect(check).toBe(CHECK);
      expect(reason).toContain(`the charts don't fit ${fits - 1} px: the smallest resolution that fits is ${fits} px`);
      expect(kept).toEqual([]);
      expect(after).toBe(hash);
      expect(exact.status, brief(exact)).toBe('done');
      expect(faultsAgainst(measure(input, exact.out!, fits), { density: 64, padding: 4 })).toEqual([]);
    });
  }, 1_200_000);
});
