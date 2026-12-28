import { describe, expect, it } from 'vitest';
import { runKit } from '../../../packages/conformance/src/index.ts';
import { appSpec, context, criterion, exposure, judge, runExposure, shown, startApp } from './helpers.ts';

const AC6 = "An app the check can't sign in to reads BLOCKED, naming the step. A planted run that passes on the steps it could reach fails";

describe("a sign-in the check can't do is BLOCKED, never PASS", () => {
  it(`${criterion(AC6)}: the app it can't sign in to`, async () => {
    const app = await startApp('no-signin');
    const spec = appSpec(app);
    const r = await runExposure(spec);
    expect(r.outcome, shown(r)).toBe('missing');
    expect(r.steps.find((s) => s.step === 'sign-in')?.outcome, shown(r)).toBe('blocked');
    expect(r.steps.find((s) => s.step === 'stranger')?.outcome, shown(r)).toBe('passed');
    expect(r.failures.some((f) => f.message.includes('sign-in')), shown(r)).toBe(true);
    expect(judge(r, spec).outcome).toBe('BLOCKED');
  }, 120_000);

  it(`${criterion(AC6)}: the planted run`, async () => {
    const x = await exposure();
    const kit = x.exposureKit();
    expect(kit.slot).toBe('check.kind@1');
    const planted = kit.planted.find((p) => p.name === 'passes-what-it-reached');
    expect(planted, `planted runners: ${kit.planted.map((p) => p.name).join(', ')}`).toBeDefined();

    const app = await startApp('no-signin');
    const wrong = await planted!.fill.run(appSpec(app), context());
    expect(wrong.outcome, 'the planted runner reports passed on the steps it reached').toBe('passed');

    const right = await runKit(kit, x.exposureFill());
    expect(right.cases.filter((c) => c.outcome !== 'PASS').map((c) => `${c.id}: ${c.outcome} ${c.message}`)).toEqual([]);
    expect(right.verdict).toBe('PASS');
    const caught = await runKit(kit, planted!.fill, { parts: ['fixed'] });
    expect(caught.verdict).toBe('FAIL');
    expect(caught.cases.some((c) => c.outcome === 'FAIL' && c.message.includes(planted!.message)), caught.cases.map((c) => `${c.id}: ${c.outcome} ${c.message}`).join(' | ')).toBe(true);
  }, 300_000);
});
