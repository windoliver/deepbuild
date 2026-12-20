import { describe, expect, it } from 'vitest';
import { TIMEOUT, arr, int, logicBin, prebuild, show, type JsonObject } from '../190/helpers.ts';
import { CHECKS, bakeScene, column, fieldOf, judge, lifePiece, type Scene, type Use } from './helpers.ts';
import { DAY, HOME, gameHourStep, homeLevel } from './levels.ts';

prebuild(() => { logicBin(); });

const RATE = 60;
const TWO_DAYS = gameHourStep(48, RATE);
const RUN_SPAN = Math.round((HOME.for * RATE * DAY.length) / 24);
const BOUND = { runs: HOME.runs, seed: HOME.seed, below: HOME.below, for: HOME.for };
const APART = { runs: HOME.runs, seed: HOME.seed };
const scene = (oneSlot: boolean, use: Use): Scene => ({ level: homeLevel(oneSlot), rate: RATE, use, drive: { needs: [0, 1, 2, 3], below: HOME.below, seeded: !oneSlot } });

function starved(under: number[][], units: number): string[] {
  const out: string[] = [];
  for (let u = 0; u < units; u++) {
    for (let n = 0; n < HOME.needs; n++) {
      let from = -1;
      for (let k = 0; k < under.length; k++) {
        if (under[k]![HOME.needs * u + n] === 1) { if (from < 0) from = k; } else from = -1;
        if (from >= 0 && k - from === RUN_SPAN) { out.push(`unit ${u} need ${n} step ${k}`); break; }
      }
    }
  }
  return out.sort();
}
const temperamentsOf = (f: JsonObject): number[] => arr(f['temperaments'], 'a life.apart failure\'s temperaments').map((t) => int(t, 'a temperament'));

describe('#6005.9f0c888c sixteen units of 4 temperaments pass life.bound and life.apart over 20 seeded runs; a one-slot level fails life.bound and a library that drops the weights fails life.apart', () => {
  it('#6005.9f0c888c sixteen units of 4 temperaments over 20 seeded runs of 2 game days pass life.reach, life.bound and life.apart, each unit nearest its own temperament (16 of 16)', () => {
    const rules = judge(lifePiece(scene(false, 'ref')), TWO_DAYS, { [CHECKS.reach]: {}, [CHECKS.bound]: BOUND, [CHECKS.apart]: APART });
    expect([rules[CHECKS.reach]!.verdict, rules[CHECKS.reach]!.fails], `${CHECKS.reach} passes the home level: ${show(rules[CHECKS.reach]!.raw)}`).toEqual(['PASS', []]);
    const bound = rules[CHECKS.bound]!;
    expect([bound.verdict, bound.fails], `${CHECKS.bound} passes: no need stays under 20 longer than a game hour: ${show(bound.raw)}`).toEqual(['PASS', []]);
    expect(bound.raw['runs'], `${CHECKS.bound} read 20 seeded runs`).toBe(HOME.runs);
    const apart = rules[CHECKS.apart]!;
    expect([apart.verdict, apart.fails], `${CHECKS.apart} passes: ${show(apart.raw)}`).toEqual(['PASS', []]);
    expect([apart.raw['runs'], apart.raw['units'], apart.raw['nearest_own']], 'over 20 runs, 16 of 16 units lie nearest their own temperament').toEqual([HOME.runs, HOME.units, HOME.units]);
  }, TIMEOUT);

  it('#6005.9f0c888c a planted level with one food slot for 16 units fails life.bound, naming the unit, the need and the step the hour ran out', () => {
    const level = homeLevel(true);
    expect(level.table.offers.filter((o) => o.needs.some((n) => n.need === 0)).map((o) => o.slots), 'the planted level\'s only food offer has one slot').toEqual([1]);
    const b = bakeScene(scene(true, 'ref'), TWO_DAYS, ['under'], 'the one-slot level, one run');
    const want = starved(column(b, 'under'), HOME.units);
    expect(want.length, 'in a straight run some unit\'s hunger stays under 20 for a game hour').toBeGreaterThan(0);
    expect(want.some((w) => / need 0 step /.test(w)), `hunger is among the needs that run out: ${want.slice(0, 5).join(' | ')}`).toBe(true);
    const bound = judge(lifePiece(scene(true, 'ref')), TWO_DAYS, { [CHECKS.bound]: BOUND })[CHECKS.bound]!;
    expect(bound.verdict, `${CHECKS.bound} fails the one-slot level: ${show(bound.raw)}`).toBe('FAIL');
    const runs = [...new Set(bound.fails.map((f) => fieldOf(f, 'run')))].sort((a, b) => a - b);
    expect(runs, 'every one of the 20 runs, alike since the level seeds nothing, fails').toEqual(Array.from({ length: HOME.runs }, (_, i) => i));
    for (const r of runs) {
      const got = bound.fails.filter((f) => fieldOf(f, 'run') === r).map((f) => `unit ${fieldOf(f, 'unit')} need ${fieldOf(f, 'need')} step ${fieldOf(f, 'step')}`).sort();
      expect(got, `run ${r} names each unit, the need and the step its hour under 20 ran out`).toEqual(want);
    }
  }, TIMEOUT);

  it('#6005.9f0c888c a planted library that drops the weights fails life.apart, naming the two temperaments it can\'t tell apart', () => {
    const apart = judge(lifePiece(scene(false, 'weights')), TWO_DAYS, { [CHECKS.apart]: APART })[CHECKS.apart]!;
    expect(apart.verdict, `${CHECKS.apart} fails the planted library: ${show(apart.raw)}`).toBe('FAIL');
    expect(apart.fails.length, 'it names at least one unit').toBeGreaterThan(0);
    for (const f of apart.fails) {
      const [own, other] = temperamentsOf(f);
      expect([temperamentsOf(f).length, own !== other, own === fieldOf(f, 'unit') % HOME.temperaments, other! >= 0 && other! < HOME.temperaments],
        `each failure names the unit, its own temperament and a second it can't be told from: ${show(f)}`).toEqual([2, true, true, true]);
    }
    expect(Number(apart.raw['nearest_own']), 'fewer than 16 of 16 units lie nearest their own temperament').toBeLessThan(HOME.units);
  }, TIMEOUT);
});
