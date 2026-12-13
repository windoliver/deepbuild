import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, arrayAt, bakeCall, bakeOf, bins, entryAt, exampleOf, failsNaming, fixtureOf, fixturePasses, guideOf, none, onMac, pieceOf, prebuild, rateOf,
  runFixtures, type Bake, type Example,
} from './helpers.ts';

prebuild(() => { bins(); });

const PLANTED = 'example_shots_from_step_seed';
const SEEDS = [275_061, 275_062, 275_063, 275_064, 275_065, 275_066, 275_067, 275_068];
const FIRST = 10;
const SHIFTED = 11;
const SECOND_SEAT = 20;
const AGAIN = 40;
const STEPS = 50;

const spreadAt = (b: Bake, k: number): number[] => arrayAt(b, k, 'shots.spread').map(Number);
const shotsAt = (b: Bake, k: number): number[] => arrayAt(b, k, 'shots.shots').map(Number);

function spreadProblems(ex: Example): string[] {
  const rate = rateOf(ex.params);
  const fire = (k: number, seat: number) => entryAt('fire', k, rate, 1, seat);
  const calls = SEEDS.flatMap((seed) => {
    const p = pieceOf(ex, { id: 'shots', seed });
    return [
      bakeCall(p, { steps: STEPS, track: [fire(FIRST, 1), fire(SECOND_SEAT, 2), fire(AGAIN, 1)] as never }),
      bakeCall(p, { steps: STEPS, track: [fire(SHIFTED, 1), fire(SECOND_SEAT, 2), fire(AGAIN, 1)] as never }),
    ];
  });
  const replies = onMac(calls);
  const out: string[] = [];
  const firsts: number[] = [];
  SEEDS.forEach((seed, i) => {
    const on = bakeOf(replies[2 * i]!, `the shot spread with seed ${seed}, its first shot at step ${FIRST}`);
    const late = bakeOf(replies[2 * i + 1]!, `the shot spread with seed ${seed}, its first shot at step ${SHIFTED}`);
    if (on.traps.length || late.traps.length) out.push(`seed ${seed}: the shot spread traps`);
    const [a, b] = [spreadAt(on, FIRST)[0], spreadAt(late, SHIFTED)[0]];
    for (const [v, k] of [[a, FIRST], [b, SHIFTED]] as const) if (!(Number.isInteger(v) && v! >= -60 && v! <= 60)) out.push(`seed ${seed}: seat 1's spread at step ${k} is ${v}, not −60 to 60 milliradians`);
    if (a !== b) out.push(`seed ${seed}: seat 1's first shot, stamped at step ${SHIFTED}, spreads ${b}; stamped at step ${FIRST} it spreads ${a}`);
    if (spreadAt(on, SECOND_SEAT)[1] !== spreadAt(late, SECOND_SEAT)[1]) out.push(`seed ${seed}: seat 2's first shot, at step ${SECOND_SEAT}, spreads ${spreadAt(late, SECOND_SEAT)[1]} after the shift and ${spreadAt(on, SECOND_SEAT)[1]} without it`);
    if (spreadAt(on, AGAIN)[0] !== spreadAt(late, AGAIN)[0]) out.push(`seed ${seed}: seat 1's second shot, at step ${AGAIN}, spreads ${spreadAt(late, AGAIN)[0]} after the shift and ${spreadAt(on, AGAIN)[0]} without it`);
    if (JSON.stringify(shotsAt(on, STEPS - 1)) !== JSON.stringify([2, 1])) out.push(`seed ${seed}: shots reads ${JSON.stringify(shotsAt(on, STEPS - 1))} at the end, not seat 1's 2 and seat 2's 1`);
    firsts.push(a!);
  });
  if (new Set(firsts).size === 1) out.push(`seat 1's first shot spreads ${firsts[0]} for all eight seeds: the spread doesn't follow the seed init gets`);
  return out;
}

describe(`${AC[6]} the shot spread keys each shot by its seat and number, not the step`, () => {
  it(`${AC[6]} the shot spread draws the same spread when its fire entry is stamped one step later, and its fixture passes`, () => {
    const ex = exampleOf('shots');
    none(spreadProblems(ex), 'the shot spread keeps each shot\'s spread when its fire lands a step later');
    const [run] = runFixtures([{ fixture: fixtureOf(guideOf(), 'shot_spread_shots').raw, assets: [ex.program.bytes] }], 'AC6');
    none(fixturePasses(run!, 'shot_spread_shots'), 'the shot spread\'s fixture passes');
  }, TIMEOUT);

  it(`${AC[6]} ${PLANTED}'s shot spread draws another spread for the shift, naming the step`, () => {
    const ex = exampleOf('shots', PLANTED);
    expect(ex.program.sha, 'the planted source is another program than the one the document names').not.toBe(ex.params['program']);
    failsNaming(spreadProblems(ex), [`step ${SHIFTED}`], PLANTED);
  }, TIMEOUT);
});
