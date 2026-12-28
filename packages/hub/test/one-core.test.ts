// A host with one core still has one check slot, as the lease table has (#29): a claim's check starts there.
import { afterAll, expect, it } from 'vitest';
import { cleanup, settle, type Ev } from '../../../tests/acceptance/352/helpers.ts';
import { cartWritten, ofClaims } from './cart-claim.js';

afterAll(cleanup, 60_000);

const runs = (all: readonly Ev[]): Ev[] => ofClaims(all, 'run.started');

it('a claim\'s check starts on a host with one core', async () => {
  const { hub, s } = await cartWritten({}, { DEEP_HUB_TEST_CORES: '1' });
  await s.stop('Done: the cart says what the total adds.');
  const events = await settle(hub, (all) => runs(all).length > 0, 90_000);
  expect(events.some((e) => e.kind === 'claim.made'), 'the stop made its claim').toBe(true);
  expect(runs(events).length, 'the claim\'s check started').toBeGreaterThan(0);
}, 600_000);
