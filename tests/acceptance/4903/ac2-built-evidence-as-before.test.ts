import { expect, test } from 'vitest';
import { AC2, BUILT, PLAY_MS, REPO, builtOrBlocked, playSeededBug } from './helpers.ts';

test(`${AC2} with deep-evidence built, seeded-bug's claim reads FAIL naming test/cart.test.js:7 and its twin PASS, as before`, async () => {
  for (const program of BUILT) builtOrBlocked(REPO, program);
  const { claim, twin } = await playSeededBug(REPO);
  expect(claim.outcome, `${AC2}: ${claim.line}`).toBe('FAIL');
  expect(claim.line, `${AC2}: ${claim.line}`).toContain('test/cart.test.js:7');
  expect(twin.outcome, `${AC2}: ${twin.line}`).toBe('PASS');
}, PLAY_MS + 60_000);
