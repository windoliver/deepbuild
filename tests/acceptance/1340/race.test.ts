import { afterEach, expect, it } from 'vitest';
import { AC, answer, callAs, choice, cleanup, created, FIRST, needsYou, PersonSession, reaching, record, sleep, SURFACE, world, type Line } from './helpers.ts';

afterEach(cleanup, 120_000);

const CURRENCY = [{ id: 'usd', label: 'US dollars' }, { id: 'eur', label: 'Euros' }];

it(`${AC[4]} two answers racing on one key leave one decision, and the second person hears who answered`, async () => {
  const w = await world();
  const maya = await PersonSession.open(w, w.maya);
  const bob = await PersonSession.open(w, w.bob);
  await maya.change(FIRST.maya);
  await bob.change(FIRST.bob);
  const mayas = await maya.raise(choice('Which currency should prices show by default?', 'req:currency', CURRENCY));
  const bobs = await bob.raise(choice('What currency do prices default to?', 'req:currency', CURRENCY));
  const key = String((await created(w, mayas.handle)).data.key);
  expect(String((await created(w, bobs.handle)).data.key), `${AC[4]}: ${mayas.handle} and ${bobs.handle} ask one question by structure, so they share one key`).toBe(key);
  const mayaOpen = await reaching(w, w.maya, mayas.handle);
  const bobOpen = await reaching(w, w.bob, bobs.handle);
  expect(mayaOpen.includes(mayas.handle), `${AC[4]}: ${mayas.handle} reaches maya: ${JSON.stringify(mayaOpen)}`).toBe(true);
  expect(bobOpen.includes(bobs.handle), `${AC[4]}: ${bobs.handle} reaches bob: ${JSON.stringify(bobOpen)}`).toBe(true);

  const [fromMaya, fromBob] = await Promise.all([answer(w, w.maya, mayas.handle, 'usd'), answer(w, w.bob, bobs.handle, 'eur')]);
  await sleep(2000);
  const events = await record(w);
  const decisions = events.filter((e) => e.kind === 'decision.created' && e.data?.key === key);
  expect(decisions.length, `${AC[4]}: the race on key ${key.slice(0, 12)} leaves one decision (maya's answer: ${JSON.stringify(fromMaya)}; bob's: ${JSON.stringify(fromBob)}): ${JSON.stringify(decisions.map((d) => d.data))}`).toBe(1);
  const standing = decisions[0]!;
  const first = events.find((e) => e.kind === 'ask.answered' && e.subject === standing.data.ask);
  const winner = [w.maya, w.bob].find((p) => p.name === first?.actor);
  expect(winner, `${AC[4]}: the decision stands on an answer one of the two people gave, recorded as theirs: ${JSON.stringify(first)}`).toBeDefined();
  const loser = winner === w.maya ? w.bob : w.maya;
  const loserAsk = loser === w.maya ? mayas.handle : bobs.handle;
  const counted = events.filter((e) => e.kind === 'ask.answered' && (e.subject === mayas.handle || e.subject === bobs.handle) && e.actor === loser.name);
  expect(counted, `${AC[4]}: ${loser.name}'s answer came second and counts for nothing`).toEqual([]);

  const card = await callAs(w, loser, SURFACE.card, { ask: loserAsk });
  const said = (card.result ?? {}) as Line;
  expect(said[SURFACE.answeredBy], `${AC[4]}: ${loser.name}'s card for ${loserAsk} says ${winner!.name} answered (${SURFACE.card} on ${loser.name}'s own connection): ${JSON.stringify(card).slice(0, 1500)}`).toBe(winner!.name);
  const loserOpen = await needsYou(w, loser);
  expect(loserOpen.includes(loserAsk), `${AC[4]}: being told it was already answered is ${loserAsk}'s closed card, not an open ask in ${loser.name}'s Needs you: ${JSON.stringify(loserOpen)}`).toBe(false);
});
