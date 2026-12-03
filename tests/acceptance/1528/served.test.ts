import { describe, expect, it } from 'vitest';
import { appSpec, criterion, judge, runExposure, shown, startApp } from './helpers.ts';

const AC4 = 'A secret-shaped string in a served script, and one only in a source map, each fail, naming the file';

describe('what is served holds no secret-shaped string', () => {
  it(`${criterion(AC4)}: the served script`, async () => {
    const app = await startApp('secret-in-script');
    const spec = appSpec(app);
    const r = await runExposure(spec);
    expect(r.outcome, shown(r)).toBe('failed');
    expect(r.steps.find((s) => s.step === 'served')?.outcome, shown(r)).toBe('failed');
    expect(r.failures.some((f) => f.assertion && /app\.js(?!\.map)/.test(f.message)), shown(r)).toBe(true);
    expect(judge(r, spec).outcome).toBe('FAIL');
  }, 120_000);

  it(`${criterion(AC4)}: only the source map`, async () => {
    const app = await startApp('secret-in-map');
    const spec = appSpec(app);
    const r = await runExposure(spec);
    expect(r.outcome, shown(r)).toBe('failed');
    expect(r.steps.find((s) => s.step === 'served')?.outcome, shown(r)).toBe('failed');
    expect(r.failures.some((f) => f.assertion && f.message.includes('app.js.map')), shown(r)).toBe(true);
    expect(judge(r, spec).outcome).toBe('FAIL');
  }, 120_000);
});
