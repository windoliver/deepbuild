import { afterAll, describe, expect, it } from 'vitest';
import { cleanUp, journeyOf, namesNumber, onFloorMac, pacing, SHIPPED } from './helpers.ts';

afterAll(cleanUp);

describe('#1609 AC8 over each journey on the floor Mac, no frame after the first settled frame creates a pipeline', () => {
  it('AC8 #1609.eb3c6503 on the floor Mac no shipped journey creates a pipeline after its first settled frame', async () => {
    const { report } = await pacing('floor');
    onFloorMac(report);
    for (const name of SHIPPED) {
      const j = journeyOf(report, name);
      expect(j.pipelines, `${name} creates no pipeline after its first settled frame`).toEqual([]);
    }
  });

  it('AC8 #1609.eb3c6503 planted compiles-on-first-use fails open-session, naming the pipeline and the frame, where the plain renderer creates none', async () => {
    const plain = journeyOf((await pacing('reference', ['--journeys', 'open-session'])).report, 'open-session');
    expect(plain.pipelines, 'the plain renderer creates no pipeline after the first settled frame').toEqual([]);
    const { report, code } = await pacing('reference', ['--journeys', 'open-session', '--plant', 'compiles-on-first-use']);
    const j = report.journeys.find((x) => x.name === 'open-session')!;
    expect(j, JSON.stringify(report).slice(0, 600)).toBeDefined();
    expect(j.pipelines.length, 'the pipelines it created after the first settled frame').toBeGreaterThan(0);
    for (const p of j.pipelines) {
      expect(p.pipeline, JSON.stringify(p)).toMatch(/\S/);
      expect(Number.isInteger(p.frame), JSON.stringify(p)).toBe(true);
      expect(p.step, JSON.stringify(p)).toBe('press row');
    }
    expect(j.claim, `a pipeline after the first settled frame fails on any machine: ${j.why}`).toBe('FAIL');
    expect(j.pipelines.some((p) => j.why.includes(p.pipeline) && namesNumber(j.why, p.frame)), `the why names a pipeline and its frame: ${j.why}`).toBe(true);
    expect(report.claim).toBe('FAIL');
    expect(code).toBe(1);
  });
});
