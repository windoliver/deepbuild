import { describe, expect, it } from 'vitest';
import { taskUsage } from '../../../packages/readings/src/index.ts';
import { claudePlanSession, CRASH_MID_TURN, fixtureText } from './helpers.ts';

const crashMidTurn = () => claudePlanSession(CRASH_MID_TURN, 'acct-1', [fixtureText('claude-code/2.1.308/crash-mid-turn/transcript.jsonl')]);
const RATES = { 'claude-haiku-5-5': 1_000_000 };
const CAPTURED = { input: 4, output: 94, cache_write: 8293, cache_read: 61323 };
const tokensOf = (t: { input: number; output: number; cache_write: number; cache_read: number }) =>
  ({ input: t.input, output: t.output, cache_write: t.cache_write, cache_read: t.cache_read });

describe('#2006 every count says exact or estimate, and a missing turn reads "not captured"', () => {
  it('#2006.70f62a1e the token count is exact, and the API-price equivalent and a small task\'s window share are estimates', () => {
    const usage = taskUsage('task:2006f', [crashMidTurn()], { rates: RATES });
    expect(usage.tokens.exact).toBe(true);
    expect(tokensOf(usage.tokens)).toEqual(CAPTURED);
    expect(usage.lines[0], 'the task\'s token total line').toContain('exact');
    expect(usage.lines[0]).not.toContain('estimate');
    expect(usage.share, 'the task\'s share of the 5-hour window').not.toBeNull();
    expect(usage.share!.window).toBe('five_hour');
    expect(usage.share!.estimate).toBe(true);
    expect(usage.share!.percent).toBeCloseTo(0.069714, 6);
    expect(usage.share!.text).toContain('estimate');
    const prices = usage.money.filter((m) => m.channel === 'plan');
    expect(prices, 'one API-price equivalent for the plan\'s tokens').toHaveLength(1);
    expect(prices[0]!.basis).toBe('estimate');
    expect(prices[0]!.usd).toBeCloseTo(0.00231923, 9);
    expect(prices[0]!.text).toContain('estimate');
  });

  it('#2006.70f62a1e a turn whose usage record never reached the transcript reads "not captured" on the session row, never 0', () => {
    const usage = taskUsage('task:2006g', [crashMidTurn()], { rates: RATES });
    const row = usage.sessions[0]!;
    expect(row.session).toBe(CRASH_MID_TURN);
    expect(row.turns, 'the whole first turn, then the turn that died mid-write').toHaveLength(2);
    expect(row.turns[0]!.tokens).toEqual(CAPTURED);
    expect(row.turns[1]!.tokens, 'the torn turn is not captured, not zero tokens').toBe('not captured');
    expect(row.not_captured).toBe(1);
    expect(tokensOf(row.tokens), 'the row sums only what was captured').toEqual(CAPTURED);
    expect(row.line).toContain('not captured');
  });

  it('#2006.70f62a1e the task\'s total says one turn wasn\'t captured', () => {
    const usage = taskUsage('task:2006h', [crashMidTurn()], { rates: RATES });
    expect(usage.not_captured).toBe(1);
    expect(usage.lines[0]).toContain('1 turn not captured');
  });
});
