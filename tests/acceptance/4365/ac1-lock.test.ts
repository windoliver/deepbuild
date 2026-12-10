import { describe, expect, it } from 'vitest';
import { AC, REAL, bogusHp, bogusYaw, formPlay, lockProblems, rangedHp, upsideDownHp } from './helpers.ts';

const ID = AC[1];

describe(`${ID} the lock refuses a bad unit or range on side.units and space.units, naming the field`, () => {
  it(`${ID} a side interface with hp in the unit bogus is refused naming hp`, () => {
    expect(REAL.lockRefusal(bogusHp('side'))).toMatch(/\bhp\b/);
  });

  it(`${ID} a side interface with hp ranged [10, 0] is refused naming hp`, () => {
    expect(REAL.lockRefusal(upsideDownHp('side'))).toMatch(/\bhp\b/);
  });

  it(`${ID} a space interface with yaw in the unit bogus is refused naming yaw`, () => {
    expect(REAL.lockRefusal(bogusYaw)).toMatch(/\byaw\b/);
  });

  it(`${ID} a space interface with hp in the unit bogus or ranged [10, 0] is refused naming hp`, () => {
    expect(REAL.lockRefusal(bogusHp('space'))).toMatch(/\bhp\b/);
    expect(REAL.lockRefusal(upsideDownHp('space'))).toMatch(/\bhp\b/);
  });

  it(`${ID} side and space interfaces with units the canvas names and ranges in order lock without a refusal`, () => {
    expect(lockProblems(REAL)).toEqual([]);
    expect(REAL.lockRefusal(formPlay('side', { hp: { name: 'h.hp', unit: '%', range: [0, 100] } }))).toBeUndefined();
    expect(REAL.lockRefusal(formPlay('space', { yaw: { name: 'u.yaw', unit: 'deg', range: [-180, 180] } }))).toBeUndefined();
    expect(REAL.lockRefusal(rangedHp('space'))).toBeUndefined();
  });
});
