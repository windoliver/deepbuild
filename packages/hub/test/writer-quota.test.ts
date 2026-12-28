import { expect, it } from 'vitest';
import { DEFAULT_PATCHES_PER_S, PatchRate } from '../src/writer-quota.js';

function rateAt(clock: { t: number }): PatchRate {
  return new PatchRate(() => clock.t);
}

it('admits the default patches a second and names the exact wait for the next, never 0', () => {
  const clock = { t: 0 };
  const rate = rateAt(clock);
  for (let i = 0; i < DEFAULT_PATCHES_PER_S; i++) {
    clock.t = i * 10;
    expect(rate.admit('agent:alpha')).toBeUndefined();
  }
  clock.t = 500;
  expect(rate.admit('agent:alpha')).toBe(500);
  clock.t = 999.25;
  expect(rate.admit('agent:alpha')).toBe(1);
  clock.t = 1000;
  expect(rate.admit('agent:alpha')).toBeUndefined();
  expect(rate.admit('agent:alpha')).toBe(10);
});

it('keeps one quota per writer', () => {
  const clock = { t: 0 };
  const rate = rateAt(clock);
  for (let i = 0; i < DEFAULT_PATCHES_PER_S; i++) rate.admit('agent:alpha');
  expect(rate.admit('agent:alpha')).toBe(1000);
  expect(rate.admit('agent:bravo')).toBeUndefined();
  expect(rate.admit('you')).toBeUndefined();
});
