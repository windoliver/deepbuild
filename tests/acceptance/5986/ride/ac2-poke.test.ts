import { describe, expect, it } from 'vitest';
import {
  AC, START, TIMEOUT, bikeWorld, caught, fmt, launch, leanReadFailures, named, none, pokeSeat, prebuild, range, ride, stepAt, type Planted,
} from './helpers.ts';

prebuild(['shipped']);

const ID = AC[2];
const SPEED = 8;
const IMPULSE = 40;
const UPRIGHT = 1;
const MOST = 20;
const FALLEN = 45;
const LEANT = 0.1;
const BACK_BY = START + stepAt(2);
const END = START + stepAt(4);

interface Poked { failures: string[]; most: number; fallenAt: number | undefined }
function poked(planted?: Planted): Poked {
  const r = ride(bikeWorld({ inputs: ['launch', 'poke'] }), END, [launch(SPEED), pokeSeat(START, [IMPULSE, 0, 0])], 'the bike poked at 8 m/s', planted);
  const size = (k: number): number => Math.abs(r.lean[k]!);
  const after = range(START + 1, END);
  const most = Math.max(...after.map(size));
  const failures = leanReadFailures(r);
  if (!(most > LEANT)) failures.push(`bike: the poke of 40 N·s at its seat leans it at most ${fmt(most)}°`);
  const past = after.find((k) => !(size(k) <= MOST));
  if (past !== undefined) failures.push(`bike leans ${fmt(r.lean[past]!)}° at step ${past}, past 20°`);
  const fallenAt = after.find((k) => size(k) > FALLEN);
  if (fallenAt !== undefined) failures.push(`bike passes 45° at step ${fallenAt}, ${fallenAt - START} steps after the poke`);
  const late = range(BACK_BY, END).find((k) => !(size(k) <= UPRIGHT));
  if (late !== undefined) failures.push(`bike still leans ${fmt(r.lean[late]!)}° at step ${late}, not back within 1° of upright within 2 s of the poke`);
  return { failures, most, fallenAt };
}

describe(`${ID} a bike rolling straight steers itself back upright after a sideways poke`, () => {
  it(`${ID} at 8 m/s a poke of 40 N·s at its seat leans it, never past 20°, and it is back within 1° of upright within 2 s`, () => {
    const p = poked();
    console.log(`poke of 40 N·s at 8 m/s: leans at most ${fmt(p.most)}°`);
    none(p.failures, 'the poke and the recovery');
  }, TIMEOUT);

  it(`${ID} (twin: balance_holds_asked_steer) with no balance, its front wheel held at the asked steer, it passes 45° within 2 s and fails, naming the step`, () => {
    const p = poked('balance_holds_asked_steer');
    caught(p.failures, 'balance_holds_asked_steer');
    expect(p.fallenAt, 'the planted bike passes 45° after the poke').toBeDefined();
    expect(p.fallenAt!, 'the step the planted bike passes 45°, within 2 s of the poke').toBeLessThanOrEqual(BACK_BY);
    named(p.failures, ['bike passes 45°', `step ${p.fallenAt}`], 'balance_holds_asked_steer\'s failure names the step');
  }, TIMEOUT);
});
