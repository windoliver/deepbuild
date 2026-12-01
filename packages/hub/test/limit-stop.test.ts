import { expect, it } from 'vitest';
import { claudeLimitStop, planWindowsOf, spentWindowOf, type SpentWindow } from '../src/hookmap.js';
import type { HookMeta } from '../src/wire.js';

const NOW = Date.UTC(2026, 10, 29, 12, 0, 0);
const HOUR = 3_600_000;
const ACCOUNT = '0a1532c0-de15-4a11-9c0d-acc0ffee1532';
type Windows = Map<string, { used: number; resets: number | null; at: number }>;
const SHIPPED: SpentWindow = { errors: ['rate_limit'], share: 95 };

const runnerHolding = (windows?: Windows) => ({ account: () => ACCOUNT, windowsOf: () => windows });
const stopFailure = (error: string): HookMeta => ({ id: 'hook-1', agent: 'claude-code', event: 'StopFailure', session: 's1', cwd: '/w', transcript: '', pid: 1, ppid: 1, matched: [], fields: { error } }) as HookMeta;

function limitStopRead(windows?: Windows, rule: SpentWindow = SHIPPED, error = 'rate_limit'): { data: Record<string, unknown>; said: string[]; blockSignature: string | undefined } {
  const data: Record<string, unknown> = { cause: 'rate_limited' };
  const said: string[] = [];
  const blockSignature = claudeLimitStop(data, stopFailure(error), rule, runnerHolding(windows), NOW, undefined, (reading) => said.push(reading));
  return { data, said, blockSignature };
}

it("a spent window's stop says which window stopped the session and when that window resets", () => {
  const weeklyResets = NOW + 30 * HOUR;
  const { data, said } = limitStopRead(new Map([['five_hour', { used: 20, resets: NOW + 2 * HOUR, at: NOW }], ['seven_day', { used: 100, resets: weeklyResets, at: NOW }]]));
  expect(data).toEqual({ cause: 'plan_window_spent', plan_resets: weeklyResets });
  expect(said).toHaveLength(1);
  expect(said[0]).toContain('weekly');
  expect(said[0]).toContain(new Date(weeklyResets).toISOString());
  expect(said[0]).not.toContain('5-hour');
});

it("a spent window's block is answered by its own account's readings and by no other block's", () => {
  const windows: Windows = new Map([['five_hour', { used: 100, resets: NOW + 2 * HOUR, at: NOW }]]);
  const { blockSignature } = limitStopRead(windows);
  expect(blockSignature).toMatch(/^sig:[0-9a-f]{16}$/);
  expect(limitStopRead(windows).blockSignature, 'the same account in another session').toBe(blockSignature);
  expect(planWindowsOf(runnerHolding(windows), SHIPPED, blockSignature!)).toEqual({ readings: windows, share: 95 });
  expect(planWindowsOf(runnerHolding(windows), { errors: ['rate_limit'], share: 90 }, blockSignature!)?.share, "the share is the facts'").toBe(90);
  expect(planWindowsOf(runnerHolding(windows), undefined, blockSignature!), 'facts with no spentWindow entry').toBeUndefined();
  expect(planWindowsOf(runnerHolding(windows), SHIPPED, 'sig:0000000000000000'), "another block's signature").toBeUndefined();
});

it("Claude Code's facts name the stop errors that read the account's windows and the share past which one is spent", () => {
  expect(spentWindowOf('claude-code')).toMatchObject(SHIPPED);
  expect(spentWindowOf('claude'), 'the name its hooks send').toMatchObject(SHIPPED);
  expect(spentWindowOf('codex'), 'an agent whose facts give no such entry').toBeUndefined();
});

it('the share and the errors that read the windows are the ones the facts give', () => {
  const windows: Windows = new Map([['five_hour', { used: 92, resets: NOW + 2 * HOUR, at: NOW }]]);
  expect(limitStopRead(windows).data, 'at 92% under a 95% share').toEqual({ cause: 'rate_limited' });
  expect(limitStopRead(windows, { errors: ['rate_limit'], share: 90 }).data, 'at 92% under a 90% share').toEqual({ cause: 'plan_window_spent', plan_resets: NOW + 2 * HOUR });
  expect(limitStopRead(windows, { errors: ['overloaded'], share: 90 }).data, 'a rate_limit stop the facts do not list').toEqual({ cause: 'rate_limited' });
  expect(limitStopRead(windows, { errors: ['overloaded'], share: 90 }, 'overloaded').data, 'an overloaded stop the facts list').toEqual({ cause: 'plan_window_spent', plan_resets: NOW + 2 * HOUR });
  const data = { cause: 'rate_limited' };
  const said: string[] = [];
  expect(claudeLimitStop(data, stopFailure('rate_limit'), undefined, runnerHolding(windows), NOW, undefined, (reading) => said.push(reading)), 'facts with no spentWindow entry').toBeUndefined();
  expect({ data, said }).toEqual({ data: { cause: 'rate_limited' }, said: [] });
});
