import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { AC, runScripts, type Use } from './helpers.ts';
import { HEAD, type Frame } from './programs.ts';
import { CALL } from './reference.ts';
import { rulesOf } from './rules.ts';
import { PASSED_AT, RECEIVED_AT, goalLineFrames, throughPassFrames, touchlineFrames } from './scripts.ts';

prebuild(() => { logicBin(); });

interface Called { step: number; code: number; to: number; pass: number }
const calls = (scripts: Frame[][], use: Use): Called[][] => runScripts(scripts.map((frames) => ({ rules: rulesOf(), frames, use })), `the referee's scripts on ${use}`, ['head'])
  .map(({ head }) => head.flatMap((h, step) => (h[HEAD.call] === CALL.none ? [] : [{ step, code: h[HEAD.call]!, to: h[HEAD.to]!, pass: h[HEAD.passStep]! }])));

const OFFSIDE_THEN_LEVEL = { played: 30, arrives: 30.4 }, LEVEL_THEN_PAST = { played: 30.4, arrives: 30 };

describe(`${AC[5]} the referee's calls`, () => {
  it(`${AC[5]} with a ball radius of 0.11 m, a centre 0.10 m past the touchline is in play and 0.12 m past is out, a throw-in for the side that didn't touch it last`, () => {
    const { frames, out } = touchlineFrames();
    expect(calls([frames], 'reference')[0]).toEqual([{ step: out, code: CALL.throwIn, to: 2, pass: -1 }]);
  }, TIMEOUT);

  it(`${AC[5]} a receiver 0.4 m past the second-last defender when the pass is played is offside though level when it arrives, and one level then isn't though 0.4 m past when it arrives`, () => {
    const [past, level] = calls([throughPassFrames(OFFSIDE_THEN_LEVEL), throughPassFrames(LEVEL_THEN_PAST)], 'reference');
    expect(past, 'past the defender when it is played').toEqual([{ step: RECEIVED_AT, code: CALL.offside, to: 2, pass: PASSED_AT }]);
    expect(level, 'level with the defender when it is played').toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} a ball over the goal line last touched by a defender gives a corner, by an attacker a goal kick`, () => {
    const [defender, attacker] = calls([goalLineFrames('defender'), goalLineFrames('attacker')], 'reference');
    expect(defender, 'off a defender').toEqual([{ step: 3, code: CALL.corner, to: 1, pass: -1 }]);
    expect(attacker, 'off an attacker').toEqual([{ step: 3, code: CALL.goalKick, to: 2, pass: -1 }]);
  }, TIMEOUT);

  it(`${AC[5]} a planted library that tests the ball's centre fails, naming the step`, () => {
    const { frames, inPlay, out } = touchlineFrames();
    const [first] = calls([frames], 'testsCentre')[0]!;
    expect(first?.step, `it calls the ball out at step ${inPlay}, 0.10 m past, not at step ${out}`).toBe(inPlay);
  }, TIMEOUT);

  it(`${AC[5]} a planted library that judges offside at reception fails, naming the pass`, () => {
    const wrong = calls([throughPassFrames(OFFSIDE_THEN_LEVEL), throughPassFrames(LEVEL_THEN_PAST)], 'offsideAtReception');
    expect(wrong[0], `it misses the offside of the pass played at step ${PASSED_AT}`).toEqual([]);
    expect(wrong[1]!.map((c) => [c.code, c.pass]), `and calls one on the level pass played at step ${PASSED_AT}`).toEqual([[CALL.offside, PASSED_AT]]);
  }, TIMEOUT);
});
