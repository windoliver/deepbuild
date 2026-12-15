import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanUp, DEMOS, floorMacOfDesign, pacing, requireLane, SHIPPED, tempDir, writeFloorReport, writeJson } from './helpers.ts';

afterAll(cleanUp);

describe('#1609 AC10 the release bar lists every shipped demo with its floor run, and a demo without one reads INCONCLUSIVE, naming the demo', () => {
  it('AC10 #1609.9b7f41d5 the bar lists each demo in the demos list with its floor run\'s claim, and one with no floor run reads INCONCLUSIVE, naming it', async () => {
    requireLane();
    expect(Array.isArray(JSON.parse(readFileSync(DEMOS, 'utf8'))), 'benchmarks/demos.json is the list of shipped demos').toBe(true);
    const dir = tempDir();
    const floorReport = writeFloorReport(dir, 'floor.json', floorMacOfDesign(), SHIPPED);
    const withRun = { issue: 90001, name: 'pacing fixture demo with a floor run', floor: floorReport };
    const without = { issue: 90002, name: 'pacing fixture demo with no floor run', floor: null };
    const demos = writeJson(dir, 'demos.json', [withRun, without]);
    const { report, code } = await pacing('bar', ['--floor-report', floorReport, '--demos', demos]);
    const listed = [...report.bar!.demos].sort((a, b) => a.issue - b.issue);
    expect(listed.map((d) => [d.issue, d.name]), 'every demo in the list, once').toEqual([[withRun.issue, withRun.name], [without.issue, without.name]]);
    const [ran, unrun] = listed;
    expect(ran!.claim, ran!.why).toBe('PASS');
    expect(unrun!.claim, unrun!.why).toBe('INCONCLUSIVE');
    expect(unrun!.why, 'the why names the demo').toContain(without.name);
    expect(report.claim).toBe('INCONCLUSIVE');
    expect(code).toBe(0);
  });
});
