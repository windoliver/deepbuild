import { describe, expect, it } from 'vitest';
import { CHECK, ZERO_AREA, attributeFaults, brief, degenerate, faceOrderFaults, failure, plant, proof, unwrap, withWorld, zeroAreaFaces } from './helpers.ts';

const PARAMS = { texel_density: 64, resolution: 1024, padding: 4 };

describe('AC6 #1911.9d566ffb A mesh with 10 zero-area faces and a non-manifold edge finishes, keeps every face in order, lists the 10 as excluded; a planted tool dropping them fails on the face count; split vertices carry their source\'s attributes bit for bit', () => {
  it('the right tool finishes the degenerate mesh with every face in its order, the 10 zero-area faces excluded, and every split vertex its source\'s attributes bit for bit', async () => {
    await withWorld(async (w) => {
      const input = degenerate();
      const zero = zeroAreaFaces(input);
      expect(zero.length).toBe(ZERO_AREA);
      const ran = await unwrap(w, input, PARAMS);
      expect(ran.status, brief(ran)).toBe('done');
      const out = ran.out!;
      proof('ac6-degenerate.json', { outputs: ran.outputs, receipt: ran.written, zero });
      expect(faceOrderFaults(input, out)).toEqual([]);
      expect(ran.written!.excluded).toEqual(zero);
      expect(new Set(out.source).size, 'some input vertex is split into more than one output vertex').toBeLessThan(out.source.length);
      expect(attributeFaults(input, out)).toEqual([]);
    });
  }, 1_200_000);

  it('the planted drops-degenerate unwrap fails unwrap.charts on the face count', async () => {
    await withWorld(async (w) => {
      const input = degenerate();
      const tool = await plant(w, 'drops-degenerate');
      const ran = await unwrap(w, input, PARAMS, tool);
      const { check, reason } = failure(ran);
      proof('ac6-planted-drops-degenerate.json', { reply: ran.outcome.value });
      expect(check).toBe(CHECK);
      expect(reason).toContain(`the output has ${input.faces.length - ZERO_AREA} faces where the input has ${input.faces.length} faces × 1 items`);
    });
  }, 1_200_000);
});
