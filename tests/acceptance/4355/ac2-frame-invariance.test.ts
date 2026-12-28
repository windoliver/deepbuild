import { describe, expect, it } from 'vitest';
import { AC, DIAGONAL, RATE, TENSOR, TIMEOUT, TURN_ABOUT_Z, body, prebuild, spinAfterOneStep } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[2];
const WITHIN = 0.001;

describe(`${ID} a body turned in its pose matches the unturned body carrying the turned tensor`, () => {
  it(`${ID} the body turned 45° about Z with diagonal ${JSON.stringify(DIAGONAL)} reaches the same world-space angular acceleration under world (1, 0, 0) N·m as the unturned body with ${JSON.stringify(TENSOR)}, within 0.1%`, () => {
    const turned = spinAfterOneStep(body(DIAGONAL, TURN_ABOUT_Z));
    const full = spinAfterOneStep(body(TENSOR));
    expect(turned.problem + full.problem).toBe('');
    const accel = (spin: number[]): number[] => spin.map((w) => w * RATE);
    const [a, b] = [accel(turned.spin), accel(full.spin)];
    const size = Math.hypot(...b);
    const gap = Math.hypot(...a.map((x, i) => x - b[i]!));
    expect(size).toBeGreaterThan(0);
    expect(gap / size, `turned body ${JSON.stringify(a)} °/s², full tensor ${JSON.stringify(b)} °/s²`).toBeLessThanOrEqual(WITHIN);
  }, TIMEOUT);
});
