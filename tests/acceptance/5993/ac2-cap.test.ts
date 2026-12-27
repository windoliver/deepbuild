import { describe, expect, it } from 'vitest';
import { Replica, driveBin, macOnly, scalar } from '../184/helpers.ts';
import { AC, AT_THE_POINT, CAR, COLUMNS, PLANTS, ROWS, RULE, SPEED, relaunchAt, type Plant } from './fixtures.ts';
import {
  TIMEOUT, ask, bakeCall, blowsOf, deepest, dentedRun, firstNames, moved, none, numbersOf, offsetsOf, pastTheCap, prebuild, show, statesOf, undented,
  type JsonObject, type JsonValue,
} from './helpers.ts';
import { LOGIC_STEPS, READER, readerPlay } from './reader.ts';

prebuild();

const COUNT = COLUMNS * ROWS;
const STEPS = 600;
const TRACK = [relaunchAt(240), relaunchAt(480)];
const seatOfThree = () => undented({ speed: SPEED }, STEPS, TRACK);

function threeHits(plant?: Plant) {
  const what = plant ?? 'three hits at 10 m/s';
  const { seat, reply: plain } = seatOfThree();
  const steps = blowsOf(plain, statesOf(plain, CAR, STEPS + 1, 'the plain car'), 'the plain car').map((b) => b.step);
  const [reply] = ask([bakeCall(dentedRun({ speed: SPEED }, seat, STEPS, TRACK), steps)], plant);
  const offsets = offsetsOf(reply, steps, COUNT, what);
  const blows = blowsOf(reply!, statesOf(reply!, CAR, STEPS + 1, what), what);
  const third = blows[2]?.step ?? -1;
  return { reply: reply!, blows, offsets, failures: third < 0 ? ['no third hit'] : [...pastTheCap(offsets.get(third)!, third), ...moved(offsets.get(third)!, AT_THE_POINT, RULE.cap, third)] };
}

describe(`${AC[2]} three hits on one point stop at the cap, and the reading says so`, () => {
  it(`${AC[2]} three hits at 10 m/s leave the vertex at the 0.12 m cap, and the output of kart#bonnet's dent reads the deepest offset after each`, () => {
    const { reply, blows, offsets, failures } = threeHits();
    expect(blows.map((b) => Math.round(b.speed * 100) / 100), 'three hits at 10 m/s').toEqual([SPEED, SPEED, SPEED]);
    none(failures, 'the bonnet after three hits');
    const read = numbersOf(reply, 'dent', STEPS + 1, 'three hits');
    expect(read[blows[0]!.step - 1], 'the reading before the first hit').toBe(0);
    none(blows.flatMap((b, k) => {
      const deep = deepest(offsets.get(b.step)!);
      const want = k === 0 ? 0.07 : RULE.cap;
      return Math.abs(read[b.step]! - deep) <= 1e-6 && Math.abs(deep - want) <= 0.001 ? [] : [`after hit ${k + 1} (step ${b.step}) the dent reads ${read[b.step]} m, the deepest offset is ${deep} m, and the rule gives ${want} m`];
    }), 'the reading after each hit');
  }, TIMEOUT);

  it(`${AC[2]} a logic item reads lab.kart#bonnet.dent as 0.12 m at its first step after the third hit`, async () => {
    macOnly();
    const replica = await Replica.start(driveBin('debug'));
    const reply = await replica.call(readerPlay(seatOfThree().seat)) as JsonObject;
    expect(reply['ok'], `the playtest of the crash runs: ${show(reply)}`).toBe(true);
    expect(reply['trap'], 'no logic step traps').toBeNull();
    const values = reply['values'] as { [name: string]: JsonValue[] };
    const [dent, hits] = [values[`${READER}.dent`]!.map(scalar), values[`${READER}.hits`]!.map(scalar)];
    const firstAfter = (n: number): number => hits.findIndex((h) => h >= n);
    expect([firstAfter(1), firstAfter(2), firstAfter(3)].every((k) => k > 0 && k < LOGIC_STEPS), `the logic sees three hits: ${hits.at(-1)}`).toBe(true);
    expect(dent[firstAfter(1) - 1], 'before the first hit').toBe(0);
    expect(Math.abs(dent[firstAfter(1)]! - 0.07), `at the first logic step after the first hit it reads ${dent[firstAfter(1)]} m, not 0.070 m`).toBeLessThanOrEqual(0.001);
    expect(Math.abs(dent[firstAfter(3)]! - RULE.cap), `at logic step ${firstAfter(3)}, the first after the third hit, it reads ${dent[firstAfter(3)]} m, not 0.12 m`).toBeLessThanOrEqual(1e-6);
  }, TIMEOUT);

  it(`${AC[2]} (twin: ${PLANTS.dentUncapped}) a dent with no cap goes 0.21 m deep and fails, naming the vertex and its depth`, () => {
    const { failures } = threeHits(PLANTS.dentUncapped);
    firstNames(failures, /^vertex \d+ of bonnet is 0\.\d+ m deep at step \d+, past the 0\.1200 m cap$/, PLANTS.dentUncapped);
    expect(failures.join('\n'), 'the hit point is 0.21 m deep').toMatch(new RegExp(`vertex ${AT_THE_POINT} of bonnet is 0\\.2(09|10)\\d m deep`));
  }, TIMEOUT);
});
