import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { admitOn } from '../../../packages/hub/src/admission.ts';

const SEED = 0x3867;
const RUNS = 500;
const CHECK_MB = 1000;
const HEAVY_MB = 4000;
const fewPeaks = fc.array(fc.integer({ min: 1, max: 64_000 }), { maxLength: 2 });
const classConstant = fc.constantFrom(CHECK_MB, HEAVY_MB);
const show = (value: unknown): string => JSON.stringify(value, (_key, v: unknown) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v));

describe('#3867.17715a84 a declared peak above 0 and under half a megabyte', () => {
  it('#3867.17715a84 admitOn([], 0.4, 1000) gives {"mb":1,"on":"declared"}', () => {
    expect(admitOn([], 0.4, CHECK_MB)).toEqual({ mb: 1, on: 'declared' });
  });

  it('#3867.17715a84 a run with one or two clean peaks that declares 0.4 MB is admitted on 1 MB, from its declaration', () => {
    expect(admitOn([700], 0.4, CHECK_MB)).toEqual({ mb: 1, on: 'declared' });
    expect(admitOn([700, 800], 0.4, HEAVY_MB)).toEqual({ mb: 1, on: 'declared' });
  });

  it('#3867.17715a84 every declared peak above 0 and under 0.5 MB, with fewer than three clean peaks, is admitted on 1 MB, from its declaration', () => {
    const tiny = fc.double({ min: 0, max: 0.5, minExcluded: true, maxExcluded: true, noNaN: true });
    const out = fc.check(fc.property(fewPeaks, tiny, classConstant, (peaks, declared, constant) => {
      expect(admitOn(peaks, declared, constant)).toEqual({ mb: 1, on: 'declared' });
    }), { seed: SEED, numRuns: RUNS });
    expect(out.counterexample, `[peaks, declared, constant] not admitted on {"mb":1,"on":"declared"}: ${show(out.counterexample)}`).toBeNull();
    expect(out.numRuns, 'every generated declaration was tried').toBe(RUNS);
  });
});

describe('#3867.0a59c6d5 a declared peak that is not a finite number', () => {
  it.each([NaN, Infinity, -Infinity])('#3867.0a59c6d5 a declared peak of %s is refused by a throw whose message names it, with no admission returned', (declared) => {
    for (const [peaks, constant] of [[[], CHECK_MB], [[700, 800], HEAVY_MB]] as const) {
      let admitted: unknown;
      let caught: unknown;
      try {
        admitted = admitOn(peaks, declared, constant);
      } catch (error) {
        caught = error;
      }
      expect(admitted, `admitOn(${show(peaks)}, ${declared}, ${constant}) admits nothing, but it returned ${show(admitted)}`).toBeUndefined();
      expect(caught, `admitOn(${show(peaks)}, ${declared}, ${constant}) throws an Error`).toBeInstanceOf(Error);
      expect((caught as Error).message, 'the message names the declared value').toContain(String(declared));
    }
  });
});

describe('#3867.f0814caf a declared whole number from 1, and no declaration, as today', () => {
  it('#3867.f0814caf admitOn([], 900, 1000) gives {"mb":900,"on":"declared"}', () => {
    expect(admitOn([], 900, CHECK_MB)).toEqual({ mb: 900, on: 'declared' });
  });

  it('#3867.f0814caf a declared 1 MB, and a declared 900 MB beside one or two clean peaks, are admitted as declared', () => {
    expect(admitOn([], 1, CHECK_MB)).toEqual({ mb: 1, on: 'declared' });
    expect(admitOn([700], 900, CHECK_MB)).toEqual({ mb: 900, on: 'declared' });
    expect(admitOn([700, 800], 900, HEAVY_MB)).toEqual({ mb: 900, on: 'declared' });
  });

  it('#3867.f0814caf a run that declares nothing is admitted on its class constant: 1000 for a check, 4000 for a heavy command', () => {
    expect(admitOn([], undefined, CHECK_MB)).toEqual({ mb: 1000, on: 'class' });
    expect(admitOn([], undefined, HEAVY_MB)).toEqual({ mb: 4000, on: 'class' });
    expect(admitOn([700, 800], undefined, CHECK_MB)).toEqual({ mb: 1000, on: 'class' });
  });

  it('#3867.f0814caf every declared whole number of megabytes from 1, with fewer than three clean peaks, is admitted on itself, from its declaration', () => {
    const whole = fc.integer({ min: 1, max: 0x7fff_ffff });
    const out = fc.check(fc.property(fewPeaks, whole, classConstant, (peaks, declared, constant) => {
      expect(admitOn(peaks, declared, constant)).toEqual({ mb: declared, on: 'declared' });
    }), { seed: SEED, numRuns: RUNS });
    expect(out.counterexample, `[peaks, declared, constant] not admitted on its declared number: ${show(out.counterexample)}`).toBeNull();
    expect(out.numRuns, 'every generated declaration was tried').toBe(RUNS);
  });

  it('#3867.f0814caf every run with fewer than three clean peaks that declares nothing is admitted on its class constant', () => {
    const out = fc.check(fc.property(fewPeaks, classConstant, (peaks, constant) => {
      expect(admitOn(peaks, undefined, constant)).toEqual({ mb: constant, on: 'class' });
    }), { seed: SEED, numRuns: RUNS });
    expect(out.counterexample, `[peaks, constant] not admitted on its class constant: ${show(out.counterexample)}`).toBeNull();
    expect(out.numRuns, 'every generated run was tried').toBe(RUNS);
  });
});
