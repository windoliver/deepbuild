import { expect, it } from 'vitest';
import { claudeLimitStop, planWindowsOf } from '../src/hookmap.js';
import type { HookMeta } from '../src/wire.js';

const NOW = Date.UTC(2026, 10, 29, 12, 0, 0);
const HOUR = 3_600_000;
const ACCOUNT = '0a1532c0-de15-4a11-9c0d-acc0ffee1532';
type Windows = Map<string, { used: number; resets: number | null; at: number }>;

const runnerHolding = (windows?: Windows) => ({ account: () => ACCOUNT, windowsOf: () => windows });
const stopFailure = (error: string): HookMeta => ({ id: 'hook-1', agent: 'claude-code', event: 'StopFailure', session: 's1', cwd: '/w', transcript: '', pid: 1, ppid: 1, matched: [], fields: { error } }) as HookMeta;

function limitStopRead(windows?: Windows): { data: Record<string, unknown>; said: string[]; blockSignature: string | undefined } {
  const data: Record<string, unknown> = { cause: 'rate_limited' };
  const said: string[] = [];
  const blockSignature = claudeLimitStop(data, stopFailure('rate_limit'), runnerHolding(windows), NOW, undefined, (reading) => said.push(reading));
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
  expect(planWindowsOf(runnerHolding(windows), blockSignature!)).toBe(windows);
  expect(planWindowsOf(runnerHolding(windows), 'sig:0000000000000000'), "another block's signature").toBeUndefined();
});
