import { test } from 'node:test';
import { emittedReach, holdsBoundary, holdsLazyStartup, sourceReach } from './boundary.mjs';

test('AC1: the hub core reaches no forge, telemetry, command or review provider in its source or its emitted JavaScript', (t) => {
  const found = { source: sourceReach(), emitted: emittedReach() };
  t.diagnostic(JSON.stringify(found, null, 1));
  holdsBoundary(found);
});

test('AC1: hub startup loads neither the command nor the review provider before anything needs it', async (t) => {
  t.diagnostic(`providers loaded at the ready line: ${(await holdsLazyStartup()).join(', ') || 'none'}`);
});
