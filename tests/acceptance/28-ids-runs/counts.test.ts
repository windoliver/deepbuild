import { describe, expect, it } from 'vitest';
import { runsNeeded, verdict } from '../../../packages/verdicts/src/index.ts';
import { check, checkOf, claim, COMMIT, int, mulberry32, run } from '../28/helpers.ts';

const neededFor = (accept: string): number | string => {
  const got = runsNeeded({ accept });
  return got.ok ? got.needed : `not ok: ${got.reason}`;
};

const exact = (accept: string): { num: bigint; den: bigint } => {
  const m = /^(\d+)(?:\.(\d+))?%$/.exec(accept)!;
  const digits = m[2] ?? '';
  return { num: BigInt(m[1]! + digits), den: 100n * 10n ** BigInt(digits.length) };
};
const atMostFivePercent = (accept: string, n: number): boolean => {
  const { num, den } = exact(accept);
  return 20n * (den - num) ** BigInt(n) <= den ** BigInt(n);
};

const rateFrom = (seed: number): string => {
  const rng = mulberry32(seed);
  const whole = int(rng, 100);
  const places = int(rng, 3);
  let frac = '';
  for (let i = 0; i < places; i++) frac += String(int(rng, 10));
  if (whole === 0 && !/[1-9]/.test(frac)) return `${1 + int(rng, 99)}%`;
  return places ? `${whole}.${frac}%` : `${whole}%`;
};

const verdictWithPasses = (accept: string, passes: number) => {
  const c = check('unit', { accept });
  return verdict(claim({ checks: [c], runs: Array.from({ length: passes }, () => run(c, COMMIT, 'passed')) }));
};

const valueNamed = (reasons: readonly string[], value: string): boolean => {
  const escaped = value.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
  const outsideRanges = reasons.join('\n').replace(/\b(?:between|from)?\s*-?\d+(?:\.\d+)?%?\s*(?:and|to|-|–)\s*-?\d+(?:\.\d+)?%/gi, ' ');
  return new RegExp(`(?<![\\d.])${escaped}(?![\\d.%])`).test(outsideRanges);
};

describe('#28.5f1494e0 p = 10% needs 29 clean runs and p = 45% needs 6, never a rounded-down 5', () => {
  it('runsNeeded gives 29 for 10% and 6 for 45%, since 0.55^5 is above 5% and 0.55^6 is not', () => {
    expect(atMostFivePercent('45%', 5)).toBe(false);
    expect(atMostFivePercent('45%', 6)).toBe(true);
    expect(neededFor('10%')).toBe(29);
    expect(neededFor('45%')).toBe(6);
  });

  it('a 45% check with five clean runs still has runs to come, and with six it passes', () => {
    const five = verdictWithPasses('45%', 5);
    expect(checkOf(five, 'unit').needed).toBe(6);
    expect(five.outcome).toBe('pending');
    const six = verdictWithPasses('45%', 6);
    expect(checkOf(six, 'unit').needed).toBe(6);
    expect(checkOf(six, 'unit').clean).toBe(6);
    expect(six.outcome).toBe('PASS');
  });

  it('a 10% check with 28 clean runs ended is INCONCLUSIVE, with 29 it is PASS', () => {
    const c = check('unit', { accept: '10%', state: 'ended' });
    const short = verdict(claim({ checks: [c], runs: Array.from({ length: 28 }, () => run(c, COMMIT, 'passed')) }));
    expect(checkOf(short, 'unit').outcome).toBe('INCONCLUSIVE');
    expect(verdictWithPasses('10%', 29).outcome).toBe('PASS');
  });

  it('property: over 3,000 seeded rates the count is the least n with (1 - p)^n <= 5%, compared exactly', () => {
    const wrong: string[] = [];
    for (let seed = 1; seed <= 3000; seed++) {
      const accept = rateFrom(seed);
      const n = neededFor(accept);
      if (typeof n !== 'number') { wrong.push(`${accept}: ${n}`); continue; }
      if (!atMostFivePercent(accept, n)) wrong.push(`${accept}: ${n} runs leave (1 - p)^n above 5%`);
      if (n > 1 && atMostFivePercent(accept, n - 1)) wrong.push(`${accept}: ${n} runs, but ${n - 1} already reach 5%`);
    }
    expect(wrong).toEqual([]);
  });
});

describe('#28.4e2ede47 p = 1% needs 299, p = 95% exactly 1, bad rates BLOCK naming the value, no rate needs 1', () => {
  it('runsNeeded gives 299 for 1% and exactly 1 for 95%', () => {
    expect(neededFor('1%')).toBe(299);
    expect(neededFor('95%')).toBe(1);
    expect(atMostFivePercent('95%', 1)).toBe(true);
  });

  it('a 95% check passes on one clean run', () => {
    const v = verdictWithPasses('95%', 1);
    expect(checkOf(v, 'unit').needed).toBe(1);
    expect(v.outcome).toBe('PASS');
  });

  for (const bad of ['0%', '100%', '-5%', '10']) {
    it(`accept ${bad} is not a rate: runsNeeded refuses it and the check is BLOCKED naming ${bad}`, () => {
      const got = runsNeeded({ accept: bad });
      expect(got.ok).toBe(false);
      expect(valueNamed([got.ok ? '' : got.reason], bad)).toBe(true);
      const v = verdictWithPasses(bad, 3);
      const result = checkOf(v, 'unit');
      expect(result.outcome).toBe('BLOCKED');
      expect(valueNamed(result.reasons, bad)).toBe(true);
      expect(v.outcome).toBe('BLOCKED');
    });
  }

  it('a check with no runs or accept needs 1 and passes on one clean run', () => {
    expect(runsNeeded({})).toEqual({ ok: true, needed: 1 });
    const c = check('unit');
    const v = verdict(claim({ checks: [c], runs: [run(c, COMMIT, 'passed')] }));
    expect(checkOf(v, 'unit').needed).toBe(1);
    expect(v.outcome).toBe('PASS');
  });
});
