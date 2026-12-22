import { expect, it } from 'vitest';
import { ACCENTED, answer, approveMatching, openShop, passOf, type Line } from '../../../tests/acceptance/5165/helpers.ts';

it("a landing that settles two approved differences closes the second one's task, saying so, with no attempt of its own", async () => {
  const shop = await openShop({ proposes: [ACCENTED, 'Jalapeño'] });
  const { w } = shop;
  const ask = await approveMatching(shop, '#100');
  const first = await passOf(w, ask);
  const rows = (first.differences as Line).proposed as Line[];
  expect(rows).toHaveLength(2);
  await answer(w, String(rows[0]!.ask), 'allow');
  const second = await passOf(w, ask, String((first.differences as Line).commit));
  const tasks = ((second.goal as Line).checks as Line[]).map((c) => Number(String(c.task).split('#')[1]));
  expect(tasks).toHaveLength(2);
  const landed = tasks.filter((n) => w.merged(n));
  expect(landed).toHaveLength(1);
  const [other] = tasks.filter((n) => !landed.includes(n)).map((n) => w.forge.issues.get(n)!);
  expect(other).toMatchObject({ state: 'closed', comments: [{ body: expect.stringMatching(/^DeepBuild closes this issue: its check \.deepbuild\/goal\/[0-9a-f]{12}\.test\.mjs already passes on main at [0-9a-f]{40}/) }] });
  const attempts = (await w.events()).filter((e) => e.kind === 'work.attempt' && e.data.step === 'started').map((e) => e.data.issue);
  expect(attempts).toEqual([100, landed[0]]);
  expect((second.differences as Line).proposed).toEqual([]);
}, 60 * 60_000);
