import { describe, expect, test } from 'vitest';
import { AC, CHECK, CRATE_SIDES, CRATE_TRIANGLES, RESOLUTION, SEAM_VERTICES, XATLAS, brief, crateGlb, proof, readUnwrapped, stored, unwrapRun, uvCharts, withWorld } from './helpers.ts';

describe(AC[1], () => {
  test('AC1 #5942.9d0aaabf xatlas@1.1.0 on the 1 m crate of 1,080 triangles with a uv0 seam across each side is done at 323.9 px/m, 1,024 px and 4 px padding, unwrap.charts passing it with six charts and the seams kept', async () => {
    await withWorld(async (w) => {
      const ran = await unwrapRun(w, XATLAS, 'crate', crateGlb());
      expect(ran.status, `${XATLAS} on the crate isn't done, so ${CHECK} or another check refused it: ${brief(ran)}`).toBe('done');
      const u = readUnwrapped(await stored(w, ran, 'mesh'));
      const receipt = JSON.parse((await stored(w, ran, 'receipt')).toString('utf8')) as { charts?: unknown[] };
      const m = uvCharts(u, RESOLUTION);
      expect(u.faces.length).toBe(CRATE_TRIANGLES);
      expect(m.charts.map((c) => c.length), 'charts read as what is continuous in uv1').toEqual(Array(CRATE_SIDES).fill(CRATE_TRIANGLES / CRATE_SIDES));
      expect(receipt.charts?.length).toBe(CRATE_SIDES);
      expect(m.seamGroups, 'uv1 corners where one position carries two uv0, the seam across each side').toBe(SEAM_VERTICES);
      expect(m.extentPx.min).toBeGreaterThanOrEqual(0);
      expect(m.extentPx.max).toBeLessThanOrEqual(RESOLUTION);
      proof('ac1-crate.json', { outputs: ran.outputs, charts: m.charts.map((c) => c.length), seam_groups: m.seamGroups, extent_px: m.extentPx });
    });
  });
});
