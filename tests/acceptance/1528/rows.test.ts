import { describe, expect, it } from 'vitest';
import { appSpec, criterion, judge, runExposure, shown, startApp } from './helpers.ts';

const AC3 = "One test account reading the other's row fails, naming the route and the row's table";

const namesRouteAndTable = (message: string): boolean =>
  message.includes('/api/logs/1') && /\blogs\b/.test(message.replaceAll('/api/logs/1', ''));

describe("one test account can't read or change another's rows", () => {
  it(criterion(AC3), async () => {
    const shared = await startApp('shared-rows');
    const spec = appSpec(shared);
    const r = await runExposure(spec);
    expect(r.outcome, shown(r)).toBe('failed');
    expect(r.steps.find((s) => s.step === 'stranger')?.outcome, shown(r)).toBe('passed');
    expect(r.steps.find((s) => s.step === 'rows')?.outcome, shown(r)).toBe('failed');
    expect(r.failures.some((f) => f.assertion && namesRouteAndTable(f.message)), shown(r)).toBe(true);
    expect(judge(r, spec).outcome).toBe('FAIL');
    const seen = await shared.seen();
    expect(seen.some((q) => q.method === 'GET' && q.path === '/api/logs/1' && q.cookie), "a signed-in account asked for the other account's row").toBe(true);
  }, 120_000);
});
