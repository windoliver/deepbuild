import { afterEach, describe, expect, it } from 'vitest';
import { auditedReads, carriedReads, cleanup, CLOCK_PLANT, firstDiffering, mustFail, removeTemp, sameAudits, TAG } from './helpers.ts';

// deadline: stops the processes and removes the worlds' cloned installs on a loaded machine
const CLEANUP_BOUND = 300_000;
// deadline: three worlds at once, each six sessions, 200 first runs and five reading claims
const LIMIT = 570_000;

afterEach(async () => {
  await cleanup();
  removeTemp();
}, CLEANUP_BOUND);

describe('#1018.735c36dc audits are chosen by the seed', () => {
  it('#1018.735c36dc with audit.rate 0.05 and audit.seed 7, 1,000 carried reads over 200 keys audit the same keys on two runs and on a second host', async () => {
    const [first, second, host] = await Promise.all([auditedReads('the first run'), auditedReads('the second run'), auditedReads('the second host')]);
    for (const a of [first, second, host]) carriedReads(a);
    sameAudits(first, second);
    sameAudits(first, host);
  }, LIMIT);

  it('#1018.735c36dc (wrong program audit-draws-from-clock) an auditor that draws from the clock picks another set on the second run and fails, naming the first key that differs', async () => {
    const [first, second] = await Promise.all([auditedReads('the first run', CLOCK_PLANT), auditedReads('the second run', CLOCK_PLANT)]);
    for (const a of [first, second]) carriedReads(a);
    const differs = firstDiffering(first, second);
    expect(differs, `${CLOCK_PLANT}: the planted auditor must pick another set of keys on the second run`).toBeDefined();
    await mustFail(`${CLOCK_PLANT} on ${TAG}`, () => sameAudits(first, second), [differs!.check]);
  }, LIMIT);
});
