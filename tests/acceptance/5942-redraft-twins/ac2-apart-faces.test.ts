import { describe, expect, test } from 'vitest';
import { AC, CHECK, apartGlb, apartLayout, brief, namesBoth, paddingFindings, plantLayout, proof, unwrapRun, withWorld } from '../5942/helpers.ts';

describe(AC[2], () => {
  test('AC2 #5942.91ca9379 a planted output laying two squares that share no edge on the mesh edge to edge in uv1 fails unwrap.charts under the padding rule, naming both charts', async () => {
    await withWorld(async (w) => {
      const layout = apartLayout();
      const tool = await plantLayout(w, 'apart-touching', layout);
      const ran = await unwrapRun(w, tool, 'apart', apartGlb());
      expect(ran.status, brief(ran)).toBe('failed');
      expect(ran.outcome.value.check).toBe(CHECK);
      const reason = String(ran.outcome.value.reason ?? '');
      const [a, b] = layout.charts.map((c) => c.chart);
      expect(paddingFindings(reason).some((f) => namesBoth(f, a!, b!)), `a padding finding naming chart ${a} and chart ${b}: ${reason}`).toBe(true);
      proof('ac2-apart-redraft-twins.json', { reason });
    });
  });
});
