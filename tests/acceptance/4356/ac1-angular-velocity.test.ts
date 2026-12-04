import { describe, expect, it } from 'vitest';
import {
  AC, ROLL_EXPR, SPIN_DEG_PER_S, TIMEOUT, bakeCall, fmt, physics, prebuild, rollRatioOutput, rollingWorld, scalarAt, seriesOf,
  stepAt, torqueSpinWorld, vec3At, within, type Planted,
} from './helpers.ts';

prebuild(['shipped']);

const ID = AC[1];
const AT = stepAt(1);

function spinFailures(planted?: Planted): string[] {
  const [reply] = physics([bakeCall(torqueSpinWorld(), AT)], planted);
  const s = seriesOf(reply!, 'spin');
  if (typeof s === 'string') return [`spin: ${s}`];
  const [x, y, z] = vec3At(s[AT]);
  const out: string[] = [];
  if (!within(z!, SPIN_DEG_PER_S, 0.01)) out.push(`spin: angular_velocity z at 1 s reads ${fmt(z!)} deg/s, not ${fmt(SPIN_DEG_PER_S, 2)} deg/s within 1%`);
  if (!(Math.abs(x!) <= SPIN_DEG_PER_S * 0.01 && Math.abs(y!) <= SPIN_DEG_PER_S * 0.01)) out.push(`spin: angular_velocity at 1 s reads (${fmt(x!)}, ${fmt(y!)}, ${fmt(z!)}), not (0, 0, ${fmt(SPIN_DEG_PER_S, 2)}) within 1%`);
  return out;
}

function rollFailures(planted?: Planted): string[] {
  const [reply] = physics([bakeCall(rollingWorld({ ratio: rollRatioOutput() }), AT)], planted);
  const s = seriesOf(reply!, 'ratio');
  if (typeof s === 'string') return [`ratio: ${s}`];
  const r = scalarAt(s[AT]);
  return within(r, 1, 0.02) ? [] : [`ratio: ${ROLL_EXPR} at 1 s reads ${fmt(r)}, not 1.00 within 2%`];
}

describe(`${ID} angular_velocity reads a body's spin in deg/s`, () => {
  it(`${ID} a body of inertia [0.5, 0.5, 0.5] under a constant (0, 0, 1) N·m torque from rest reads angular_velocity (0, 0, 114.59) deg/s within 1% at 1 s`, () => {
    const failures = spinFailures();
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} an expr over angular_velocity and velocity on a sphere of radius 0.5 m rolling at 1 s reads |v| / (|ω| · (π / 180) · r) = 1.00 within 2%`, () => {
    const failures = rollFailures();
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} (planted: angular_velocity_in_rad) a backend reading angular_velocity in rad/s fails the spin-up and the rolling ratio`, () => {
    const spin = spinFailures('angular_velocity_in_rad');
    const roll = rollFailures('angular_velocity_in_rad');
    expect(spin.some((f) => f.startsWith('spin: angular_velocity z')), spin.join('\n')).toBe(true);
    expect(roll.some((f) => f.startsWith(`ratio: ${ROLL_EXPR} at 1 s reads`)), roll.join('\n')).toBe(true);
  }, TIMEOUT);
});
