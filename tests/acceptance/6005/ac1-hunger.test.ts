import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { bakeScene, column, type Use } from './helpers.ts';
import { DAY, HUNGER, HUNGER_OFFERS, gameHourStep, hungerLevel } from './levels.ts';

prebuild(() => { logicBin(); });

const EPS = 1e-9;
const STEP_AT = { 30: 4320, 60: 8640, 120: 17280 } as const;
type Rate = keyof typeof STEP_AT;

interface Read { need: number[]; choice: number[]; hour: number[] }
function hunger(use: Use, rate: Rate, steps: number): Read {
  const b = bakeScene({ level: hungerLevel(), rate, use, drive: { needs: [0] } }, steps, ['need', 'choice', 'hour'], `hunger at ${rate} Hz on ${use}`);
  return { need: column(b, 'need').map((r) => r[0]!), choice: column(b, 'choice').map((r) => r[0]!), hour: column(b, 'hour').map((r) => r[0]!) };
}
const firstAtOrUnder = (need: number[], value: number): number => need.findIndex((v) => v <= value + EPS);
function verdict(read: Read, rate: Rate): string {
  const k = firstAtOrUnder(read.need, HUNGER.at);
  const want = gameHourStep(HUNGER.hour, rate);
  if (k !== want) return `FAIL: need 0 (hunger) reads ${HUNGER.at} at step ${k}, where game hour ${HUNGER.hour} is step ${want} at ${rate} Hz`;
  if (Math.abs(read.need[k]! - HUNGER.at) > EPS) return `FAIL: need 0 (hunger) reads ${read.need[k]} at step ${k}, not ${HUNGER.at}`;
  return 'PASS';
}

describe('#6005.dd112ac4 a need drifts by game time, not by steps, and the unit turns to the nearest food at the step its hunger reaches its low', () => {
  for (const rate of [30, 60, 120] as const) {
    it(`#6005.dd112ac4 at ${rate} Hz hunger from 100 drifting 25 a game hour on a 1,440 s day reads 40 at game hour 2.4, step ${STEP_AT[rate]}, and the choice turns to the nearest food offer there`, () => {
      const K = STEP_AT[rate];
      expect(gameHourStep(HUNGER.hour, rate), `game hour ${HUNGER.hour} on a ${DAY.length} s day at ${rate} Hz is step ${K}`).toBe(K);
      const read = hunger('ref', rate, K + 1);
      expect(verdict(read, rate), 'hunger first reads 40 at the step game hour 2.4 falls on').toBe('PASS');
      expect(read.need[K - 1]! - HUNGER.at, 'a step earlier it is still above 40').toBeGreaterThan(1e-3);
      expect(read.need[0], 'hunger starts at 100').toBe(HUNGER.start);
      expect(Math.abs(read.hour[K]! - (DAY.start + HUNGER.hour)), `hour(s, ${K}) is ${DAY.start + HUNGER.hour}`).toBeLessThanOrEqual(EPS);
      expect([read.choice[0], read.choice[K - 1], read.choice[K]], 'the unit plays at the toy until its hunger reaches its low, then turns to the nearest food offer, not the lower-indexed far one').toEqual([HUNGER_OFFERS.toy, HUNGER_OFFERS.toy, HUNGER_OFFERS.nearFood]);
    }, TIMEOUT);
  }

  it('#6005.dd112ac4 a planted library that drifts by steps reads 40 at step 8,640 at 120 Hz and fails, naming the need and the step', () => {
    const read = hunger('steps', 120, STEP_AT[120] + 1);
    const k = firstAtOrUnder(read.need, HUNGER.at);
    expect(k, 'the planted library reaches 40 at step 8,640, as at 60 Hz').toBe(STEP_AT[60]);
    expect(Math.abs(read.need[k]! - HUNGER.at), 'and reads 40 there').toBeLessThanOrEqual(EPS);
    expect(verdict(read, 120), 'the comparison that passes life.ref fails it, naming the need and the step').toBe(`FAIL: need 0 (hunger) reads ${HUNGER.at} at step ${STEP_AT[60]}, where game hour ${HUNGER.hour} is step ${STEP_AT[120]} at 120 Hz`);
  }, TIMEOUT);
});
