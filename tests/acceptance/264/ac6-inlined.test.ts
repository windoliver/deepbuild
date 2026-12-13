import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, assetsOf, checkCall, checkedOf, errorsOf, limitsOf, numberText, packDir, requireMetal, runGpu, show, useGpu, useTemp,
  type JsonObject,
} from './helpers.ts';
import { CHAIN_BODY, TEN, chainFunction, chainOperator, ownStepsOperator, tenFetchFunction, twiceOperator, writeMap } from './fixtures.ts';

const gpu = useGpu();
const temp = useTemp();
const said = (i: JsonObject, n: number): boolean => numberText(n).test(String(i['message']));

describe(`${AC[6]} the inlined-step cap and graphs as written`, () => {
  it(`${AC[6]} an operator of exactly the inlined cap checks, one step more is refused operator_limit naming the total, and 257 steps as written are refused naming the graph`, () => {
    requireMetal();
    const out = temp();
    const packs = [packDir(out, 'chain', { 'chain.f@1': chainFunction(CHAIN_BODY), 'chain.long@1': chainFunction(257) })];
    const probe = checkedOf(runGpu(gpu(), out, [checkCall(ownStepsOperator('probe', 8), { packs })], 'AC6 the cap')[0], 'AC6 the cap');
    const cap = Number(limitsOf(probe, 'the probe')['inlined_steps']);
    expect(Number.isInteger(cap) && cap >= CHAIN_BODY + 4 && cap <= 2048, `limits.inlined_steps is the inlined cap: ${show(probe.limits)}`).toBe(true);
    expect(limitsOf(probe, 'the probe')['steps'], 'limits.steps is 256').toBe(256);
    const at = chainOperator('at-cap', cap, 'chain.f@1', CHAIN_BODY);
    const past = chainOperator('past-cap', cap + 1, 'chain.f@1', CHAIN_BODY);
    expect([at.inlined, past.inlined, at.written <= 256, past.written <= 256], 'the fixture: the two inline to the cap and one more, each within 256 steps as written').toEqual([cap, cap + 1, true, true]);
    const long = ownStepsOperator('long-own', 257);
    const calls = chainOperator('calls-long', 4 + 257, 'chain.long@1', 257);
    const [atR, pastR, longR, callsR] = runGpu(gpu(), out, [at.op, past.op, long, calls.op].map((op) => checkCall(op, { packs })), 'AC6 the step counts')
      .map((r, k) => checkedOf(r, `AC6 ${['at the cap', 'past the cap', '257 own steps', 'a 257-step function'][k]}`));
    expect(atR!.outcome, `${cap} steps inlined check: ${show(atR!.issues)}`).toBe('accepted');
    expect(pastR!.outcome, `${cap + 1} steps inlined are refused: ${show(pastR!.raw, 800)}`).toBe('refused');
    expect(errorsOf(pastR!, 'operator_limit').filter((i) => said(i, cap + 1)).length, `operator_limit names the total ${cap + 1}: ${show(pastR!.issues)}`).toBeGreaterThan(0);
    expect(errorsOf(longR!, 'operator_limit').filter((i) => said(i, 257) && show(i).includes('long-own')).length,
      `an operator of 257 steps as written is refused operator_limit naming it and 257: ${show(longR!.raw, 800)}`).toBeGreaterThan(0);
    expect(errorsOf(callsR!, 'operator_limit').filter((i) => said(i, 257) && i['function'] === 'chain.long@1').length,
      `a step function of 257 steps as written is refused operator_limit naming it and 257: ${show(callsR!.raw, 800)}`).toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC[6]} a function of 10 fetches called twice counts 20: it checks in the showpiece class and is refused operator_limit in the figure class`, () => {
    requireMetal();
    const out = temp();
    const map = writeMap(out, 0, 64);
    const packs = [packDir(out, 'ten', { 'ten.fetch@1': tenFetchFunction() })];
    const op = twiceOperator('twice', 'ten.fetch@1', map.sha);
    const [showpiece, figure] = runGpu(gpu(), out, ['showpiece', 'figure'].map((cls) => checkCall(op, { class: cls, packs, assets: assetsOf([map]) })), 'AC6 the function called twice')
      .map((r, k) => checkedOf(r, `AC6 class ${['showpiece', 'figure'][k]}`));
    expect([showpiece!.outcome, showpiece!.fetches], `in the showpiece class it checks and counts ${2 * TEN} fetches: ${show(showpiece!.raw, 800)}`).toEqual(['accepted', 2 * TEN]);
    expect(errorsOf(figure!, 'operator_limit').filter((i) => said(i, 2 * TEN) && String(i['message']).includes('twice')).length,
      `in the figure class ${2 * TEN} fetches pass 16: operator_limit naming the operator and ${2 * TEN}: ${show(figure!.raw, 800)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
