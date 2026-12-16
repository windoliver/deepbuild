import { describe, expect, it } from 'vitest';
import {
  ASSEMBLY_PATHS, BEFORE_STEP, FLAP, FULL, NO_INPUT, READ_STEP, STOP, TIMEOUT, nativeEval, none, readingFailures, secondsAt, toggled, useShow, useTemp,
} from './helpers.ts';

const shows = useShow([FULL]);
const temp = useTemp();

describe('native eval reads a driven assembly value', () => {
  it('#5604.d90483ea native eval reads assemblies/flap/value as 0 at 2.55 s with no input, and in a fresh load with t_flap set true at 2.4 s as 0 at 2.30 s and 178 at 2.55 s', () => {
    const plain = nativeEval(shows(FULL), temp(), NO_INPUT, [READ_STEP], ASSEMBLY_PATHS, 'no input');
    const input = nativeEval(shows(FULL), temp(), toggled(), [BEFORE_STEP, READ_STEP], ASSEMBLY_PATHS, 't_flap true at 2.4 s');
    expect(plain[0]![FLAP], `with no input, eval at ${secondsAt(READ_STEP)} reads ${FLAP} as the number 0`).toBe(0);
    none([
      ...readingFailures(`no input, ${secondsAt(READ_STEP)}`, plain[0]!, { [FLAP]: 0 }),
      ...readingFailures(`t_flap true at 2.4 s, ${secondsAt(BEFORE_STEP)}`, input[0]!, { [FLAP]: 0 }),
      ...readingFailures(`t_flap true at 2.4 s, ${secondsAt(READ_STEP)}`, input[1]!, { [FLAP]: 178 }),
    ], `${FLAP} reads the assembly's value at each frame's time`);
  }, TIMEOUT); // deadline: a deep-show build and two runs bound the test

  it('#5604.d90483ea native eval holds an assembly value to its range: assemblies/stop/value, range [0, 90], driven by the same 178*max(s, v), reads 0 with no input and 90 after t_flap is set true', () => {
    const plain = nativeEval(shows(FULL), temp(), NO_INPUT, [READ_STEP], ASSEMBLY_PATHS, 'no input');
    const input = nativeEval(shows(FULL), temp(), toggled(), [READ_STEP], ASSEMBLY_PATHS, 't_flap true at 2.4 s');
    none([
      ...readingFailures(`no input, ${secondsAt(READ_STEP)}`, plain[0]!, { [STOP]: 0 }),
      ...readingFailures(`t_flap true at 2.4 s, ${secondsAt(READ_STEP)}`, input[0]!, { [STOP]: 90, [FLAP]: 178 }),
    ], `${STOP} reads its driven value held to its range`);
  }, TIMEOUT); // deadline: a deep-show build and two runs bound the test
});
