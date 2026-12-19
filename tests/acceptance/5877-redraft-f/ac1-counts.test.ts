import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, boundKind, differing, openHub, playtestInput, runPlaytest, runRows, show, type RunRow } from './helpers.ts';

describe(`${AC[1]} twenty runs at one, four and twenty at once`, () => {
  it(`${AC[1]} one, four and twenty at once give the same twenty tracks, outcomes and replay hashes, the bound raised to twenty for this test alone`, async () => {
    const at: Record<number, RunRow[]> = {};
    for (const n of [1, 4, 20]) {
      const hub = await openHub({ kinds: [boundKind(n)] });
      const result = await runPlaytest(hub, playtestInput());
      expect(result['at_once'], `the playtest at a bound of ${n} plays ${n} at once: ${show({ at_once: result['at_once'], why: result['at_once_why'], failures: result['failures'] })}`).toBe(n);
      at[n] = runRows(result, `${n} at once`);
    }
    expect(new Set(at[1]!.map((r) => r.track)).size, 'the twenty runs record more than one track, so a run played from another seed shows').toBeGreaterThan(1);
    for (const n of [4, 20]) {
      const runs = differing(at[1]!, at[n]!);
      expect(runs.join('; '), `the runs whose seed, track, outcome or replay at ${n} at once differ from one at once`).toBe('');
    }
  }, TIMEOUT);
});
