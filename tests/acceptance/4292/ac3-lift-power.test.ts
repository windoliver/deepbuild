import { describe, expect, it } from 'vitest';
import { AC, LIFT_SECONDS, MOST_POWER, POWER, TIMEOUT, WEIGHTS, ask, bake, fmt, liftMotor, liftWorld, mean, prebuild, seriesOf, thirdSecond, within } from './helpers.ts';

prebuild(['release']);

const ID = AC[3];

describe(`${ID} an expr of mass × g × speed over the lifted weights reads its most at 2 kg`, () => {
  it(`${ID} over the third second the power reads 20.0 W within 2% at 2 kg, and less at 1 kg and at 3 kg`, () => {
    const replies = ask(WEIGHTS.map((m) => bake(liftWorld(m, liftMotor(), true), LIFT_SECONDS)));
    const power = WEIGHTS.map((m, i) => mean(thirdSecond(seriesOf(replies[i]!, POWER, LIFT_SECONDS, `the ${m} kg weight's power`))));
    const shown = WEIGHTS.map((m, i) => `${m} kg: ${fmt(power[i]!)} W`).join(', ');
    const [one, two, three] = power as [number, number, number];
    expect(within(two, MOST_POWER, 0.02), `the 2 kg weight's power reads ${MOST_POWER} W within 2% (${shown})`).toBe(true);
    expect(one < two && three < two, `the power is less at 1 kg and at 3 kg than at 2 kg (${shown})`).toBe(true);
  }, TIMEOUT);
});
