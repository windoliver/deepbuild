import { expect, test } from 'vitest';
import { AC2, PLAY_MS, REPO, builtOrBlocked, playSeededBug } from './helpers.ts';

test(`${AC2} with deep-js-list built, seeded-bug's twin reads PASS while its seeded claim reads FAIL`, async () => {
  for (const program of ['deep-hook', 'deep-evidence', 'deep-js-list']) builtOrBlocked(REPO, program);
  const { claim, twin } = await playSeededBug(REPO);
  expect(twin.outcome, `${AC2}: ${twin.line}`).toBe('PASS');
  expect(twin.judgement, `${AC2}: ${twin.line}`).toBe('PASS');
  expect(claim.outcome, `${AC2}: the seeded bug's own claim: ${claim.line}`).toBe('FAIL');
}, PLAY_MS + 60_000);
