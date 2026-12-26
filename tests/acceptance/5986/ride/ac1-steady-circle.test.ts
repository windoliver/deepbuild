import { describe, expect, it } from 'vitest';
import {
  AC, G, RATE, START, TIMEOUT, WHEELBASE, bikeWorld, caught, centre, circleRadius, fmt, frontTurn, launch, leanReadFailures, named, near, none, prebuild,
  range, rearContact, ride, steer, stepAt, type Planted,
} from './helpers.ts';

prebuild(['shipped']);

const ID = AC[1];
const SPEED = 10;
const STEER = 4;
const RADIUS_ASKED = WHEELBASE / Math.tan((STEER * Math.PI) / 180);
const LEAN_WITHIN = 0.5;
const TURNED = 0.1;
const FROM = START + stepAt(4);
const TO = START + stepAt(8);

interface Circled { failures: string[]; radius: number; speed: number; want: number; worst: number }
function circle(planted?: Planted): Circled {
  const r = ride(bikeWorld({ inputs: ['launch', 'steer'] }), TO, [launch(SPEED), steer(START, STEER)], 'the bike at 10 m/s with steer 4°', planted);
  const steps = range(FROM, TO);
  const radius = circleRadius(steps.map((k) => rearContact(r, k)));
  const path = steps.map((k) => centre(r, k));
  const length = path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - path[i]![0], p[1] - path[i]![1]), 0);
  const speed = length / ((TO - FROM) / RATE);
  const want = Math.atan(speed ** 2 / (G * circleRadius(path))) * (180 / Math.PI);
  const off = (k: number): number => Math.abs(r.lean[k]! - want);
  const at = steps.reduce((a, b) => (off(b) > off(a) ? b : a));
  const worst = r.lean[at]!;
  const failures = leanReadFailures(r);
  if (!near(radius, RADIUS_ASKED, 0.03)) failures.push(`bike circles at ${fmt(radius)} m, not L ÷ tan δ = ${fmt(RADIUS_ASKED)} m within 3%`);
  if (!near(speed, SPEED, 0.03)) failures.push(`bike circles at ${fmt(speed)} m/s, not still at 10 m/s within 3%`);
  if (!(off(at) <= LEAN_WITHIN)) failures.push(`bike: its lean reads ${fmt(worst)}° at step ${at}, not a steady atan(v² ÷ (g R)) = ${fmt(want)}° within 0.5°`);
  const first = range(START + 1, TO).find((k) => Math.abs(frontTurn(r, k)) > TURNED);
  if (first === undefined) failures.push('wheel bike#front never turns after the steer');
  else if (frontTurn(r, first) > 0) failures.push(`wheel bike#front first turns ${fmt(frontTurn(r, first))}° into the turn, at step ${first}, not away from it`);
  return { failures, radius, speed, want, worst };
}

describe(`${ID} above its balance speed the bike steers away from the turn asked, leans in, and holds the lean of its circle`, () => {
  it(`${ID} at 10 m/s with steer 4° it circles at 20.02 m within 3%, at a steady lean of atan(v² ÷ (g R)) within 0.5°, its front wheel having first turned away`, () => {
    const c = circle();
    console.log(`circle ${fmt(c.radius)} m at ${fmt(c.speed)} m/s: lean furthest off reads ${fmt(c.worst)}°, worked ${fmt(c.want)}°`);
    none(c.failures, 'the steady circle');
  }, TIMEOUT);

  it(`${ID} (twin: balance_locks_roll) a module that holds its roll as locks do reads 0° and fails, naming the body and the lean`, () => {
    const c = circle('balance_locks_roll');
    caught(c.failures, 'balance_locks_roll');
    named(c.failures, ['bike: its lean reads', `${fmt(c.worst)}°`], 'balance_locks_roll\'s failure names the body and the lean');
    expect(Math.abs(c.worst), 'the planted module\'s lean on its circle, the issue\'s 0°').toBeLessThan(LEAN_WITHIN);
  }, TIMEOUT);
});
