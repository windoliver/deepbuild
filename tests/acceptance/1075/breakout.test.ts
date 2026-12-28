import { describe, expect, it } from 'vitest';
import { appRun, declaredOf, failsNaming, firstStepHolding, none, runFor, str } from '../945/helpers.ts';
import { physicsCorpus, physicsExamples, world } from './helpers.ts';
import { BREAKOUT, BRICKS, BRICKS_BY, MODULE, breakoutFailures, bricksOf, type BreakoutSide } from './judges.ts';

const HONEST: BreakoutSide = { goal: 'cleared', goalAt: 2400, bricks: [...Array<number>(2400).fill(24), 0, 0], ranVerdict: 'PASS', ranGoal: 'cleared', ranStep: 2400 };

describe(`AC2 #1075.1bbb00df ${BREAKOUT}'s bot clears the wall`, () => {
  it(`AC2 #1075.1bbb00df ${BREAKOUT}'s bot reaches its end state, ${BRICKS} == 0, by step 3,600, in its corpus run and in a play of its recorded track`, () => {
    failsNaming(breakoutFailures({ ...HONEST, goalAt: BRICKS_BY, ranStep: BRICKS_BY, bricks: [...Array<number>(BRICKS_BY).fill(24), 0] }), [BREAKOUT, 'by step 3,600'], 'a planted bot that clears the wall one step late');
    failsNaming(breakoutFailures({ ...HONEST, goalAt: null, ranStep: null, bricks: Array<number>(BRICKS_BY).fill(3) }), [BREAKOUT, 'by step 3,600'], 'a planted bot that never clears the wall');
    failsNaming(breakoutFailures({ ...HONEST, bricks: [...Array<number>(2400).fill(24), 2, 0] }), [BREAKOUT, `${BRICKS} == 2`], 'a planted end state that holds with two bricks left');
    failsNaming(breakoutFailures({ ...HONEST, bricks: [24, 0, ...Array<number>(2400).fill(0)] }), [BREAKOUT, `first reads 0 at step 1`], 'a planted end state that holds long after the wall is cleared');
    failsNaming(breakoutFailures({ ...HONEST, bricks: Array<number>(2402).fill(0) }), [BREAKOUT, 'at its first step'], 'a planted wall with no bricks to clear');
    failsNaming(breakoutFailures({ ...HONEST, ranStep: 2399 }), [BREAKOUT, 'corpus run says'], 'a planted corpus run that names another step');
    none(breakoutFailures(HONEST), 'a planted run that clears the wall at step 2,400');
    expect([bricksOf(5), bricksOf([0]), bricksOf([1, 2]), bricksOf(undefined)], 'a bricks array reads as one count').toEqual([5, 0, null, null]);

    const example = physicsExamples().find((e) => e.name === BREAKOUT);
    if (!example) return expect.fail(`the installed ${MODULE} examples hold no ${BREAKOUT}`);
    const run = runFor(physicsCorpus(), example, `the ${MODULE} examples`);
    const goal = declaredOf(example).goal;
    const when = str(goal['when'], `${BREAKOUT}'s goal's when`);
    const item = when.slice(0, when.indexOf('.'));
    const played = appRun(example, run.bot.track, { steps: Math.min(example.steps, BRICKS_BY), world: world() }, `${BREAKOUT}, on its bot's recorded track`);
    none(breakoutFailures({
      goal: goal['name'], goalAt: firstStepHolding(played, when), bricks: played.arrays.map((arrays) => bricksOf(arrays[`${item}.${BRICKS}`])),
      ranVerdict: run.bot.verdict, ranGoal: run.bot.goal, ranStep: run.bot.step,
    }), `${BREAKOUT}'s bot against its wall of bricks, read from ${item}.${BRICKS}`);
  });
});
