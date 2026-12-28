import { afterAll, describe, expect, it } from 'vitest';
import { cleanUp, pacing, requireLane, SHIPPED, sysctl, tempDir, thisMac, writeFloorReport, writeJson } from './helpers.ts';

afterAll(cleanUp);

describe('#1609 AC9 with no floor Mac leased the floor lane is BLOCKED with one unblock ask, and a reference Mac never stands in for it', () => {
  it('AC9 #1609.a3efb3cb on this reference Mac the floor lane is BLOCKED with exactly one unblock ask to lease a floor Mac, and runs nothing in its place', async () => {
    const { report, code } = await pacing('floor');
    expect(report.machine.model, 'the machine the lane read').toBe(sysctl('hw.model'));
    expect(report.machine.reference).toBe(true);
    expect(report.machine.floor).toBe(false);
    expect(report.claim, report.why).toBe('BLOCKED');
    expect(code).toBe(0);
    expect(report.asks, JSON.stringify(report.asks)).toHaveLength(1);
    expect(report.asks[0]!.kind).toBe('unblock');
    expect(report.asks[0]!.what).toMatch(/floor Mac/i);
    expect(report.asks[0]!.what).toMatch(/lease/i);
    expect((report.journeys ?? []).flatMap((j) => j.runs ?? []), 'no journey ran on the reference Mac').toEqual([]);
    expect((report.pieces ?? []).filter((p) => p.claim === 'PASS' || p.claim === 'FAIL'), 'no piece was judged on the reference Mac').toEqual([]);
  });

  it('AC9 #1609.a3efb3cb a floor report taken on this reference Mac never stands in at release: the bar fails it, naming the machine\'s model', async () => {
    requireLane();
    const dir = tempDir();
    const mac = thisMac();
    const floorReport = writeFloorReport(dir, 'floor.json', mac, SHIPPED);
    const { report, code } = await pacing('bar', ['--floor-report', floorReport, '--demos', writeJson(dir, 'demos.json', [])]);
    expect(report.claim, report.why).toBe('FAIL');
    expect(report.why, 'the why names the machine').toContain(mac.model);
    expect(report.bar!.journeys.some((j) => j.claim === 'PASS'), JSON.stringify(report.bar!.journeys)).toBe(false);
    expect(code).toBe(1);
  });

  it('AC9 #1609.a3efb3cb planted floor-takes-reference runs the floor lane on this reference Mac and fails, naming the machine', async () => {
    const { report, code } = await pacing('floor', ['--plant', 'floor-takes-reference', '--journeys', 'scroll-list']);
    const model = sysctl('hw.model');
    expect(report.claim, report.why).toBe('FAIL');
    expect(report.why, 'the why names the machine').toContain(model);
    expect(code).toBe(1);
  });
});
