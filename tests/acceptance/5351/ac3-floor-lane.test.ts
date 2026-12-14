import { describe, expect, it } from 'vitest';
import { floorLane, FULL_QUALITY } from './helpers.ts';

describe('#5351 AC3 #1609\'s floor lane drives the showpiece with this plant, and it fails, naming the late frames (#1609\'s showpiece criterion)', () => {
  it('AC3 #5351.193300c9 pacing.mjs floor with ladder-pinned-top fails the showpiece at full quality, its why naming late frames by number', () => {
    const { report, code } = floorLane(['--plant', 'ladder-pinned-top']);
    const showpieces = (report.pieces ?? []).filter((p) => /showpiece/i.test(p.name));
    expect(showpieces.length, `one showpiece among ${JSON.stringify((report.pieces ?? []).map((p) => p.name))}`).toBe(1);
    const sp = showpieces[0]!;
    expect(sp.claim, sp.why ?? '').toBe('FAIL');
    expect(FULL_QUALITY, `the showpiece's rung: ${sp.rung} (${sp.reason})`).toContain(sp.rung);
    expect(sp.late?.length ?? 0, 'the late frames the lane counted').toBeGreaterThan(0);
    expect(sp.why, 'the why names the late frames').toMatch(/late/i);
    expect(sp.late!.some((l) => new RegExp(`\\b${l.frame}\\b`).test(sp.why ?? '')), `the why names a late frame's number: ${sp.why}`).toBe(true);
    expect(report.claim).toBe('FAIL');
    expect(code).toBe(1);
  });
});
