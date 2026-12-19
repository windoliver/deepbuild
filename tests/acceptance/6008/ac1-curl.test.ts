import { describe, expect, test } from 'vitest';
import {
  AC, CROSSED, CURL, CURL_STEPS, DOWNRANGE, HELD, SPEED, SPEED_WITHIN, SPIN, TIMEOUT, WITHIN, ask, bake, curlFailures, curlOf, curlWorld,
  failFailures, kitCall, prebuild, radiusAt, show, sideAt, type Curl,
} from './helpers.ts';

prebuild(['release']);

const RADIUS = radiusAt(SPEED, SPIN);
const SIDE = sideAt(RADIUS);
const DUE = { speed: SPEED, radius: RADIUS, side: SIDE };
const shown = (c: Curl): string =>
  `radius ${c.radius.toFixed(4)} m; z at ${DOWNRANGE} m along +X ${c.side === null ? 'never reached' : `${c.side.toFixed(4)} m`}; speed farthest from ${SPEED} m/s ${c.speed.toFixed(5)} m/s (step ${c.speedStep})`;

describe(`${AC[1]} spin_lift turns a spinning ball's velocity about its spin, curling it on a circle at its speed`, () => {
  test(`${AC[1]} the ball keeps 25 m/s within 0.1% at every step for 5 s, curls toward −Z on a circle of 71.29 m within 1%, and is 2.863 m toward −Z at 20 m along +X, within 1%`, () => {
    expect([RADIUS.toFixed(2), SIDE.toFixed(3), ((SPIN * Math.PI) / 180).toFixed(2)], 'm·v ÷ (S·|ω|), the side at 20 m and |ω|, as the issue prints them').toEqual(['71.29', '2.863', '50.27']);
    const run = ask([bake(curlWorld(), CURL_STEPS)]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const c = curlOf(run.replies[0]!, SPEED, 'the curl world');
    expect(typeof c === 'string' ? c : '', 'the curl world bakes, a state of the ball after each of 600 steps').toBe('');
    console.log(`curl: ${shown(c as Curl)}`);
    const failures = curlFailures(CURL.name, c as Curl, DUE);
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[1]} a planted law taking v × ω (${CROSSED}) curls toward +Z and fails, naming the side`, () => {
    const run = ask([{ call: 'behavior_fixtures' }, kitCall(), bake(curlWorld(), CURL_STEPS)], { planted: CROSSED });
    expect(run.problem, `${run.what} answers: the planted law runs`).toBe('');
    const c = curlOf(run.replies[2]!, SPEED, `the curl world under ${CROSSED}`);
    expect(typeof c === 'string' ? c : '', `${CROSSED} bakes the curl world`).toBe('');
    const curl = c as Curl;
    console.log(`${CROSSED}: ${shown(curl)}`);
    const mirrored = Math.abs(curl.radius - RADIUS) <= WITHIN * RADIUS && curl.side !== null && Math.abs(curl.side - SIDE) <= WITHIN * SIDE;
    expect(mirrored, `${CROSSED} curls toward +Z on the same circle, +${SIDE.toFixed(3)} m at 20 m: ${shown(curl)}`).toBe(true);
    const failures = curlFailures(CURL.name, curl, DUE);
    expect(failures.some((f) => f.includes('+Z')), `a failure names the side, +Z; failures:\n  ${failures.join('\n  ')}`).toBe(true);
    const kit = failFailures(run.replies[0]!, run.replies[1]!, CURL, `deep-physics --planted ${CROSSED}`);
    const row = kit.row;
    if (row && !/\+\s?Z\b/i.test(row.what)) kit.failures.push(`${CURL.name}'s fail doesn't name the side, +Z: ${JSON.stringify(row.what)}`);
    if (row && !(typeof row.raw['side'] === 'number' && Math.abs(row.raw['side'] - SIDE) <= WITHIN * SIDE)) kit.failures.push(`${CURL.name}'s row reads side ${show(row.raw['side'])}, not +${SIDE.toFixed(3)} m within 1%`);
    expect(kit.failures, kit.failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[1]} a planted law holding S (ω × v) over the step (${HELD}) gains speed and fails, naming the speed`, () => {
    const run = ask([{ call: 'behavior_fixtures' }, kitCall(), bake(curlWorld(), CURL_STEPS)], { planted: HELD });
    expect(run.problem, `${run.what} answers: the planted law runs`).toBe('');
    const c = curlOf(run.replies[2]!, SPEED, `the curl world under ${HELD}`);
    expect(typeof c === 'string' ? c : '', `${HELD} bakes the curl world`).toBe('');
    const curl = c as Curl;
    console.log(`${HELD}: ${shown(curl)}`);
    expect(curl.speed > SPEED * (1 + SPEED_WITHIN), `${HELD} gains speed past 0.1%: ${shown(curl)}`).toBe(true);
    const failures = curlFailures(CURL.name, curl, DUE);
    expect(failures.some((f) => f.includes('speed')), `a failure names the speed; failures:\n  ${failures.join('\n  ')}`).toBe(true);
    const kit = failFailures(run.replies[0]!, run.replies[1]!, CURL, `deep-physics --planted ${HELD}`);
    const row = kit.row;
    if (row && !row.what.includes('speed')) kit.failures.push(`${CURL.name}'s fail doesn't name the speed: ${JSON.stringify(row.what)}`);
    if (row && !(typeof row.raw['speed'] === 'number' && row.raw['speed'] > SPEED * (1 + SPEED_WITHIN))) kit.failures.push(`${CURL.name}'s row reads speed ${show(row.raw['speed'])}, not past ${SPEED} m/s by more than 0.1%`);
    expect(kit.failures, kit.failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
