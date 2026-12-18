import { describe, expect, test } from 'vitest';
import { AC, CHECK, meetingGlb, meetingLayout, brief, namesBoth, paddingFindings, plantLayout, proof, unwrapRun, withWorld } from '../5942/helpers.ts';

describe(AC[3], () => {
  test('AC3 #5942.0ca7e2ed a planted output laying two squares that share an edge on the mesh edge to edge with their uv1 1 px apart along that edge fails unwrap.charts under the padding rule, naming both charts', async () => {
    await withWorld(async (w) => {
      const layout = meetingLayout();
      const tool = await plantLayout(w, 'meeting-apart', layout);
      const ran = await unwrapRun(w, tool, 'meeting', meetingGlb());
      expect(ran.status, brief(ran)).toBe('failed');
      expect(ran.outcome.value.check).toBe(CHECK);
      const reason = String(ran.outcome.value.reason ?? '');
      const [a, b] = layout.charts.map((c) => c.chart);
      expect(paddingFindings(reason).some((f) => namesBoth(f, a!, b!)), `a padding finding naming chart ${a} and chart ${b}: ${reason}`).toBe(true);
      proof('ac3-meeting-redraft-twins.json', { reason });
    });
  });
});
