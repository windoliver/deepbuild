import { describe, expect, it } from 'vitest';
import { AC, CAR, COLUMNS, PLANTS, ROWS, SPEED, relaunchAt, repairAt, type Plant } from './fixtures.ts';
import {
  TIMEOUT, ask, bakeCall, blowsOf, dentedRun, dentsByTheRule, every, firstNames, hashesOf, none, numbersOf, offTheRule, offsetsOf, prebuild, seconds, seekCall,
  seekDiffers, statesOf, undented, useTemp,
} from './helpers.ts';

prebuild();
const temp = useTemp();

const COUNT = COLUMNS * ROWS;
const STEPS = 960;
const REPAIR = 600;
const LAUNCHES = [relaunchAt(240), relaunchAt(720)];
const TRACK = [LAUNCHES[0]!, repairAt(REPAIR), LAUNCHES[1]!];
const SEEKS = [10, 130, 430, 670, 910];
const BACK_AND_FORWARD = [430, 670, 130, 910, 10];
const seat = () => undented({ speed: SPEED }, STEPS, LAUNCHES).seat;

function repairedRun(plant?: Plant) {
  const store = temp();
  const run = dentedRun({ speed: SPEED }, seat(), STEPS, TRACK);
  const asked = [...new Set([...SEEKS, REPAIR - 1, REPAIR, REPAIR + 1, ...every(620, 740, 20), STEPS])].sort((a, b) => a - b);
  const [played, ...sought] = ask([bakeCall(run, asked, { store }), ...BACK_AND_FORWARD.map((to) => seekCall(run, store, to))], plant);
  const offsets = offsetsOf(played, asked, COUNT, plant ?? 'the repaired run');
  const straight = { hashes: hashesOf(played, 'the repaired run'), offsets, given: null };
  return { played: played!, asked, offsets, failures: BACK_AND_FORWARD.flatMap((to, k) => seekDiffers(straight, sought[k], to, COUNT)) };
}

describe(`${AC[3]} a repair at step 600 undents the car, a later hit dents it from 0, and seeking equals playing`, () => {
  it(`${AC[3]} two hits dent it, every offset is 0 from step 600, and the hit after dents from 0 by the rule`, () => {
    const { played, asked, offsets } = repairedRun();
    const blows = blowsOf(played, statesOf(played, CAR, STEPS + 1, 'the repaired run'), 'the repaired run');
    expect(blows.map((b) => (b.step < REPAIR ? 'before' : 'after')), 'two hits before the repair and one after').toEqual(['before', 'before', 'after']);
    none(offsets.get(REPAIR)!.flatMap((o, v) => (o.every((x) => x === 0) ? [] : [`vertex ${v} is still offset by ${JSON.stringify(o)} at ${seconds(REPAIR)}`])), 'the repair puts every offset at 0');
    none(asked.flatMap((step) => offTheRule(offsets.get(step)!, dentsByTheRule(seat(), blows, step, [REPAIR]), step)), 'the offsets before, between and after the repair');
    const read = numbersOf(played, 'dent', STEPS + 1, 'the repaired run');
    expect([Math.abs(read[REPAIR - 1]! - 0.12) <= 1e-6, read[REPAIR], Math.abs(read[STEPS]! - 0.07) <= 0.001], `the dent reads 0.12, 0 and 0.07 m: ${read[REPAIR - 1]}, ${read[REPAIR]}, ${read[STEPS]}`).toEqual([true, 0, true]);
  }, TIMEOUT);

  it(`${AC[3]} seeks to ${SEEKS.map(seconds).join(', ')} equal playing by every offset and the full-state hash`, () => {
    none(repairedRun().failures, 'the seeks against playing');
  }, TIMEOUT);

  it(`${AC[3]} (twin: ${PLANTS.repairOffTrack}) a repair kept in the drawing and not on the input track is lost on a seek back and forward and fails, naming the time`, () => {
    firstNames(repairedRun(PLANTS.repairOffTrack).failures, /^at 5\.583 s \(step 670\) a seek offsets vertex \d+ of bonnet by /, PLANTS.repairOffTrack);
  }, TIMEOUT);
});
