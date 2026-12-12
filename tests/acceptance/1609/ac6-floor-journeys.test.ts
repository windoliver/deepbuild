import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { budgetsFile, cleanUp, floorMacOfDesign, journeyOf, justAbove, onFloorMac, pacing, requireLane, SHIPPED, tempDir, withinCeilings, writeFloorReport, writeJson } from './helpers.ts';

afterAll(cleanUp);

describe('#1609 AC6 on the floor Mac each shipped journey meets a floor budget; a journey with no floor result reads INCONCLUSIVE at release', () => {
  it('AC6 #1609.a97247eb on the floor Mac each shipped journey meets its floor budget, each ceiling just above the measured value', async () => {
    const { report } = await pacing('floor');
    onFloorMac(report);
    const floor = budgetsFile().floor;
    for (const name of SHIPPED) {
      const j = journeyOf(report, name);
      const b = floor[name];
      expect(b, `benchmarks/pacing.json has a floor budget for ${name}`).toBeDefined();
      expect(j.claim, `${name}: ${j.why}`).toBe('PASS');
      expect(j.runs.every((r) => withinCeilings(r, b!)), `${name}: ${JSON.stringify(j.runs)}`).toBe(true);
      const late = Math.max(...j.runs.map((r) => r.late_per_s));
      const longest = Math.max(...j.runs.map((r) => r.longest_ms));
      expect(justAbove(b!.late_per_s, late, 0.5), `${name}'s late-frame ceiling ${b!.late_per_s} sits just above ${late}`).toBe(true);
      expect(justAbove(b!.longest_ms, longest, report.refresh_ms), `${name}'s longest-frame ceiling ${b!.longest_ms} sits just above ${longest}`).toBe(true);
    }
  });

  it('AC6 #1609.a97247eb at release a shipped journey with no floor result reads INCONCLUSIVE, never PASS, and with no floor report none passes', async () => {
    requireLane();
    const dir = tempDir();
    const demos = writeJson(dir, 'demos.json', []);
    const missing = 'open-session';
    const floorReport = writeFloorReport(dir, 'floor.json', floorMacOfDesign(), SHIPPED.filter((n) => n !== missing));
    const { report } = await pacing('bar', ['--floor-report', floorReport, '--demos', demos]);
    const listed = report.bar!.journeys;
    expect(listed.map((j) => j.name).sort(), 'the bar lists every shipped journey').toEqual([...SHIPPED].sort());
    for (const j of listed) expect(j.claim, `${j.name}: ${j.why}`).toBe(j.name === missing ? 'INCONCLUSIVE' : 'PASS');
    expect(report.claim).toBe('INCONCLUSIVE');
    const none = await pacing('bar', ['--floor-report', join(dir, 'absent.json'), '--demos', demos]);
    expect(none.report.bar!.journeys.map((j) => [j.name, j.claim]).sort(), 'with no floor report every shipped journey is INCONCLUSIVE').toEqual(SHIPPED.map((n) => [n, 'INCONCLUSIVE']).sort());
  });
});
