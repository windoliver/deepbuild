import { afterEach, expect, it } from 'vitest';
import { AC, answer, callOwner, choice, cleanup, FIRST, needsYou, PersonSession, reaching, sleep, world, type Line } from './helpers.ts';

afterEach(cleanup, 120_000);

const TAX = [{ id: 'incl', label: 'With tax' }, { id: 'excl', label: 'Without tax' }];
const DRAFT = [{ id: 'keep', label: 'Keep a draft state' }, { id: 'none', label: 'No draft state' }];

it(`${AC[3]} a question one person answered is answered from the record for the other's session, with no notification`, async () => {
  const w = await world();
  const bob = await PersonSession.open(w, w.bob);
  const maya = await PersonSession.open(w, w.maya);
  await bob.change(FIRST.bob);
  await maya.change(FIRST.maya);

  const asked = await bob.raise(choice('Should the cart show prices with tax included?', 'req:carttax', TAX));
  const bobOpen = await reaching(w, w.bob, asked.handle);
  expect(bobOpen.includes(asked.handle), `${AC[3]}: ${asked.handle}, raised in bob's session on ${FIRST.bob}, reaches bob: bob's Needs you holds ${JSON.stringify(bobOpen)}`).toBe(true);
  const control = await maya.raise(choice('Should an order keep a draft state before it is placed?', 'req:orderdraft', DRAFT));
  const mayaOpen = await reaching(w, w.maya, control.handle);
  expect(mayaOpen.includes(control.handle), `${AC[3]}: ${control.handle}, another question raised in maya's session on ${FIRST.maya}, reaches maya: maya's Needs you holds ${JSON.stringify(mayaOpen)}`).toBe(true);

  const answered = await answer(w, w.bob, asked.handle, 'incl');
  expect('error' in answered, `${AC[3]}: bob's answer to ${asked.handle} on his own connection counts: ${JSON.stringify(answered)}`).toBe(false);

  const seen: { person: string; open: string[] }[] = [];
  let watching = true;
  const watch = (async () => {
    while (watching) {
      for (const person of [w.maya, w.bob]) seen.push({ person: person.name, open: await needsYou(w, person) });
      await sleep(100);
    }
  })().then(() => undefined, (error: unknown) => error);
  const again = await maya.raise(choice('Do cart prices include tax?', 'req:carttax', TAX));
  const heard = await Promise.race([again.reply, sleep(30_000).then(() => ({ timeout: '30 s' }) as Line)]);
  await sleep(3000);
  watching = false;
  const broke = await watch;
  if (broke) throw broke;

  const reached = seen.filter((s) => s.open.includes(again.handle)).map((s) => s.person);
  expect(reached, `${AC[3]}: ${again.handle}, the same question raised in maya's session after bob answered it, must reach no one: it was open in the Needs you of ${JSON.stringify([...new Set(reached)])}`).toEqual([]);
  const inbox = await callOwner(w, 'inbox.read', {});
  const row = ((inbox.result as Line | undefined)?.asks as Line[] | undefined ?? []).find((r) => r.ask === again.handle);
  expect(row?.outcome, `${AC[3]}: ${again.handle} is answered from the record, decided for maya's session: ${JSON.stringify(row)}`).toBe('decided_for_you');
  expect(row?.answer, `${AC[3]}: ${again.handle} takes bob's answer, incl: ${JSON.stringify(row)}`).toBe('incl');
  expect(JSON.stringify(heard), `${AC[3]}: maya's session hears bob's answer, incl, from its deep_ask: ${JSON.stringify(heard)}`).toContain('incl');
});
