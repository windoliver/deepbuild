import { describe, expect, it } from 'vitest';
import { taskUsage } from '../../../packages/readings/src/index.ts';
import { claudeApiKeySession, claudePlanSession, corpusText, SUBAGENT_299, SUBAGENT_304, SUBAGENT_308, subagentSession308 } from './helpers.ts';

const PLAN_ESTIMATE = 0.00292674 + 0.00295902;
const API_KEY_CHARGED = 0.00321286;
const mixedTask = () => taskUsage('task:2006k', [
  subagentSession308(false),
  claudePlanSession(SUBAGENT_304, 'acct-1', [corpusText('claude-code/2.1.304/subagent/transcript.jsonl')]),
  claudeApiKeySession(SUBAGENT_299, 'acct-1', [corpusText('claude-code/2.1.299/subagent/transcript.jsonl')]),
]);

describe('#2006 money says charged or estimate, and its channel', () => {
  it('#2006.1818c569 two plan sessions and one API-key session show the plan\'s share as an estimate that is not a charge and the API key\'s cost as charged, each on its own line', () => {
    const usage = mixedTask();
    expect(usage.sessions.map((s) => [s.session, s.channel])).toEqual([[SUBAGENT_308, 'plan'], [SUBAGENT_304, 'plan'], [SUBAGENT_299, 'API key']]);
    const plan = usage.money.filter((m) => m.channel === 'plan');
    const apiKey = usage.money.filter((m) => m.channel === 'API key');
    expect(plan, 'one plan line').toHaveLength(1);
    expect(apiKey, 'one API-key line').toHaveLength(1);
    expect(plan[0]!.basis).toBe('estimate');
    expect(plan[0]!.usd, 'the two plan sessions at list prices').toBeCloseTo(PLAN_ESTIMATE, 9);
    expect(plan[0]!.text).toContain('plan');
    expect(plan[0]!.text).toContain('estimate');
    expect(plan[0]!.text).toContain('not a charge');
    expect(plan[0]!.text).not.toContain('charged');
    expect(apiKey[0]!.basis).toBe('charged');
    expect(apiKey[0]!.usd, 'the API-key session at list prices').toBeCloseTo(API_KEY_CHARGED, 9);
    expect(apiKey[0]!.text).toContain('API key');
    expect(apiKey[0]!.text).toContain('charged');
    expect(apiKey[0]!.text).not.toContain('not a charge');
    expect(usage.lines).toContain(plan[0]!.text);
    expect(usage.lines).toContain(apiKey[0]!.text);
  });

  it('#2006.1818c569 no line adds the plan\'s estimate and the API key\'s charge into one dollar figure', () => {
    const usage = mixedTask();
    expect(usage.money, 'the task\'s money is its two channel lines and nothing more').toHaveLength(2);
    for (const m of usage.money) expect(m.usd, `money line "${m.text}" sums the plan's estimate and the API key's charge`).not.toBeCloseTo(PLAN_ESTIMATE + API_KEY_CHARGED, 9);
    const dollarLines = usage.lines.filter((l) => l.includes('$'));
    expect(dollarLines.sort(), 'every line with a dollar figure is one channel\'s money line').toEqual(usage.money.map((m) => m.text).sort());
  });
});
