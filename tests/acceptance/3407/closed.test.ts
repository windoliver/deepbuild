import { afterEach, expect, it } from 'vitest';
import { AC, cleanup, handOnAccepted, mayaAsksOnHerPath, opensInMayasNeedsYou, rowOf, world, type Handed } from './helpers.ts';

afterEach(cleanup, 120_000);

it(`${AC[8]} the first person's card reads as closed, handed to the named person, and no notification follows it`, async () => {
  const w = await world();
  const { raised } = await mayaAsksOnHerPath(w);
  const handle = raised.handle;
  await handOnAccepted(w, w.maya, handle, 'bob');
  const opened = await opensInMayasNeedsYou(w, 8_000);
  expect(opened, `${AC[8]}: after maya handed ${handle} to bob, her Needs you holds nothing open`).toEqual([]);
  const row = await rowOf(w, w.maya, handle);
  const last = ((row?.handed ?? []) as Handed[]).at(-1);
  expect({ closed: (row?.closed_at ?? null) !== null, outcome: row?.outcome, to: last?.to }, `${AC[8]}: maya's row for ${handle} reads as closed, handed to bob: ${JSON.stringify(row)}`).toEqual({ closed: true, outcome: 'handed', to: 'bob' });
});
