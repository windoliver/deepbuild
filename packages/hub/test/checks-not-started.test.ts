// A claim whose checkout can't be made is BLOCKED (#2074), naming why its checks did not start and you as owner.
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { cleanup, settle, type Ev } from '../../../tests/acceptance/352/helpers.ts';
import { cartWritten, ofClaims } from './cart-claim.js';

afterAll(cleanup, 60_000);

const verdicts = (all: readonly Ev[]): Ev[] => ofClaims(all, 'verdict.made');

it('a claim whose checkout fails is BLOCKED, naming the failure and you as owner', async () => {
  const { w, hub, s } = await cartWritten({ '.gitignore': 'node_modules\n' });
  // The installed packages hold a folder nothing can read, so the checkout's copy of them fails.
  const sealed = join(w.repo, 'node_modules', 'sealed');
  mkdirSync(sealed, { recursive: true });
  writeFileSync(join(sealed, 'index.js'), '');
  chmodSync(sealed, 0o000);
  let events: Ev[];
  try {
    await s.stop('Done: the cart says what the total adds.');
    events = await settle(hub, (all) => verdicts(all).length > 0, 60_000);
  } finally { chmodSync(sealed, 0o755); }
  expect(events.some((e) => e.kind === 'claim.made'), 'the stop made its claim').toBe(true);
  expect(verdicts(events).map((e) => e.data.outcome)).toEqual(['BLOCKED']);
  expect(JSON.stringify(verdicts(events)[0]?.data.reasons)).toContain("can't copy node_modules into the checkout");
  expect(JSON.stringify(verdicts(events)[0]?.data.reasons)).toMatch(/owner[: ]+you/);
}, 600_000);
