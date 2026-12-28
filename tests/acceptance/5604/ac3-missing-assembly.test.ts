import { describe, expect, it } from 'vitest';
import { FLAP, FULL, GHOST, NO_INPUT, READ_STEP, TIMEOUT, nativeEval, show, toggled, useShow, useTemp } from './helpers.ts';

const shows = useShow([FULL]);
const temp = useTemp();

describe('a read naming no assembly', () => {
  it('#5604.d4ff8aaa native eval reads assemblies/ghost/value, which names no assembly, as null, while assemblies/flap/value at value 0 reads the number 0', () => {
    const [plain] = nativeEval(shows(FULL), temp(), NO_INPUT, [READ_STEP], [FLAP, GHOST], 'no input');
    const [input] = nativeEval(shows(FULL), temp(), toggled(), [READ_STEP], [FLAP, GHOST], 't_flap true at 2.4 s');
    expect(plain![FLAP], `with no input ${FLAP} reads the number 0, not null; values ${show(plain!, 400)}`).toBe(0);
    expect(Object.hasOwn(plain!, GHOST), `eval answers ${GHOST} with a value; values ${show(plain!, 400)}`).toBe(true);
    expect(plain![GHOST], `${GHOST} names no assembly and reads null`).toBeNull();
    expect(input![FLAP], `after the toggle ${FLAP} reads 178; values ${show(input!, 400)}`).toBe(178);
    expect(Object.hasOwn(input!, GHOST) && input![GHOST] === null, `after the toggle ${GHOST} still reads null; values ${show(input!, 400)}`).toBe(true);
  }, TIMEOUT); // deadline: a deep-show build and two runs bound the test
});
