import { beforeAll, describe, expect, it } from 'vitest';
import type { JourneyRun, LayoutReading, Requirement } from '../../../packages/checks-journey/src/index.ts';
import { assertionFails, openWorld, passedCheckout, readingOf, surface, type World } from './helpers.ts';

let world: World;
beforeAll(async () => { world = await openWorld(); });

const PAYING: Requirement = { req: 'paying places an order', depth: 'journey', oracle: 'code' };
const AT_PHONE_WIDTH: Requirement = { req: 'the checkout works at phone width', depth: 'journey', oracle: 'code', names: { width: 390 } };

let read: Promise<{ run: JourneyRun; reading: LayoutReading }> | undefined;
const outsideAtNarrow = () => (read ??= passedCheckout(world, ['pay-at-500']).then(async ({ run, options }) => ({ run, reading: await readingOf(run, options) })));

const findingLeavesVerdict = async (plant?: 'gate-without-requirement'): Promise<void> => {
  const { requirementCover } = await surface();
  const { run, reading } = await outsideAtNarrow();
  const before = requirementCover(run, PAYING);
  const after = requirementCover(run, PAYING, { reading, ...(plant ? { plant } : {}) });
  expect(before.wouldBe).toBe('PASS');
  expect(after.wouldBe, `with no requirement naming a width the verdict stays ${before.wouldBe}; the cover reads: ${JSON.stringify(after.reasons)} ${after.failure?.message ?? ''}`).toBe(before.wouldBe);
};

describe('#3424.5cf8fce5 with no requirement naming a width a finding leaves the verdict as it was, with one that the checkout works at phone width it fails with FAIL on an assertion, and a gate that fails with no such requirement fails naming the requirement it made up', () => {
  it('#3424.5cf8fce5 the Pay button outside the narrow viewport leaves a requirement naming no width at PASS', () => findingLeavesVerdict(), 600_000);

  it('#3424.5cf8fce5 the same finding fails the requirement that the checkout works at phone width with FAIL, on an assertion naming the pay step', async () => {
    const { requirementCover } = await surface();
    const { run, reading } = await outsideAtNarrow();
    const cover = requirementCover(run, AT_PHONE_WIDTH, { reading });
    expect(cover.wouldBe).toBe('FAIL');
    expect(cover.failure?.assertion, 'the requirement fails on an assertion, as an expect does').toBe(true);
    expect(cover.failure?.message).toMatch(/pay/i);
    expect(cover.failure?.message).toMatch(/outside/i);
  }, 600_000);

  it('#3424.5cf8fce5 a planted gate that fails the claim with no requirement naming a width fails, naming the requirement it made up', async () => {
    const error = await assertionFails(() => findingLeavesVerdict('gate-without-requirement'));
    expect(error.message).toMatch(/with no requirement naming a width/);
    expect(error.message.split('the cover reads:')[1], 'the planted gate names the width requirement it made up').toMatch(/390|narrow|phone/i);
    expect(error.message).toMatch(/FAIL/);
  }, 600_000);
});
