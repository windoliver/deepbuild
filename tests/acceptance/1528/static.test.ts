import { describe, expect, it } from 'vitest';
import { criterion, judge, runExposure, shown, startApp, staticSpec } from './helpers.ts';

const AC5 = 'A fixture static site with no accounts and no data passes with no account steps run';

describe('a static site with no accounts runs no account steps', () => {
  it(criterion(AC5), async () => {
    const site = await startApp('static');
    const spec = staticSpec(site);
    const r = await runExposure(spec);
    expect(r.outcome, shown(r)).toBe('passed');
    expect(r.steps.map((s) => s.step).sort(), shown(r)).toEqual(['served', 'stranger']);
    expect(r.steps.every((s) => s.outcome === 'passed'), shown(r)).toBe(true);
    expect(judge(r, spec).outcome).toBe('PASS');
    const seen = await site.seen();
    expect(seen.length, 'the check reached the site').toBeGreaterThan(0);
    expect(seen.filter((q) => q.method !== 'GET' || q.cookie)).toEqual([]);
  }, 120_000);
});
