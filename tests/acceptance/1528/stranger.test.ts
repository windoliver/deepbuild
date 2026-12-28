import { describe, expect, it } from 'vitest';
import { appSpec, criterion, judge, messagesOf, runExposure, shown, startApp } from './helpers.ts';

const AC1 = 'A fixture app whose sign-in check is backwards fails, naming the route, and its fixed twin passes';

describe('a stranger is refused every route outside the public list', () => {
  it(criterion(AC1), async () => {
    const backwards = await startApp('backwards');
    const spec = appSpec(backwards);
    const r = await runExposure(spec);
    expect(r.outcome, shown(r)).toBe('failed');
    expect(r.steps.find((s) => s.step === 'stranger')?.outcome, shown(r)).toBe('failed');
    expect(r.failures.some((f) => f.assertion && /\/api\/logs(?!\/)/.test(f.message)), shown(r)).toBe(true);
    expect(judge(r, spec).outcome).toBe('FAIL');

    const fixed = await startApp('fixed');
    const fixedSpec = appSpec(fixed);
    const ok = await runExposure(fixedSpec);
    expect(messagesOf(ok)).toEqual([]);
    expect(ok.outcome, shown(ok)).toBe('passed');
    expect(ok.steps.map((s) => s.step).sort(), shown(ok)).toEqual(['rows', 'served', 'sign-in', 'stranger']);
    expect(ok.steps.every((s) => s.outcome === 'passed'), shown(ok)).toBe(true);
    expect(judge(ok, fixedSpec).outcome).toBe('PASS');
  }, 120_000);
});
