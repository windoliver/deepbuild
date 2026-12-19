import { describe, expect, test } from 'vitest';
import {
  AC, CROSSED, FLOAT, FLOAT_ALONG, FLOAT_SPEED, FLOAT_STEPS, HEIGHT_WITHIN, TIMEOUT, ask, bake, failFailures, floatFailures, floatOf,
  floatWorld, kitCall, prebuild, show, type Float,
} from './helpers.ts';

prebuild(['release']);

const shown = (f: Float): string =>
  `height farthest from launch ${f.far.toFixed(5)} m (step ${f.farStep}); first step outside 1 cm ${String(f.out)}; ${f.along.toFixed(3)} m along +X at 2 s`;

describe(`${AC[3]} backspin whose lift equals the ball's weight holds it level`, () => {
  test(`${AC[3]} the ball launched level at 27.97 m/s, spun 2,880°/s about +Z, stays within 1 cm of its launch height for 2 s and is 55.95 m along within 0.5%`, () => {
    expect([FLOAT_SPEED.toFixed(2), FLOAT_ALONG.toFixed(2)], 'g·m ÷ (S·|ω|) and the distance it flies in 2 s, as the issue prints them').toEqual(['27.97', '55.95']);
    const run = ask([bake(floatWorld(), FLOAT_STEPS)]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const f = floatOf(run.replies[0]!, 'the float world');
    expect(typeof f === 'string' ? f : '', 'the float world bakes, a state of the ball after each of 240 steps').toBe('');
    console.log(`float: ${shown(f as Float)}`);
    const failures = floatFailures(FLOAT.name, f as Float);
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[3]} a planted law with the wrong sense (${CROSSED}) drives the ball down and fails, naming the height and the step`, () => {
    const run = ask([{ call: 'behavior_fixtures' }, kitCall(), bake(floatWorld(), FLOAT_STEPS)], { planted: CROSSED });
    expect(run.problem, `${run.what} answers: the planted law runs`).toBe('');
    const r = floatOf(run.replies[2]!, `the float world under ${CROSSED}`);
    expect(typeof r === 'string' ? r : '', `${CROSSED} bakes the float world`).toBe('');
    const f = r as Float;
    console.log(`${CROSSED}: ${shown(f)}`);
    expect(f.out !== null && f.far < -HEIGHT_WITHIN, `${CROSSED} drives the ball down past 1 cm: ${shown(f)}`).toBe(true);
    const failures = floatFailures(FLOAT.name, f);
    expect(failures.some((x) => x.includes('height') && x.includes(`step ${String(f.out)}`)), `a failure names the height and the step ${String(f.out)}; failures:\n  ${failures.join('\n  ')}`).toBe(true);
    const kit = failFailures(run.replies[0]!, run.replies[1]!, FLOAT, `deep-physics --planted ${CROSSED}`);
    const row = kit.row;
    if (row && row.raw['step'] !== f.out) kit.failures.push(`${FLOAT.name}'s row names step ${show(row.raw['step'])}, not ${String(f.out)}, the first step the same bake leaves 1 cm`);
    if (row && !(row.what.includes('height') && row.what.includes(`step ${String(f.out)}`))) kit.failures.push(`${FLOAT.name}'s fail doesn't name the height and step ${String(f.out)}: ${JSON.stringify(row.what)}`);
    expect(kit.failures, kit.failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
