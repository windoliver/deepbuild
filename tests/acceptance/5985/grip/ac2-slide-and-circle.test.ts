import { describe, expect, it } from 'vitest';
import {
  AC, AT_SPEED, G, LAUNCH, RATE, REAR, REAR_MIDDLE, SLIDE, SLIP_ANGLE, TIMEOUT, WHEELS, bakedRun, carWorld, caught, circleRadius, farthest, fmt,
  groundSpeed, launch, near, none, pointOnGround, prebuild, rollingForward, seriesOf, steer, stepAt, type Planted, type WheelName,
} from './helpers.ts';

prebuild(['shipped']);

const ID = AC[2];
const SPEED = 10;
const SLIDE_STOP = SPEED ** 2 / (2 * SLIDE * G);
const PEAK_HELD_STOP = SPEED ** 2 / (2 * G);
const STEER = 4.76;
const PEAK = 1;
const CIRCLE_FROM = AT_SPEED + stepAt(1);
const CIRCLE_TO = AT_SPEED + stepAt(3);
const STILL = 0.05;

const slipOutputs = (wheels: WheelName[]): Record<string, { from: string; read: string }> =>
  Object.fromEntries(wheels.map((n) => [`slip_${n}`, { from: `kart#${n}`, read: 'slip_angle' }]));

interface Slid { failures: string[]; stop: number }
function slide(planted?: Planted): Slid {
  const steps = LAUNCH + stepAt(3);
  const what = 'the car launched sideways at 10 m/s';
  const b = bakedRun(carWorld({ inputs: ['launch'], outputs: slipOutputs(WHEELS) }), steps, [launch(LAUNCH, [SPEED, 0, 0])], what, planted);
  const stop = farthest(b.kart, LAUNCH);
  const last = groundSpeed(b.kart.at(-1)!);
  const failures: string[] = last > STILL ? [`kart still moves at ${fmt(last)} m/s 3 s after it was launched sideways`] : [];
  if (near(stop, SLIDE_STOP, 0.03)) return { failures, stop };
  const off = `the car slides ${fmt(stop)} m from 10 m/s sideways to rest, not v² ÷ (2 × 0.8 × g) = ${fmt(SLIDE_STOP, 4)} m within 3%`;
  const angles = WHEELS.map((n) => [n, seriesOf(b.reply, `slip_${n}`, steps + 1, what)[LAUNCH + 1]!] as const);
  const sliding = angles.filter(([, a]) => Math.abs(a) > 2 * SLIP_ANGLE);
  failures.push(...(sliding.length
    ? sliding.map(([n, a]) => `wheel kart#${n} slides at a slip angle of ${fmt(a)}°, past twice its slip_angle of 6°, and ${off}`)
    : [`no wheel of kart reads a slip angle past 12° the step after the launch (${angles.map(([n, a]) => `${n} ${fmt(a)}°`).join(', ')}), and ${off}`]));
  return { failures, stop };
}

interface Circled { failures: string[]; read: number; want: number; radius: number; speed: number }
function circle(planted?: Planted): Circled {
  const steps = CIRCLE_TO;
  const what = 'the car rolling at 10 m/s with steer 4.76°';
  const b = bakedRun(carWorld({ inputs: ['launch', 'steer'], outputs: slipOutputs(REAR) }), steps, [...rollingForward(SPEED), steer(AT_SPEED, STEER)], what, planted);
  const points = b.kart.slice(CIRCLE_FROM, CIRCLE_TO + 1).map((s) => pointOnGround(s, REAR_MIDDLE));
  const radius = circleRadius(points);
  let arc = 0;
  for (let i = 1; i < points.length; i++) arc += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  const speed = arc / ((CIRCLE_TO - CIRCLE_FROM) / RATE);
  const want = (SLIP_ANGLE * (speed ** 2 / radius)) / (PEAK * G);
  const rl = seriesOf(b.reply, 'slip_rl', steps + 1, what);
  const rr = seriesOf(b.reply, 'slip_rr', steps + 1, what);
  let sum = 0;
  for (let k = CIRCLE_FROM; k <= CIRCLE_TO; k++) sum += (Math.abs(rl[k]!) + Math.abs(rr[k]!)) / 2;
  const read = sum / (CIRCLE_TO - CIRCLE_FROM + 1);
  const failures = near(read, want, 0.05) ? [] : [
    `wheels kart#rl and kart#rr: the middle of the rear axle reads a slip angle of ${fmt(read)}° from 1 s to 3 s after the steer, on a circle of ${fmt(radius)} m at ${fmt(speed)} m/s, not slip_angle × a ÷ (peak × g) = ${fmt(want, 4)}° within 5%`,
  ];
  return { failures, read, want, radius, speed };
}

describe(`${ID} a wheel past twice its peak slip slides at slide × peak, and on a circle the rear axle's slip angle reads slip_angle × a ÷ (peak × g)`, () => {
  it(`${ID} launched sideways at 10 m/s with its wheels still, the car slides to rest in 6.371 m, within 3%`, () => {
    const s = slide();
    console.log(`sideways slide from 10 m/s: ${fmt(s.stop)} m`);
    none(s.failures, 'the sideways slide');
  }, TIMEOUT);

  it(`${ID} rolling at about 10 m/s with steer 4.76°, the slip angle at the middle of the rear axle reads slip_angle × a ÷ (peak × g), 2.04° at R = 30 m, within 5%`, () => {
    const c = circle();
    console.log(`circle: R ${fmt(c.radius)} m, ${fmt(c.speed)} m/s, rear axle slip angle ${fmt(c.read)}°, worked ${fmt(c.want)}°`);
    none(c.failures, 'the rear axle\'s slip angle on the circle');
  }, TIMEOUT);

  it(`${ID} (twin: tyre_holds_peak_past_it) a curve that holds its peak past it stops the slide in 5.097 m and fails, naming the wheel`, () => {
    const s = slide('tyre_holds_peak_past_it');
    caught(s.failures, 'tyre_holds_peak_past_it');
    expect(s.failures.some((f) => /^wheel kart#(fl|fr|rl|rr) /.test(f)), `tyre_holds_peak_past_it's failure names the wheel: ${s.failures.join(' | ')}`).toBe(true);
    expect(near(s.stop, PEAK_HELD_STOP, 0.05), `the planted curve stops the slide in ${fmt(s.stop)} m, the issue's 5.097 m within 5%`).toBe(true);
  }, TIMEOUT);

  it(`${ID} (twin: tyre_grips_at_peak_any_slip) a curve that grips at its peak for any slip reads under 0.5° and fails, naming the wheel`, () => {
    const c = circle('tyre_grips_at_peak_any_slip');
    caught(c.failures, 'tyre_grips_at_peak_any_slip');
    expect(c.failures.some((f) => /^wheels kart#rl and kart#rr: /.test(f)), `tyre_grips_at_peak_any_slip's failure names the wheels: ${c.failures.join(' | ')}`).toBe(true);
    expect(c.read, 'the planted curve\'s rear axle slip angle, the issue\'s under 0.5°').toBeLessThan(0.5);
  }, TIMEOUT);
});
