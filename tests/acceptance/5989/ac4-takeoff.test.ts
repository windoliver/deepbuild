import { describe, expect, it } from 'vitest';
import { AC, IGNORES_VELOCITY, LIFTOFF, TIMEOUT, caughtNaming, fmt, prebuild, takeoffFailures, takeoffOf } from './helpers.ts';
import { WHEELS } from './worlds.ts';

prebuild();

const ID = AC[4];

describe(`${ID} a 600 kg vehicle body with a 12 m² wing driven down a runway by 1,200 N in still air`, () => {
  it(`${ID} every wheel writes contact_end by the step its speed reaches 39.11 m/s, within 3%, and none before 37.9 m/s`, () => {
    expect(fmt(LIFTOFF, 4), 'the issue\'s √(2 m g ÷ (ρ S C_L))').toBe('39.11');
    expect(takeoffFailures(takeoffOf()), 'the takeoff').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted wing that reads the wind but not the body's own velocity (${IGNORES_VELOCITY}) never lifts it and fails, naming the body`, () => {
    const t = takeoffOf(IGNORES_VELOCITY);
    expect(t.speeds.some((v) => v > 1.03 * LIFTOFF), 'the planted craft passes the speed it is due to lift off at').toBe(true);
    expect(WHEELS.map((w) => t.ends[w]), 'the planted craft\'s wheels never leave the runway').toEqual([[], [], [], []]);
    caughtNaming(takeoffFailures(t), /^craft: wheel \w+ never writes contact_end/, IGNORES_VELOCITY);
  }, TIMEOUT);
});
