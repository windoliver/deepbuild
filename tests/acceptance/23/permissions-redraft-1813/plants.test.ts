import { afterEach, expect, test } from 'vitest';
import { CANCEL, cleanup, failureOf, verdict } from '../permissions/helpers.ts';
import { cancelAsDenyAdapter, HUB_PLANTS } from './plants.ts';
import { cancelGetsCancel } from './scenarios.ts';

afterEach(cleanup);

test(`${CANCEL} plant: an adapter that answers a cancelled ask deny fails`, () => {
  expect(() => cancelGetsCancel(cancelAsDenyAdapter())).toThrow(/a cancelled ask's prompt gets cancel, never deny/);
});

for (const p of HUB_PLANTS) {
  test(`${p.criterion} plant ${p.plant}: a hub that ${p.does} fails`, { timeout: 20 * 60_000 }, async (ctx) => {
    await verdict(ctx, async () => {
      const failure = await failureOf(() => p.scenario({ plant: p.plant }));
      expect(failure, `${p.criterion} the scenario must fail on the plant ${p.plant}`).not.toBeNull();
      expect(failure).toMatch(p.named);
    });
  });
}
