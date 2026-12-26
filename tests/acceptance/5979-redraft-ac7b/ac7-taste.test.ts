import { describe, expect, it } from 'vitest';
import { cleanBuilds } from '../524/helpers.ts';
import { CAR, GATE_NAMES, GOALS, RATE, SEED, SPAN, STUCK, rideIface, walkerBot } from '../5979/fixtures.ts';
import {
  TIMEOUT, courseOf, keep, lockPlay, logicBin, macOnly, none, playtest, positions, prebuild, prebuildLogic, runSeed, runsOf, seatedSeries, shown, stage, useTemp,
} from '../5979/helpers.ts';
import {
  ID, STEPS_A_FRAME, WORLD_RATE, drawAndKeep, notBackOnFoot, notBeside, notSeated, offTheRun, recordedCall, shotFollowing, shotOfBoth, statesDrawn, townScene, trackOf,
} from './helpers.ts';

prebuild(['shipped']);
prebuildLogic(() => { logicBin(); });
cleanBuilds();
const temp = useTemp();

describe(`${ID} one taste call on the canvas's own pictures of the walker beside the car, seated in it and back on foot, and a recording of its run`, () => {
  it(`${ID} the walker bot's run boards, drives, leaves and reaches the goal, its three stills show what their names say, and the recorded taste call says the stills and the recording look right`, async () => {
    macOnly();
    const piece = await keep();
    const s = await stage();
    const from = s.plays.length;
    const r = await playtest(s, { piece: piece.at, bots: [walkerBot()], runs: 1, seed: SEED, span: SPAN, stuck: STUCK, goals: GOALS, play: await lockPlay(rideIface({ graphSha: piece.graphSha })) });
    expect([r.outcome, r.testsRun], `the walker with a drive leg reaches the goal: ${shown(r)}`).toEqual(['passed', 1]);
    const reply = runsOf(s, piece.at, from, [runSeed(SEED, 0)])[0]!.run.reply;
    const ended = courseOf(positions(reply), seatedSeries(reply), GATE_NAMES).goal;
    expect(ended, 'the run\'s unit passes the four gates and stands in the goal').toBeGreaterThan(0);

    const seconds = Math.min(SPAN, Math.ceil(ended / RATE) + 2);
    const steps = seconds * WORLD_RATE;
    const track = trackOf(reply, steps);
    const drawn = statesDrawn(townScene('The walker\'s town', seconds, { eye: [40, 30, -20], at: [0, 0, 20] }), track, steps);
    none(offTheRun(drawn, reply), 'the drawn world follows the walker bot\'s run');
    const path = drawn.walker.map((w) => w.pos);
    const course = courseOf(path, drawn.walker.map((w) => Number(w.seated === CAR)), GATE_NAMES);
    expect(course.gates.length, `the drawn run passes the four gates in order: ${JSON.stringify(course)}`).toBe(GATE_NAMES.length);
    const order = [0, course.boarded, course.gates[0]!, course.gates[3]!, course.left, course.goal];
    expect(order, 'the drawn run boards, drives through the gates, leaves and then reaches the goal on foot').toEqual([...new Set(order)].sort((a, b) => a - b));

    const stills = [
      { name: 'beside-the-car', frame: Math.floor((course.boarded - 1) / STEPS_A_FRAME), wrong: notBeside },
      { name: 'seated-in-the-car', frame: Math.round((course.boarded + course.left) / 2 / STEPS_A_FRAME), wrong: notSeated },
      { name: 'back-on-foot', frame: Math.ceil((course.left + 12) / STEPS_A_FRAME), wrong: notBackOnFoot },
    ].map(({ name, frame, wrong }) => {
      const [walker, car] = [drawn.walker[frame * STEPS_A_FRAME]!, drawn.car[frame * STEPS_A_FRAME]!];
      none(wrong(walker, car), `the still ${name}, at step ${frame * STEPS_A_FRAME}, shows the character ${name.replaceAll('-', ' ')}`);
      return { name, frame, scene: townScene(`The character ${name.replaceAll('-', ' ')}`, seconds, shotOfBoth(walker, car)) };
    });

    const files = drawAndKeep(temp(), stills, townScene('The walker bot\'s run', seconds, shotFollowing(path, seconds)), seconds, track);
    expect(recordedCall(files), 'your taste call').toBe('looks_right');
  }, 4 * TIMEOUT);
});
