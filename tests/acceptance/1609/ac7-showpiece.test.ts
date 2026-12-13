import { afterAll, describe, expect, it } from 'vitest';
import { budgetsFile, cleanUp, numbersIn, onFloorMac, pacing, type Piece, type Report } from './helpers.ts';

afterAll(cleanUp);

function showpieceOf(report: Report): Piece {
  const found = (report.pieces ?? []).filter((p) => /showpiece/i.test(p.name));
  expect(found.length, `one showpiece among ${JSON.stringify((report.pieces ?? []).map((p) => p.name))}`).toBe(1);
  return found[0]!;
}

describe('#1609 AC7 the showpiece holds its class\'s frame time on the floor Mac at the rung the ladder picks, naming the rung and the reason', () => {
  it('AC7 #1609.4d1b2a6d on the floor Mac the showpiece meets its floor budget at the rung the free ladder picked, and names the rung and the reason', async () => {
    const { report } = await pacing('floor');
    onFloorMac(report);
    const sp = showpieceOf(report);
    const b = budgetsFile().floor[sp.name];
    expect(b, `benchmarks/pacing.json has a floor budget for ${sp.name}`).toBeDefined();
    expect(sp.rung, 'the rung reached').toMatch(/\S/);
    expect(sp.reason, 'the reason for it').toMatch(/\S/);
    expect(sp.claim, sp.why ?? '').toBe('PASS');
    expect(sp.longest_ms, `the longest frame against ${b!.longest_ms} ms`).toBeLessThanOrEqual(b!.longest_ms);
    expect(sp.late_per_s, `late frames a second against ${b!.late_per_s}`).toBeLessThanOrEqual(b!.late_per_s);
  });

  it('AC7 #1609.4d1b2a6d planted ladder-pinned-top fails the showpiece on the floor Mac, naming its late frames', async () => {
    const { report, code } = await pacing('floor', ['--plant', 'ladder-pinned-top']);
    onFloorMac(report);
    const sp = showpieceOf(report);
    const b = budgetsFile().floor[sp.name]!;
    expect(sp.claim, sp.why ?? '').toBe('FAIL');
    expect(sp.late_per_s, `late frames a second against ${b.late_per_s}`).toBeGreaterThan(b.late_per_s);
    expect(sp.why, 'the why names the late frames').toMatch(/late/i);
    expect(numbersIn(sp.why ?? '').length, `and counts them: ${sp.why}`).toBeGreaterThan(0);
    expect(report.claim).toBe('FAIL');
    expect(code).toBe(1);
  });
});
