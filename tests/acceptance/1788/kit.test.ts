import { expect, it } from 'vitest';
import { admit, contractSlots, kit, lifecyclePackage, openWorld, tally } from './helpers.ts';

it('#1788.8d30bcdc a planted slot deep.registerFoo in the contract\'s list with no count in the tally fails the kit, naming the slot, where the contract\'s own list passes', async () => {
  const w = await openWorld();
  await admit(w.host, await lifecyclePackage('a'));
  const read = await tally(w.host);
  const slots = contractSlots();
  for (const row of read) for (const slot of slots) expect(typeof row.slots[slot], `${row.package}@${row.version}'s count for ${slot}`).toBe('number');
  expect(read.some((row) => 'deep.registerFoo' in row.slots), 'the tally holds no count for deep.registerFoo').toBe(false);
  const compare = await kit();
  const honest = compare(read, read, { slots });
  expect(honest, "the kit on the contract's own list").toEqual({ verdict: 'PASS', failures: [] });
  const planted = compare(read, read, { slots: [...slots, 'deep.registerFoo'] });
  expect(planted.verdict, 'the kit with deep.registerFoo planted in the list').toBe('FAIL');
  expect(planted.failures.join('\n')).toContain('deep.registerFoo');
});
