import { describe, expect, it } from 'vitest';
import { AC, JUDGES, PLANTED, REAL, type Iface } from './helpers.ts';

const ID = AC[4];
const NAMES = ['lock', 'ranged', 'goalRule'] as const;
const failing = (m: Iface): string[] => NAMES.filter((name) => JUDGES[name](m).length);

describe(`${ID} an iface.ts whose declared() omits side.units or space.units fails the judges that the real one passes`, () => {
  it(`${ID} the planted declared-omits-side fails the lock, ranged and goal judges, and the real iface.ts passes all three`, () => {
    expect(failing(PLANTED['omits-side'])).toEqual([...NAMES]);
    expect(JUDGES.lock(PLANTED['omits-side']).join('\n')).toMatch(/side hp unit bogus/);
    expect(JUDGES.goalRule(PLANTED['omits-side']).join('\n')).toMatch(/side interface/);
    expect(failing(REAL)).toEqual([]);
  });

  it(`${ID} the planted declared-omits-space fails the lock, ranged and goal judges, and the real iface.ts passes all three`, () => {
    expect(failing(PLANTED['omits-space'])).toEqual([...NAMES]);
    expect(JUDGES.lock(PLANTED['omits-space']).join('\n')).toMatch(/space yaw unit bogus/);
    expect(JUDGES.goalRule(PLANTED['omits-space']).join('\n')).toMatch(/space interface/);
    expect(failing(REAL)).toEqual([]);
  });
});
