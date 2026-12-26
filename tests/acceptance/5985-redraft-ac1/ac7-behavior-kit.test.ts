import { describe, expect, it } from 'vitest';
import {
  ENGINE_INERTIA, FINAL, G, MASS, RADIUS, RATIOS, REDLINE, TIMEOUT, TORQUE, TRACK, TYRE_INERTIA, WHEELS, ask, fixturesOf, fmt, kitReport, near, none,
  prebuild, show, type JsonObject,
} from '../5985/engine/helpers.ts';

prebuild(['shipped']);

const ID = '#5985.782a9e86';
const SLIDE = 0.8;
const SLIP_ANGLE = 6;
const WHEELS_AS_MASS = (WHEELS.length * TYRE_INERTIA) / RADIUS ** 2;
const REDLINE_SPIN = (REDLINE * 2 * Math.PI) / 60;
const [GEAR_1, GEAR_2] = [RATIOS[0]! * FINAL, RATIOS[1]! * FINAL];
const slidingStop = (from: number, friction: number): number => from ** 2 / (2 * SLIDE * friction * G);

interface Want { name: string; printed: string; worked: number; tolerance: JsonObject | null; tracesItsCircle?: true; holds: (measured: number, answer: number) => boolean }
const within = (name: string, printed: string, worked: number, relative: number): Want =>
  ({ name, printed, worked, tolerance: { relative }, holds: (m, answer) => near(m, answer, relative) });
const FIXTURES: Want[] = [
  within('tyre_lockup', '25.48', slidingStop(20, 1), 0.03),
  within('tyre_brake_under_limit', '52.2', ((MASS + WHEELS_AS_MASS) * 20 ** 2) / (2 * 4000), 0.03),
  within('tyre_sideways_slide', '6.371', slidingStop(10, 1), 0.03),
  { ...within('tyre_circle_slip_angle', '2.04', (SLIP_ANGLE * (10 ** 2 / 30)) / G, 0.05), tracesItsCircle: true },
  { name: 'tyre_handbrake_turn', printed: '90', worked: 90, tolerance: null, holds: (m) => m > 90 },
  { name: 'tyre_four_wheel_lock', printed: '0', worked: 0, tolerance: { deg: 2 }, holds: (m) => Math.abs(m) <= 2 },
  within('tyre_ice_lockup', '63.71', slidingStop(10, 0.1), 0.03),
  within('engine_run', '1.506', (5 * (MASS + ENGINE_INERTIA * (GEAR_1 / RADIUS) ** 2 + WHEELS_AS_MASS)) / ((TORQUE * GEAR_1) / RADIUS), 0.03),
  within('engine_redline_gear_1', '15.71', (REDLINE_SPIN * RADIUS) / GEAR_1, 0.01),
  within('engine_redline_gear_2', '23.56', (REDLINE_SPIN * RADIUS) / GEAR_2, 0.01),
  { ...within('differential_open', '1.174', (10 + TRACK / 2) / (10 - TRACK / 2), 0.005), tracesItsCircle: true },
  { name: 'differential_locked', printed: '1.000', worked: 1, tolerance: null, holds: (m) => m.toFixed(3) === '1.000' },
];
const decimals = (printed: string): number => printed.split('.')[1]?.length ?? 0;

describe(`${ID} the tyre, engine and differential fixtures join the behavior kit's data once, and Rapier 0.36.1 passes them`, () => {
  it(`${ID} each of the twelve is in the kit's data once with the answer and tolerance the criteria print, and Rapier 0.36.1 passes it, measured within them`, () => {
    expect(FIXTURES.map((w) => w.worked.toFixed(decimals(w.printed))), 'the issue\'s formulas as it prints their answers').toEqual(FIXTURES.map((w) => w.printed));
    const [fixtures, report] = ask([{ call: 'behavior_fixtures' }, { call: 'behavior_kit' }]);
    const data = fixturesOf(fixtures!, 'behavior_fixtures');
    const results = kitReport(report!, 'behavior_kit on Rapier').results;
    const f: string[] = [];
    for (const w of FIXTURES) {
      const held = data.filter((d) => d.name === w.name);
      if (held.length !== 1) f.push(`${w.name}: the kit's data holds it ${held.length} times, not once`);
      for (const d of held) {
        if (d.answer.toFixed(decimals(w.printed)) !== w.printed) f.push(`${w.name}: its answer is ${d.answer}, not the issue's ${w.printed}`);
        if (w.tolerance && show(d.tolerance) !== show(w.tolerance)) f.push(`${w.name}: its tolerance is ${show(d.tolerance)}, not the issue's ${show(w.tolerance)}`);
      }
      const ran = results.filter((r) => r.fixture === w.name);
      if (ran.length !== 1) f.push(`${w.name}: the kit's report on Rapier holds it ${ran.length} times, not once`);
      for (const r of ran) {
        const answer = w.tracesItsCircle ? r.answer : w.worked;
        if (r.result !== 'pass') f.push(`${w.name}: reads ${r.result} on Rapier: ${r.what}`);
        else if (r.measured === null || answer === null || !w.holds(r.measured, answer)) f.push(`${w.name}: passes on Rapier measuring ${r.measured === null ? 'nothing' : fmt(r.measured)} against ${answer === null ? 'no answer' : fmt(answer)}, outside what the issue allows`);
      }
    }
    none(f, 'the twelve fixtures in the kit\'s data and on Rapier');
  }, TIMEOUT);
});
