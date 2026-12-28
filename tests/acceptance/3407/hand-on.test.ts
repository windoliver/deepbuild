import { afterEach, expect, it } from 'vitest';
import { AC, cleanup, DRAFT_QUESTION, failureOf, handedOf, handOnAccepted, mayaAsksOnHerPath, needsYou, reaching, record, rowOf, SURFACE, WHY, world, type Handed, type World } from './helpers.ts';

afterEach(cleanup, 120_000);

async function handToBob(w: World): Promise<string> {
  const { raised } = await mayaAsksOnHerPath(w);
  await handOnAccepted(w, w.maya, raised.handle, 'bob');
  return raised.handle;
}

async function judgeOneAskWithBob(w: World, handle: string): Promise<void> {
  const events = await record(w);
  const asks = events.filter((e) => e.kind === 'ask.created' && e.data?.question === DRAFT_QUESTION);
  const handles = asks.map((e) => `ask:${e.id}`);
  const bobOpen = await reaching(w, w.bob, handle);
  const of = `${handle}, handed by maya to bob (record's asks for the question: ${JSON.stringify(handles)}; bob's Needs you: ${JSON.stringify(bobOpen)})`;
  expect(handles, `${AC[1]}: the record holds one ask for the question, ${of}`).toEqual([handle]);
  expect(bobOpen.filter((h) => handles.includes(h)), `${AC[1]}: bob's Needs you holds that one ask once, ${of}`).toEqual([handle]);
  const mayaOpen = await needsYou(w, w.maya);
  expect(mayaOpen.some((h) => handles.includes(h)), `${AC[1]}: ${of} leaves maya's Needs you: ${JSON.stringify(mayaOpen)}`).toBe(false);
  const row = await rowOf(w, w.bob, handle);
  const shownTo = ((row?.handed ?? []) as Handed[]).at(-1);
  expect(shownTo && { by: shownTo.by, why: shownTo.why }, `${AC[1]}: bob's Needs you row for ${handle} shows who handed it on and why: ${JSON.stringify(row)}`).toEqual({ by: 'maya', why: WHY });
  const moved = events.filter((e) => e.kind === 'deadline.moved' && e.subject === handle);
  expect(moved, `${AC[1]}: ${handle} keeps one deadline, ${String(asks[0]?.data?.deadline)}`).toEqual([]);
  const handed = handedOf(events, handle);
  expect(handed.map((e) => ({ actor: e.actor, from: e.data?.from, to: e.data?.to, why: e.data?.why })), `${AC[1]}: the record holds one ${SURFACE.handed} of ${handle}`).toEqual([{ actor: 'maya', from: 'maya', to: 'bob', why: WHY }]);
}

it(`${AC[1]} an ask handed from the first person to the second leaves her Needs you, shows on his with who and why, and stays one ask with one deadline`, async () => {
  const w = await world();
  const handle = await handToBob(w);
  await judgeOneAskWithBob(w, handle);
});

it(`${AC[1]} a planted hub that raises a second ask at the hand-on (DEEP_HUB_PLANT=${SURFACE.plants.secondAsk}) fails, naming both asks`, async () => {
  const w = await world({ plant: SURFACE.plants.secondAsk });
  const handle = await handToBob(w);
  const failure = await failureOf(() => judgeOneAskWithBob(w, handle));
  expect(failure, `${AC[1]}: the hub that raises a second ask must fail the same judgment`).not.toBeNull();
  const handles = (await record(w)).filter((e) => e.kind === 'ask.created' && e.data?.question === DRAFT_QUESTION).map((e) => `ask:${e.id}`);
  expect(handles.length, `${AC[1]}: the planted hub raised a second ask: ${JSON.stringify(handles)}`).toBeGreaterThan(1);
  expect(handles.every((h) => failure!.includes(h)), `${AC[1]}: the failure names both asks ${JSON.stringify(handles)}: ${failure}`).toBe(true);
});
