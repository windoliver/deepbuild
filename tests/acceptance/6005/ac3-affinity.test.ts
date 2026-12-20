import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { bakeScene, column, type Use } from './helpers.ts';
import { AFFINITY, SOFAS, gameHourStep, pairLevel, sofaLevel } from './levels.ts';
import type { AffinityEvent } from './programs.ts';

prebuild(() => { logicBin(); });

const RATE = 60, EPS = 1e-9;
const HOUR = gameHourStep(1, RATE);
const PAIRS: [number, number][] = [[0, 1], [1, 0], [1, 2]];
const adds = (a: number, b: number, n: number, by: number): AffinityEvent[] => Array.from({ length: n }, () => ({ step: 0, a, b, by }));

function pairs(use: Use): number[][] {
  const events = [...adds(0, 1, AFFINITY.five, AFFINITY.add), ...adds(1, 2, AFFINITY.twenty, AFFINITY.add)];
  const b = bakeScene({ level: pairLevel(), rate: RATE, use, drive: { pairs: PAIRS, events } }, HOUR + 1, ['aff'], `affinities on ${use}`);
  return column(b, 'aff');
}
function clampMisses(rows: number[][]): string[] {
  const out: string[] = [];
  rows.forEach((row, k) => row.forEach((v, p) => {
    if (!(v >= -100 && v <= 100)) out.push(`pair (${PAIRS[p]![0]}, ${PAIRS[p]![1]}) reads ${v} at step ${k}, outside −100..100`);
  }));
  return out;
}

describe('#6005.630d7a8f affinity adds, decays toward 0 by game time and clamps at 100; a library that doesn\'t clamp fails; the affinity term picks the sofa beside a liked unit', () => {
  it('#6005.630d7a8f five interactions of +8 read 40, 36 one game hour later at a decay of 4, and twenty read 100', () => {
    const rows = pairs('ref');
    expect(clampMisses(rows), 'every affinity at every step lies in −100..100').toEqual([]);
    expect(rows[0]![0], 'five interactions of +8 read 40').toBe(40);
    expect(rows[0]![1], 'a pair is one number: (1, 0) reads what (0, 1) does').toBe(40);
    expect(Math.abs(rows[HOUR]![0]! - 36), `one game hour later, step ${HOUR}, it reads 36`).toBeLessThanOrEqual(EPS);
    expect(Math.abs(rows[HOUR / 2]![0]! - 38), 'half a game hour later it reads 38').toBeLessThanOrEqual(EPS);
    expect(rows[0]![2], 'twenty interactions of +8 read 100').toBe(100);
    expect(Math.abs(rows[HOUR]![2]! - 96), 'and decay to 96 an hour later').toBeLessThanOrEqual(EPS);
  }, TIMEOUT);

  it('#6005.630d7a8f a planted library that doesn\'t clamp reads 160 and fails, naming the pair', () => {
    const rows = pairs('clamp');
    expect(rows[0]![2], 'twenty interactions of +8 read 160 on the planted library').toBe(160);
    expect(clampMisses(rows)[0], 'the comparison that passes life.ref fails it, naming the pair').toBe('pair (1, 2) reads 160 at step 0, outside −100..100');
  }, TIMEOUT);

  it('#6005.630d7a8f given two equal sofas, a unit picks the one beside a unit it holds at +40 over the lower-indexed one beside a unit it holds at −40', () => {
    const plain = bakeScene({ level: sofaLevel(), rate: RATE, use: 'ref' }, 1, ['choice'], 'two sofas, no affinity');
    expect(column(plain, 'choice')[0]![0], 'with no affinity the equal sofas tie and the lower index wins').toBe(SOFAS.lower);
    const events: AffinityEvent[] = [{ step: 0, a: 0, b: SOFAS.liked, by: SOFAS.held }, { step: 0, a: 0, b: SOFAS.disliked, by: -SOFAS.held }];
    const held = bakeScene({ level: sofaLevel(), rate: RATE, use: 'ref', drive: { pairs: [[0, SOFAS.liked], [0, SOFAS.disliked]], events } }, 1, ['choice', 'aff'], 'two sofas beside a liked and a disliked unit');
    expect(column(held, 'aff')[0], 'unit 0 holds unit 1 at +40 and unit 2 at −40').toEqual([SOFAS.held, -SOFAS.held]);
    expect(column(held, 'choice')[0]![0], 'it picks the higher-indexed sofa, beside the unit it holds at +40').toBe(SOFAS.higher);
  }, TIMEOUT);
});
