import { describe, expect, it } from 'vitest';
import {
  AC, BODY, COM_HEIGHT, FINAL, IDLE, RATE, RATIOS, TIMEOUT, bakeCall, car, carWorld, caught, fmt, forward, kartStates, near, none, prebuild,
  refusal, run, series, shift, spinRate, throttle, toRpm, vehicleStates, type Planted,
} from './helpers.ts';

prebuild(['shipped']);

const ID = AC[5];
const RUN_S = 1.506;
const TOP = [15.71, 23.56];
const START: [number, number, number] = [0, COM_HEIGHT, -180];
const SECONDS = [6, 12];

function crossing(speeds: number[], v: number): number | null {
  for (let k = 1; k < speeds.length; k++) {
    if (speeds[k - 1]! < v && speeds[k]! >= v) return (k - 1 + (v - speeds[k - 1]!) / (speeds[k]! - speeds[k - 1]!)) / RATE;
  }
  return null;
}

function gearRun(gear: number, planted?: Planted): { problem: string; failures: string[] } {
  const steps = SECONDS[gear - 1]! * RATE;
  const w = carWorld(car({ pos: START, velocity: [0, 0, 4] }), { outputs: { engine_speed: { from: BODY, read: 'engine_speed' } } });
  const r = run([bakeCall(w, [shift(0, gear), throttle(0, 1)], steps)], planted);
  if (r.problem) return { problem: r.problem, failures: [] };
  const reply = r.replies[0]!;
  const what = `throttle 1 in gear ${gear} from 4 m/s`;
  const refused = refusal(reply, what);
  if (refused) return { problem: '', failures: [refused] };
  const speeds = kartStates(reply, steps + 1, what).map(forward);
  const vehicles = vehicleStates(reply, steps + 1, what);
  const engine = series(reply, 'engine_speed', steps + 1, what);
  const ratio = RATIOS[gear - 1]! * FINAL;
  const f: string[] = [];
  if (gear === 1) {
    const [t5, t10] = [crossing(speeds, 5), crossing(speeds, 10)];
    if (t5 === null || t10 === null) f.push(`${BODY}: ${what} never goes from 5 to 10 m/s in ${steps / RATE} s (top ${fmt(Math.max(...speeds))} m/s)`);
    else if (!near(t10 - t5, RUN_S, 0.03)) f.push(`${BODY}: ${what} takes ${fmt(t10 - t5)} s from 5 to 10 m/s, not ${RUN_S} s within 3%`);
  }
  const top = Math.max(...speeds);
  if (!near(top, TOP[gear - 1]!, 0.01)) f.push(`${BODY}: ${what} tops out at ${fmt(top)} m/s, not the redline's ${TOP[gear - 1]} m/s within 1%`);
  const wrong: string[] = [];
  for (let k = 1; k <= steps; k++) {
    const want = toRpm(((spinRate(vehicles[k]!, 'rl', what) + spinRate(vehicles[k]!, 'rr', what)) / 2) * ratio);
    if (want >= IDLE && !near(engine[k]!, want, 0.01)) wrong.push(`step ${k}: ${fmt(engine[k]!)} rpm, the rear wheels' mean spin × ${ratio} is ${fmt(want)} rpm`);
  }
  if (wrong.length) f.push(`${BODY}: ${what}, engine_speed doesn't read the driven wheels' mean spin × G within 1% at ${wrong.length} steps, first ${wrong[0]}`);
  return { problem: '', failures: f };
}

describe(`${ID} an engine through a gearbox and an open differential takes the car from 5 to 10 m/s in 1.506 s, reads its speed from the driven wheels and tops out at each gear's redline`, () => {
  it(`${ID} throttle 1 takes the car from 5 to 10 m/s in 1.506 s within 3% in gear 1, engine_speed reads the rear wheels' mean spin × G at every step in gear, and it tops out at 15.71 m/s in gear 1 and 23.56 m/s in gear 2 within 1%`, () => {
    const runs = [gearRun(1), gearRun(2)];
    none(runs.flatMap((x) => (x.problem ? [x.problem] : x.failures)), 'the engine\'s run in each gear');
  }, TIMEOUT);

  it(`${ID} (twin: engine_without_inertia) an engine that leaves out its own inertia takes 1.31 s from 5 to 10 m/s and fails, naming the body`, () => {
    const r = gearRun(1, 'engine_without_inertia');
    expect(r.problem, 'deep-physics runs the planted engine').toBe('');
    caught(r.failures, 'engine_without_inertia');
    expect(r.failures.some((x) => x.startsWith(`${BODY}: `) && /from 5 to 10 m\/s/.test(x)), `a failure names ${BODY} and its time from 5 to 10 m/s: ${r.failures.join(' | ')}`).toBe(true);
  }, TIMEOUT);

  it(`${ID} (twin: engine_without_redline) an engine with no redline passes 15.71 m/s in gear 1 and fails, naming the body`, () => {
    const r = gearRun(1, 'engine_without_redline');
    expect(r.problem, 'deep-physics runs the planted engine').toBe('');
    caught(r.failures, 'engine_without_redline');
    expect(r.failures.some((x) => x.startsWith(`${BODY}: `) && /tops out at/.test(x)), `a failure names ${BODY} and its top speed: ${r.failures.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
