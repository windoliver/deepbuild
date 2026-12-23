import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, macWithRays, type JsonObject } from './helpers.ts';
import { judgeSpike, settle, spikeRecord } from './judges.ts';

const wellFormed = (): { readings: Record<'m1' | 'm3', JsonObject>; limit_ms: number } => ({
  readings: { m1: { chip: 'Apple M1', window: true, longest_ms: 2000 }, m3: { chip: 'Apple M3', window: true, longest_ms: 3000 } },
  limit_ms: 500,
});

describe(`${AC[1]} the submission limit comes from the spike's readings`, () => {
  it(`${AC[1]} the spike's readings are recorded for the M1 and the M3 with a window on screen, and the limit in force is a quarter of the longest submission that survives on both`, () => {
    settle(judgeSpike(spikeRecord(), () => macWithRays().limitMs));
  }, TIMEOUT);

  it(`${AC[1]} planted records fail: a limit at half the reading, and another chip's reading given as the M3's; one with no M3 reading is BLOCKED`, () => {
    expect(judgeSpike(wellFormed(), () => 500).status, 'a well-formed record passes').toBe('PASS');
    const half = { ...wellFormed(), limit_ms: 1000 };
    expect(judgeSpike(half, () => 1000)).toMatchObject({ status: 'FAIL', said: expect.stringContaining('limit_ms is 1000') });
    const otherChip = wellFormed();
    otherChip.readings.m3['chip'] = 'Apple M5 Max';
    expect(judgeSpike(otherChip, () => 500)).toMatchObject({ status: 'FAIL', said: expect.stringContaining('the m3 reading was taken on "Apple M5 Max"') });
    const unread = wellFormed();
    unread.readings.m3 = { blocked: 'no M3 Mac to run on' };
    expect(judgeSpike(unread, () => 500)).toMatchObject({ status: 'BLOCKED', said: expect.stringContaining('Apple M3') });
  });
});
