import { describe, expect, it } from 'vitest';
import {
  AC, LOOK, TIMEOUT, answered, assetsOf, checkCall, checkedOf, errorsOf, isObject, limitsOf, listOf, numberText, payload, requireMetal, runGpu, show,
  useGpu, useTemp, writeJson, type JsonObject, type Size,
} from './helpers.ts';
import { COSTS, WIDE_FETCHES, WIDE_OP, costsDoc, wideOperator, writeMap } from './fixtures.ts';

const gpu = useGpu();
const temp = useTemp();
const OVER: Size = [320, 320];
const UNDER: Size = [256, 256];
const SHOWPIECE_MS = 4;
const declaredMs = (size: Size): number => COSTS.reduce((s, [, ns]) => s + ns, 0) * size[0] * size[1] / 1e6;

describe(`${AC[4]} a material operator's fetches by class`, () => {
  it(`${AC[4]} a material of 24 fetches passes in the showpiece and export classes and is refused operator_limit in the work_product class, naming the operator and the count`, () => {
    requireMetal();
    const out = temp();
    const map = writeMap(out, 0, 64);
    const op = wideOperator(map.sha);
    const replies = runGpu(gpu(), out, ['showpiece', 'export', 'work_product'].map((cls) => checkCall(op, { class: cls, assets: assetsOf([map]) })), 'AC4 the 24-fetch material');
    const [showpiece, exported, work] = replies.map((r, k) => checkedOf(r, `AC4 class ${['showpiece', 'export', 'work_product'][k]}`));
    for (const [c, cls] of [[showpiece!, 'showpiece'], [exported!, 'export']] as const) {
      expect(c.outcome, `in the ${cls} class the 24-fetch material checks: ${show(c.issues)}`).toBe('accepted');
      expect(c.fetches, `the ${cls} reply counts 24 fetches: ${show(c.raw, 800)}`).toBe(WIDE_FETCHES);
      expect(limitsOf(c, cls)['fetches'], `the ${cls} class's fetch cap is 32`).toBe(32);
    }
    expect(work!.outcome, `in the work_product class it is refused: ${show(work!.raw, 800)}`).toBe('refused');
    const limit = errorsOf(work!, 'operator_limit');
    expect(limit.filter((i) => String(i['message']).includes(WIDE_OP) && numberText(WIDE_FETCHES).test(String(i['message']))).length,
      `operator_limit's message names the operator ${WIDE_OP} and its 24 fetches: ${show(work!.issues)}`).toBeGreaterThan(0);
    expect(limitsOf(work!, 'work_product')['fetches'], 'the work_product class\'s fetch cap is 16').toBe(16);
  }, TIMEOUT);

  it(`${AC[4]} a showpiece whose material operators' declared costs sum past 4 ms is refused over_budget naming the top three, and the same document under 4 ms stays live`, () => {
    requireMetal();
    expect(declaredMs(OVER), 'the fixture: the four declare more than 4 ms over the larger frame').toBeGreaterThan(SHOWPIECE_MS);
    expect(declaredMs(UNDER), 'the fixture: and less over the smaller').toBeLessThan(SHOWPIECE_MS);
    const out = temp();
    const over = writeJson(out, 'over', payload(costsDoc('costs-over-264', OVER)));
    const under = writeJson(out, 'under', payload(costsDoc('costs-under-264', UNDER)));
    const live = (session: string, doc: string, size: Size): JsonObject =>
      ({ call: 'live', look: LOOK, fps: 60, frames: 2, sessions: [{ writer: 'agent:sess-264', session, doc, size }] });
    const replies = runGpu(gpu(), out, [live('under', under, UNDER), live('over', over, OVER)], 'AC4 the showpiece budget');
    const row = (k: number, session: string): JsonObject => {
      const r = answered(replies[k], `AC4 live ${session}`);
      const found = listOf(r['sessions']).find((s) => s['session'] === session);
      expect(isObject(found), `the live reply has a row for ${session}: ${show(r, 1200)}`).toBe(true);
      return found!;
    };
    const kept = row(0, 'under');
    expect(kept['state'], `the four declaring ${declaredMs(UNDER).toFixed(2)} ms stay within the showpiece's 4 ms: ${show(kept, 800)}`).toBe('live');
    const refused = row(1, 'over');
    expect(refused['state'], `the four declaring ${declaredMs(OVER).toFixed(2)} ms pass the showpiece's 4 ms and are refused: ${show(refused, 800)}`).toBe('refused');
    const issue = listOf(refused['issues']).find((i) => i['code'] === 'over_budget');
    expect(issue, `the refusal is over_budget: ${show(refused['issues'])}`).toBeDefined();
    expect(issue!['ids'], 'over_budget names the three costliest material operators, the costliest first').toEqual(COSTS.slice(0, 3).map(([id]) => id));
  }, TIMEOUT);
});
