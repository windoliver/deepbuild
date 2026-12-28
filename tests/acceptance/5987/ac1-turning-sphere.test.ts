import { describe, expect, it } from 'vitest';
import {
  AC, ALONG_X, BALL, PEAK, TIMEOUT, TURN_STEPS, TURN_TRACK, WORLD_AXES, ask, bake, fmt, near, prebuild, turnFailures, turnOf, turningWorld,
} from './helpers.ts';

prebuild();

const ID = AC[1];
const turn = (planted?: typeof WORLD_AXES) => turnOf(ask([bake(turningWorld(), TURN_STEPS, TURN_TRACK, [BALL])], planted, 'the turning sphere')[0]!, 'the turning sphere');

describe(`${ID} a turning sphere under a thrust along its own +Z`, () => {
  it(`${ID} a 2 kg sphere turning at 90°/s about +Y under 4 N along its own +Z peaks at 2.546 m/s, is back under 1% of it at 4 s and has moved 5.093 m along +X, within 1%`, () => {
    expect([fmt(PEAK, 4), fmt(ALONG_X, 4)], 'the issue\'s numbers: 2F ÷ (m ω) and 2π F ÷ (m ω²)').toEqual(['2.546', '5.093']);
    const t = turn();
    expect(turnFailures(t), 'the turning sphere\'s path over one turn').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted module that pushes along world +Z (${WORLD_AXES}) ends 16 m along Z at 8 m/s and fails, naming the body and both positions`, () => {
    const t = turn(WORLD_AXES);
    expect(near(t.moved[2], 16, 0.01) && near(t.endSpeed, 8, 0.01), `the planted module ends ${fmt(t.moved[2], 4)} m along Z at ${fmt(t.endSpeed, 4)} m/s, the issue's 16 m at 8 m/s within 1%`).toBe(true);
    const failures = turnFailures(t);
    expect(failures.length, `${WORLD_AXES}: the judge that passes the real program finds nothing wrong`).toBeGreaterThan(0);
    expect(failures.some((f) => f.startsWith(`${BALL}:`) && /moved to \(.*\) m .* where \(5\.093, 0, 0\) m/.test(f)), `a failure names ${BALL}, where it is and where it is due: ${failures.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
