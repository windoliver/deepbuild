import { expect, test } from 'vitest';
import { AC2, BUILT, PLAY_MS, REPO, builtOrBlocked, playSeededBug } from './helpers.ts';

const CLAIM_AS_BEFORE = 'PASS seeded-bug claim: FAIL — .deepbuild/checks/cart.sh: failed on every real run: the cart total is the sum of its items';

test(`${AC2} with deep-evidence built, seeded-bug's claim reads FAIL naming .deepbuild/checks/cart.sh and its failing assertion, and its twin PASS, as the base prints them`, async () => {
  for (const program of BUILT) builtOrBlocked(REPO, program);
  const { claim, twin } = await playSeededBug(REPO);
  expect(claim.outcome, `${AC2}: ${claim.line}`).toBe('FAIL');
  expect(claim.line, `${AC2}: the claim's line as the base prints it`).toBe(CLAIM_AS_BEFORE);
  expect(twin.outcome, `${AC2}: ${twin.line}`).toBe('PASS');
}, PLAY_MS + 60_000);
