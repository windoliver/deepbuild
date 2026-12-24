import { describe, it } from 'vitest';
import {
  AC, AHEAD_OF_REAR, BEHIND_FRONT, COM_HEIGHT, G, MASS, RATE, START, TIMEOUT, bikeWorld, caught, fmt, launch, liftOf, named, near, none, prebuild, ramp,
  ride, stepAt, type JsonObject, type Planted, type WheelName,
} from './helpers.ts';

prebuild(['shipped']);

const ID = AC[4];

interface Lift { kind: 'drive' | 'brake'; wheel: WheelName; perSecond: number; want: number; world: JsonObject; before: JsonObject[] }
const WHEELIE: Lift = {
  kind: 'drive', wheel: 'front', perSecond: 500, want: (MASS * G * AHEAD_OF_REAR) / COM_HEIGHT, world: bikeWorld({ inputs: ['drive'] }), before: [],
};
const FRONT_BRAKED: Lift = {
  kind: 'brake', wheel: 'rear', perSecond: 1000, want: (MASS * G * BEHIND_FRONT) / COM_HEIGHT,
  world: bikeWorld({ inputs: ['launch', 'brake'], frontBrakesAlone: true }), before: [launch(15)],
};

function lift(l: Lift, planted?: Planted): string[] {
  const steps = stepAt((l.want * 1.1) / l.perSecond);
  const what = `the ${l.kind} raised at ${l.perSecond} N/s`;
  const r = ride(l.world, START + steps, [...l.before, ...ramp(l.kind, START, l.perSecond, steps)], what, planted);
  const at = liftOf(r, l.wheel, START, what);
  const held = (step: number): number => (l.perSecond * (step - 1 - START)) / RATE;
  console.log(`${what}${planted ? ` under ${planted}` : ''}: wheel bike#${l.wheel} ${at === null ? 'never lifts' : `lifts at ${fmt(held(at))} N`}, worked ${fmt(l.want)} N`);
  if (at === null) return [`wheel bike#${l.wheel} writes no contact_end as the ${l.kind} rises to ${fmt(held(START + steps))} N, past ${fmt(l.want)} N`];
  return near(held(at), l.want, 0.05) ? [] : [`wheel bike#${l.wheel} writes its contact_end at step ${at}, at a ${l.kind} of ${fmt(held(at))} N, not ${fmt(l.want)} N within 5%`];
}

describe(`${ID} a wheel lifts as the drive or the front brake moves the bike's weight off it`, () => {
  it(`${ID} from rest a drive raised at 500 N/s lifts the front wheel, which writes contact_end, at 1,526 N within 5%`, () => {
    none(lift(WHEELIE), 'the front wheel under the drive');
  }, TIMEOUT);

  it(`${ID} from 15 m/s, only its front wheel braking, a brake raised at 1,000 N/s lifts the rear wheel at 1,526 N within 5%`, () => {
    none(lift(FRONT_BRAKED), 'the rear wheel under the front brake');
  }, TIMEOUT);

  it(`${ID} (twin: balance_holds_pitch) a balance that also holds the chassis's pitch lifts neither and fails, naming each wheel`, () => {
    const failures = [...lift(WHEELIE, 'balance_holds_pitch'), ...lift(FRONT_BRAKED, 'balance_holds_pitch')];
    caught(failures, 'balance_holds_pitch');
    for (const wheel of ['front', 'rear']) named(failures, [`wheel bike#${wheel} writes no contact_end`], 'balance_holds_pitch\'s failure names the wheel');
  }, TIMEOUT);
});
