import { describe, expect, it } from 'vitest';
import { Stacks } from '../src/stacks.js';

const MS = { services: 10_000, install: 20_000, migrate: 3_000, seed: 4_000, clone: 500, app: 1_000 };
const KEYS = { services: 's1', install: 'i1', migrate: 'm1', seed: 'd1' };
const WORKTREE = '/repo';

function stacksWith(keys: typeof KEYS, warm: { servicesKey: string; last: typeof KEYS } | null): Stacks {
  const steps = JSON.stringify(Object.entries(MS).map(([step, ms]) => ({ step, status: 'ran', ms })));
  const stacks = new Stacks({
    raw: async () => [{ steps }],
    environment: { wanted: () => true, keys: async () => keys },
    leases: () => ({ kinds: async () => [{ name: 'stack.slot', match: '2' }] }),
  } as unknown as ConstructorParameters<typeof Stacks>[0]);
  if (warm) (stacks as unknown as { warm: Map<string, unknown> }).warm.set(WORKTREE, { stack: warm, worktree: WORKTREE, session: 'S', used: 0, slot: 'slot', earlier: [], folders: [], dirty: false });
  return stacks;
}

describe("a journey's expected stack start counts the start steps its stack will run (#29)", () => {
  it('counts only the per-run part on a warm stack whose keys match', async () => {
    const stacks = stacksWith(KEYS, { servicesKey: KEYS.services, last: KEYS });
    expect(await stacks.expectedStart('/checkout', WORKTREE)).toBe(MS.clone + MS.app);
  });

  it('counts every start step for a fresh stack, which reuses nothing kept', async () => {
    const stacks = stacksWith(KEYS, { servicesKey: KEYS.services, last: KEYS });
    expect(await stacks.expectedStart('/checkout', WORKTREE, { fresh: true })).toBe(MS.services + MS.install + MS.migrate + MS.seed + MS.clone + MS.app);
  });

  it("leaves the install out of a base run's stack on the warm stack holding the head run's install", async () => {
    const stacks = stacksWith({ ...KEYS, install: 'i2', migrate: 'm2', seed: 'd2' }, { servicesKey: KEYS.services, last: KEYS });
    expect(await stacks.expectedStart('/base', WORKTREE, { base: true })).toBe(MS.migrate + MS.seed + MS.clone + MS.app);
  });

  it("counts the install of a base run's stack that can't reuse the head run's, its services changed or no warm stack there", async () => {
    const changed = { services: 's2', install: 'i2', migrate: 'm2', seed: 'd2' };
    const all = MS.services + MS.install + MS.migrate + MS.seed + MS.clone + MS.app;
    expect(await stacksWith(changed, { servicesKey: KEYS.services, last: KEYS }).expectedStart('/base', WORKTREE, { base: true }), 'the warm stack is torn down for its services').toBe(all);
    expect(await stacksWith(changed, null).expectedStart('/base', WORKTREE, { base: true }), 'no warm stack holds an install').toBe(all);
  });
});
