import { cpus, loadavg } from 'node:os';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanUp, journeyOf, namesNumber, pacing } from './helpers.ts';

afterAll(cleanUp);

const STALLED_SCROLL = ['--journeys', 'scroll-list', '--plant', 'row-draw-stall'];

describe('#1609 AC2 a run above the lease\'s load threshold reads INCONCLUSIVE, naming the load', () => {
  it('AC2 #1609.efc23d0f with fewer idle cores than the idle floor, even a planted stall reads INCONCLUSIVE, naming the idle cores, the cores and the 1-minute load', async () => {
    const cores = cpus().length;
    const before = loadavg()[0]!;
    const { report } = await pacing('reference', [...STALLED_SCROLL, '--idle-floor', String(cores + 1)]);
    const after = loadavg()[0]!;
    expect(report.load.cores, 'the machine\'s cores').toBe(cores);
    expect(report.load.idle_floor).toBe(cores + 1);
    expect(report.load.load_1m, `the 1-minute load read while this Mac's went from ${before} to ${after}`).toBeGreaterThanOrEqual(Math.min(before, after) / 2 - 1);
    expect(report.load.load_1m).toBeLessThanOrEqual(Math.max(before, after) * 2 + 1);
    const j = journeyOf(report, 'scroll-list');
    expect(j.claim, j.why).toBe('INCONCLUSIVE');
    expect(report.claim).toBe('INCONCLUSIVE');
    expect(j.why).toMatch(/idle/i);
    expect(j.why).toMatch(/load/i);
    expect(namesNumber(j.why, cores), `the why names the ${cores} cores: ${j.why}`).toBe(true);
    expect(namesNumber(j.why, report.load.load_1m, 0.51), `the why names the 1-minute load ${report.load.load_1m}: ${j.why}`).toBe(true);
    const idle = [report.load.idle_cores, ...j.runs.map((r) => r.idle_cores)];
    expect(idle.some((v) => namesNumber(j.why, v, 0.51)), `the why names the idle cores among ${idle.join(', ')}: ${j.why}`).toBe(true);
  });

  it('AC2 #1609.efc23d0f the same planted stall with an idle floor of zero is judged against its budget and fails, so the load alone made it INCONCLUSIVE', async () => {
    const { report, code } = await pacing('reference', [...STALLED_SCROLL, '--idle-floor', '0']);
    expect(report.load.idle_floor).toBe(0);
    const j = journeyOf(report, 'scroll-list');
    expect(j.claim, j.why).toBe('FAIL');
    expect(code).toBe(1);
  });
});
