import { describe, expect, it } from 'vitest';
import { accountWindows, taskUsage } from '../../../packages/readings/src/index.ts';
import { claudeLocalListenerSession, claudePlanSession, corpusText, CRASH_308, fixtureText, LOCAL_LISTENER, SUBAGENT_308, subagentSession308 } from './helpers.ts';

const crashSession308 = () => claudePlanSession(CRASH_308, 'acct-1', [corpusText('claude-code/2.1.308/crash/transcript.jsonl')]);
const localSession = () => claudeLocalListenerSession(LOCAL_LISTENER, 'acct-1', [fixtureText('claude-code/2.1.308/local-listener/transcript.jsonl')]);
const RESETS = Date.parse('2026-10-28T08:00:00.000Z');
const READINGS = [
  { account: 'acct-1', window: 'five_hour' as const, used_percent: 10, resets_at: RESETS, at: Date.parse('2026-10-28T04:50:00.000Z') },
  { account: 'acct-1', window: 'five_hour' as const, used_percent: 12, resets_at: RESETS, at: Date.parse('2026-10-28T05:05:00.000Z') },
];
const tokensOf = (t: { input: number; output: number; cache_write: number; cache_read: number }) =>
  ({ input: t.input, output: t.output, cache_write: t.cache_write, cache_read: t.cache_read });

describe('#2006 a session off the agent\'s own route is "not on a plan"', () => {
  it('#2006.2b215b0b a Claude Code session on ANTHROPIC_BASE_URL at a local listener shows its tokens on the task marked "not on a plan"', () => {
    const usage = taskUsage('task:2006i', [subagentSession308(false), crashSession308(), localSession()]);
    const row = usage.sessions.find((s) => s.session === LOCAL_LISTENER);
    expect(row, `session ${LOCAL_LISTENER} has a row on the task`).toBeDefined();
    expect(tokensOf(row!.tokens), 'its reply\'s usage, counted once across its two blocks').toEqual({ input: 1200, output: 310, cache_write: 0, cache_read: 0 });
    expect(row!.on_plan).toBe(false);
    expect(row!.line).toContain('not on a plan');
    for (const plan of usage.sessions.filter((s) => s.session !== LOCAL_LISTENER)) {
      expect(plan.on_plan, `session ${plan.session} is on its plan`).toBe(true);
      expect(plan.line).not.toContain('not on a plan');
    }
  });

  it('#2006.2b215b0b the account\'s 5-hour window and its learned tokens-to-percent mapping are the same with the local-listener session as without it', () => {
    const plan = [subagentSession308(false), crashSession308()];
    const without = accountWindows('acct-1', plan, READINGS);
    const withLocal = accountWindows('acct-1', [...plan, localSession()], READINGS);
    expect(without.account).toBe('acct-1');
    expect([...without.five_hour.sessions].sort(), 'the plan sessions in the window').toEqual([CRASH_308, SUBAGENT_308].sort());
    expect(without.five_hour.tokens, 'the two plan sessions\' tokens, all four kinds').toBe(141101);
    expect(without.rates['claude-haiku-5-5'], 'tokens per percent: 141101 tokens over a 2-point rise').toBeCloseTo(70550.5, 6);
    expect(withLocal.five_hour.sessions, `session ${LOCAL_LISTENER} (ANTHROPIC_BASE_URL at a local listener) moved the account's 5-hour window`).not.toContain(LOCAL_LISTENER);
    expect(withLocal.five_hour, `session ${LOCAL_LISTENER} (ANTHROPIC_BASE_URL at a local listener) moved the account's 5-hour window`).toEqual(without.five_hour);
    expect(withLocal.rates, `session ${LOCAL_LISTENER} (ANTHROPIC_BASE_URL at a local listener) taught the tokens-to-percent mapping`).toEqual(without.rates);
  });

  it('#2006.2b215b0b the task\'s window share leaves out the local-listener session\'s tokens', () => {
    const rates = { 'claude-haiku-5-5': 70550.5 };
    const plan = taskUsage('task:2006j', [subagentSession308(false), crashSession308()], { rates });
    const mixed = taskUsage('task:2006j', [subagentSession308(false), crashSession308(), localSession()], { rates });
    expect(plan.share!.percent).toBeCloseTo(2, 6);
    expect(mixed.share!.percent, `session ${LOCAL_LISTENER} moved the task's window share`).toBeCloseTo(plan.share!.percent, 9);
  });
});
