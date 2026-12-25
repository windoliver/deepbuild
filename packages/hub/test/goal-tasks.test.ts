import { expect, it } from 'vitest';
import { ACCENTED, answer, approveMatching, goalLockedBy, openShop, passOf, waitUntil, type Line } from '../../../tests/acceptance/5165/helpers.ts';

it("a landing that settles two approved differences closes the second one's task, saying so, with no attempt of its own", async () => {
  const shop = await openShop({ proposes: [ACCENTED, 'Jalapeño'] });
  const { w } = shop;
  const ask = await approveMatching(shop, '#100');
  const { commit, proposed: rows } = (await passOf(w, ask)).differences as { commit: string; proposed: Line[] };
  expect(rows).toHaveLength(2);
  const by = String(rows[0]!.ask);
  await answer(w, by, 'allow');
  const { locked } = await goalLockedBy(w, by, String(rows[0]!.check));
  const tasks = (locked.data.checks as Line[]).map((c) => Number(String(c.task).split('#')[1]));
  const started = async (): Promise<unknown[]> => (await w.events()).filter((e) => e.kind === 'work.attempt' && e.data.step === 'started').map((e) => e.data.issue);
  await waitUntil(async () => tasks.every((n) => w.forge.issues.get(n)!.state === 'closed') || (await started()).length > 2, 45 * 60_000, 2000);
  const landed = tasks.filter((n) => w.merged(n));
  expect(landed).toHaveLength(1);
  expect(await started()).toEqual([100, ...landed]);
  const other = tasks.find((n) => !landed.includes(n))!;
  expect(w.forge.issues.get(other)).toMatchObject({ state: 'closed', comments: [{ body: expect.stringMatching(/^DeepBuild closes this issue: its check \.deepbuild\/goal\/[0-9a-f]{12}\.test\.mjs already passes on main at [0-9a-f]{40}/) }] });
  expect(((await passOf(w, ask, commit)).differences as Line).proposed).toEqual([]);
}, 2 * 60 * 60_000);
