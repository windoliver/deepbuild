import { describe, expect, test } from 'vitest';
import {
  AC, CURL_STEPS, HALF_SPIN, SLOW, SPEED, SPIN, SQUARED, TIMEOUT, WITHIN, ask, bake, curlFailures, curlOf, curlWorld, prebuild,
  radiusAt, sideAt, type Curl,
} from './helpers.ts';

prebuild(['release']);

const SLOW_RADIUS = radiusAt(SLOW, SPIN);
const SLOW_DUE = { speed: SLOW, radius: SLOW_RADIUS, side: sideAt(SLOW_RADIUS) };
const HALF_DUE = { speed: SPEED, radius: radiusAt(SPEED, HALF_SPIN) };
const shown = (c: Curl): string => `radius ${c.radius.toFixed(4)} m; z at 20 m along +X ${c.side === null ? 'never reached' : `${c.side.toFixed(4)} m`}`;

describe(`${AC[2]} the circle's radius goes as the speed over the spin`, () => {
  test(`${AC[2]} at 12.5 m/s the ball circles at 35.64 m and is 6.140 m to the side at 20 m, within 1%, and at half the spin it circles at 142.58 m`, () => {
    expect([SLOW_RADIUS.toFixed(2), SLOW_DUE.side.toFixed(3), HALF_DUE.radius.toFixed(2)], 'the issue\'s worked answers').toEqual(['35.64', '6.140', '142.58']);
    const run = ask([bake(curlWorld(SLOW), CURL_STEPS), bake(curlWorld(SPEED, HALF_SPIN), CURL_STEPS)]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const [slow, half] = [curlOf(run.replies[0]!, SLOW, 'the curl world at 12.5 m/s'), curlOf(run.replies[1]!, SPEED, 'the curl world at half the spin')];
    expect([slow, half].filter((c) => typeof c === 'string'), 'both worlds bake').toEqual([]);
    console.log(`12.5 m/s: ${shown(slow as Curl)}; half the spin: ${shown(half as Curl)}`);
    const failures = [...curlFailures('12.5 m/s', slow as Curl, SLOW_DUE), ...curlFailures('half the spin', half as Curl, HALF_DUE)];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[2]} a planted law in v² tuned to match at 25 m/s (${SQUARED}) circles at 71.29 m at 12.5 m/s and fails, naming the radius`, () => {
    const run = ask([bake(curlWorld(SLOW), CURL_STEPS)], { planted: SQUARED });
    expect(run.problem, `${run.what} answers: the planted law runs`).toBe('');
    const c = curlOf(run.replies[0]!, SLOW, `the curl world at 12.5 m/s under ${SQUARED}`);
    expect(typeof c === 'string' ? c : '', `${SQUARED} bakes the curl world at 12.5 m/s`).toBe('');
    const curl = c as Curl;
    console.log(`${SQUARED} at 12.5 m/s: ${shown(curl)}`);
    const wide = radiusAt(SPEED, SPIN);
    expect(Math.abs(curl.radius - wide) <= WITHIN * wide, `${SQUARED} circles at ${wide.toFixed(2)} m at 12.5 m/s: ${shown(curl)}`).toBe(true);
    const failures = curlFailures('12.5 m/s', curl, SLOW_DUE);
    expect(failures.some((f) => f.includes('radius')), `a failure names the radius; failures:\n  ${failures.join('\n  ')}`).toBe(true);
  }, TIMEOUT);
});
