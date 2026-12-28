import { describe, expect, it } from 'vitest';
import { taskUsage } from '../../../packages/readings/src/index.ts';
import { claudePlanSession, CODEX_THREAD, codexPlanSession, COMPACT_308, corpusText, fixtureText, SUBAGENT_308, subagentSession308 } from './helpers.ts';

const compactSession308 = () => claudePlanSession(COMPACT_308, 'acct-1', [corpusText('claude-code/2.1.308/compact/transcript.jsonl')]);
const firstRollout = () => fixtureText('codex/0.160.0/resume/rollout-first.jsonl');
const resumedRollout = () => fixtureText('codex/0.160.0/resume/rollout-resumed.jsonl');
const tokensOf = (t: { input: number; output: number; cache_write: number; cache_read: number }) =>
  ({ input: t.input, output: t.output, cache_write: t.cache_write, cache_read: t.cache_read });

describe('#2006 a task\'s tokens come from its transcripts by each agent\'s counting rules', () => {
  it('#2006.c6e73d55 a task\'s tokens equal a hand count of its two Claude Code transcripts, the subagent\'s file included and each message counted once', () => {
    const usage = taskUsage('task:2006a', [subagentSession308(true), compactSession308()]);
    expect(usage.task).toBe('task:2006a');
    expect(usage.sessions.map((s) => s.session)).toEqual([SUBAGENT_308, COMPACT_308]);
    expect(tokensOf(usage.sessions[0]!.tokens), 'the 2.1.308 subagent session: its transcript plus agent-aa655931df71547ef.jsonl').toEqual({ input: 12, output: 316, cache_write: 14504, cache_read: 126460 });
    expect(tokensOf(usage.sessions[1]!.tokens), 'the 2.1.308 compact session').toEqual({ input: 6, output: 97, cache_write: 15030, cache_read: 90304 });
    expect(tokensOf(usage.tokens), 'the task, summed over its sessions').toEqual({ input: 18, output: 413, cache_write: 29534, cache_read: 216764 });
    expect(usage.tokens.exact).toBe(true);
  });

  it('#2006.c6e73d55 a session\'s subagent file adds its own tokens to the session, and nothing else', () => {
    const without = taskUsage('task:2006b', [subagentSession308(false)]);
    const withSub = taskUsage('task:2006b', [subagentSession308(true)]);
    expect(tokensOf(without.tokens), 'the main transcript alone').toEqual({ input: 8, output: 255, cache_write: 9154, cache_read: 96764 });
    expect(tokensOf(withSub.tokens), 'the main transcript and its subagent').toEqual({ input: 12, output: 316, cache_write: 14504, cache_read: 126460 });
  });

  it('#2006.aaae1bfe a resumed Codex thread counts its two rollouts once: the resumed rollout\'s carried total adds nothing', () => {
    const usage = taskUsage('task:2006c', [codexPlanSession(CODEX_THREAD, 'acct-codex', [firstRollout(), resumedRollout()])]);
    expect(tokensOf(usage.tokens), 'the thread\'s four requests, cache hits taken out of input').toEqual({ input: 15326, output: 253, cache_write: 0, cache_read: 55040 });
    expect(usage.tokens.exact).toBe(true);
  });

  it('#2006.aaae1bfe a task that holds only the resumed rollout counts only what grew after the resume', () => {
    const usage = taskUsage('task:2006d', [codexPlanSession(CODEX_THREAD, 'acct-codex', [resumedRollout()])]);
    expect(tokensOf(usage.sessions[0]!.tokens), 'the resumed rollout\'s two requests, its first total a baseline').toEqual({ input: 7800, output: 128, cache_write: 0, cache_read: 27648 });
    expect(tokensOf(usage.tokens)).toEqual({ input: 7800, output: 128, cache_write: 0, cache_read: 27648 });
  });

  it('#2006.aaae1bfe the first rollout alone counts its own two requests', () => {
    const usage = taskUsage('task:2006e', [codexPlanSession(CODEX_THREAD, 'acct-codex', [firstRollout()])]);
    expect(tokensOf(usage.tokens)).toEqual({ input: 7526, output: 125, cache_write: 0, cache_read: 27392 });
  });
});
