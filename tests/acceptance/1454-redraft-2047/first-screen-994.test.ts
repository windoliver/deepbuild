import { describe, expect, it } from 'vitest';
import '../994/first-screen-redraft/helpers.ts';
import { blocked, inconclusive } from '../1002/first-screen-redraft/window.ts';
import { AC6, holds, MINUTES, runSuite, suiteReading } from './helpers.ts';

const ISSUE = 994;
const FILE = `tests/acceptance/${ISSUE}/first-screen-redraft/first-screen.test.ts`;

describe('#1454.2c46f342 #994\'s first screen on the real window', () => {
  it('#1454.2c46f342 the tagged first-screen tests of #994\'s blind redraft pass on the real window', async () => {
    const reading = suiteReading(await runSuite(FILE, ISSUE, 18 * MINUTES), ISSUE, FILE);
    if (reading.blocked) blocked(reading.blocked);
    if (reading.inconclusive) inconclusive(reading.inconclusive);
    holds(AC6, reading.failures);
    expect(reading.tagged, `${AC6} ${FILE} ran tests tagged with #${ISSUE}'s criteria`).toBeGreaterThan(0);
  }, 19 * MINUTES);
});
