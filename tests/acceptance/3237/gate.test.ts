import { beforeAll, describe, expect, it } from 'vitest';
import type { JourneyRun } from '../../../packages/checks-journey/src/index.ts';
import { assertionFails, coverOf, openWorld, passedJourney, readingOf, stepOf, type KeysPlant, type KeysReading, type KeysRequirement, type World } from './helpers.ts';

let world: World;
beforeAll(async () => { world = await openWorld(); });

const PAYING: KeysRequirement = { req: 'paying places an order', depth: 'journey', oracle: 'code' };
const FROM_THE_KEYBOARD: KeysRequirement = { req: 'the checkout works from the keyboard', depth: 'journey', oracle: 'code', names: { keyboard: true } };

let read: Promise<{ run: JourneyRun; reading: KeysReading }> | undefined;
const divPayRead = () => (read ??= passedJourney(world, 'checkout', ['pay-div']).then(async ({ run, options }) => ({ run, reading: await readingOf(run, options) })));

const verdictStaysWithoutKeyboardRequirement = async (plant?: KeysPlant): Promise<void> => {
  const requirementCover = await coverOf();
  const { run, reading } = await divPayRead();
  const before = requirementCover(run, PAYING);
  const after = requirementCover(run, PAYING, { keys: reading, ...(plant ? { plant } : {}) });
  expect(before.wouldBe).toBe('PASS');
  expect(after.wouldBe, `with no requirement naming the keyboard the verdict stays ${before.wouldBe}; the cover reads: ${JSON.stringify(after.reasons)} ${after.failure?.message ?? ''}`).toBe(before.wouldBe);
};

describe('#3237.6c6d8caf with no requirement naming the keyboard a not reached step leaves the verdict as it was beside the journey, with one that the checkout works from the keyboard it fails with FAIL on an assertion, and a gate on the reading alone fails naming the requirement it lacked', () => {
  it('#3237.6c6d8caf the not reached pay step shows beside the journey and leaves a requirement naming no keyboard at PASS', async () => {
    const { reading } = await divPayRead();
    expect(stepOf(reading, 'pay').state).toBe('not reached');
    await verdictStaysWithoutKeyboardRequirement();
  }, 600_000);

  it('#3237.6c6d8caf the same step fails the requirement that the checkout works from the keyboard with FAIL, on an assertion naming the pay step', async () => {
    const requirementCover = await coverOf();
    const { run, reading } = await divPayRead();
    const cover = requirementCover(run, FROM_THE_KEYBOARD, { keys: reading });
    expect(cover.wouldBe).toBe('FAIL');
    expect(cover.failure?.assertion, 'the requirement fails on an assertion, as an expect does').toBe(true);
    expect(cover.failure?.message).toMatch(/pay/);
    expect(cover.failure?.message).toMatch(/not reached/);
  }, 600_000);

  it('#3237.6c6d8caf a planted gate that fails the claim on the reading alone fails, naming the keyboard requirement it lacked', async () => {
    const error = await assertionFails(() => verdictStaysWithoutKeyboardRequirement('keys-gate-on-reading-alone'));
    expect(error.message).toMatch(/with no requirement naming the keyboard/);
    expect(error.message.split('the cover reads:')[1], 'the planted gate names the keyboard requirement it lacked').toMatch(/keyboard/i);
    expect(error.message).toMatch(/FAIL/);
  }, 600_000);
});
