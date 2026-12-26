import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { bakeScene, column } from './helpers.ts';
import { BED, BOWL, DAY, bedLevel, bowlLevel, gameHourStep, totalSlots } from './levels.ts';

prebuild(() => { logicBin(); });

const EPS = 1e-9;
const BED_AT = { 30: 25200, 60: 50400, 120: 100800 } as const;

function slotMisses(choices: number[][], holders: number[][], slots: number[]): string[] {
  const out: string[] = [];
  choices.forEach((row, k) => {
    let at = 0;
    slots.forEach((n, o) => {
      const choosing = row.flatMap((c, u) => (c === o ? [u] : []));
      const holding = holders[k]!.slice(at, at + n).filter((h) => h >= 0).sort((a, b) => a - b);
      at += n;
      if (choosing.length > n) out.push(`offer ${o} step ${k}: ${choosing.length} units (${choosing.join(', ')}) choose its ${n} slots`);
      if (JSON.stringify(choosing) !== JSON.stringify(holding)) out.push(`offer ${o} step ${k}: units ${choosing.join(', ') || 'none'} choose it, but its slots hold ${holding.join(', ') || 'none'}`);
      if (new Set(holding).size !== holding.length) out.push(`offer ${o} step ${k}: one unit holds two of its slots (${holding.join(', ')})`);
    });
  });
  return out;
}

describe('#6005.28b698ca a schedule turns a unit to its bed at game hour 22.0 at any rate, and a bowl of 2 slots goes to the two lowest IDs with no slot ever held twice', () => {
  for (const rate of [30, 60, 120] as const) {
    it(`#6005.28b698ca with beds from 22:00 on a day that starts at 08:00, the unit turns to its bed at game hour 22.0, step ${BED_AT[rate]} at ${rate} Hz`, () => {
      const K = BED_AT[rate];
      expect(gameHourStep(BED.hour - DAY.start, rate), `game hour 22.0 is step ${K} at ${rate} Hz`).toBe(K);
      const b = bakeScene({ level: bedLevel(), rate, use: 'ref' }, K + 1, ['choice', 'hour'], `the bed at ${rate} Hz`);
      const choice = column(b, 'choice').map((r) => r[0]!);
      const hour = column(b, 'hour').map((r) => r[0]!);
      expect(Math.abs(hour[K]! - BED.hour), `hour(s, ${K}) is 22.0`).toBeLessThanOrEqual(EPS);
      expect(hour[K - 1]!, 'a step earlier it is before 22.0').toBeLessThan(BED.hour);
      expect(choice.findIndex((c) => c === BED.bed), `the first step the unit chooses its bed is step ${K}`).toBe(K);
      expect([choice[0], choice[K - 1], choice[K]], 'it plays until 22:00, then turns to its bed').toEqual([BED.toy, BED.toy, BED.bed]);
    }, TIMEOUT);
  }

  it('#6005.28b698ca eight hungry units and a bowl of 2 slots: the two lowest IDs hold it, the rest choose the next food offer, and over 2 game days no slot has two holders at any step', () => {
    const level = bowlLevel();
    const slots = level.table.offers.map((o) => o.slots);
    const steps = gameHourStep(48, 60);
    const b = bakeScene({ level, rate: 60, use: 'ref', drive: { holders: totalSlots(level.table) } }, steps, ['choice', 'holders'], 'eight units at a bowl of 2 slots');
    const choices = column(b, 'choice');
    expect(choices[0], 'units 0 and 1 hold the bowl; units 2 to 7 choose the next food offer').toEqual([BOWL.bowl, BOWL.bowl, BOWL.food, BOWL.food, BOWL.food, BOWL.food, BOWL.food, BOWL.food]);
    expect(slotMisses(choices, column(b, 'holders'), slots).slice(0, 5), 'at every step of 2 game days each slot has at most one holder, and the units holding an offer are those choosing it').toEqual([]);
  }, TIMEOUT);
});
