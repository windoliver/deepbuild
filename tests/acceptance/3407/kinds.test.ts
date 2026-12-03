import { afterEach, expect, it } from 'vitest';
import {
  AC, addCarol, approversAtBase, askForRunOnOwnersPlan, callOwner, cardAs, cleanup, deepAs, handedOf, handOn, PersonSession, reaching, record, shown, signedApprovalAsk, SURFACE, WHY, world,
  type HandOnOffer, type Line,
} from './helpers.ts';

afterEach(cleanup, 120_000);

it(`${AC[4]} an authority ask that spends the plan of the person it reached offers nobody to hand it to, and the command refuses it, naming the kind`, async () => {
  const w = await world();
  const handle = await askForRunOnOwnersPlan(w);
  const card = await callOwner(w, SURFACE.card, { ask: handle });
  if ('error' in card) throw Error(`BLOCKED: the owner's card for ${handle} was refused: ${JSON.stringify(card.error)}`);
  const offer = (card.result as Line).hand_on as HandOnOffer | undefined;
  expect(offer?.to, `${AC[4]}: the card of ${handle}, a run's approval that spends the owner's plan, offers nobody to hand it to: ${JSON.stringify(offer)}`).toEqual([]);
  const ran = await deepAs(w, [...SURFACE.command, handle, 'maya', '--why', WHY]);
  expect(ran.code, `${AC[4]}: deep ${SURFACE.command.join(' ')} ${handle} maya is refused (${shown(ran)})`).not.toBe(0);
  expect(`${ran.stdout}\n${ran.stderr}`, `${AC[4]}: the refusal of ${handle}'s hand-on names its kind (${shown(ran)})`).toMatch(/authority/i);
  expect(handedOf(await record(w), handle), `${AC[4]}: the record holds no ${SURFACE.handed} of ${handle}`).toEqual([]);
});

it(`${AC[4]} a signed approval can be handed only to a person on the approvers list, and a hand-on to anyone else is refused, naming the list`, async () => {
  const w = await world();
  const carol = await addCarol(w);
  approversAtBase(w, ['maya', 'carol']);
  const session = await PersonSession.open(w, w.maya);
  const handle = await signedApprovalAsk(w, session);
  const open = await reaching(w, w.maya, handle);
  if (!open.includes(handle)) throw Error(`BLOCKED: the signed approval ${handle} never reached maya, first on ${SURFACE.approvers}: ${JSON.stringify(open)}`);
  const offer = (await cardAs(w, w.maya, handle)).hand_on as HandOnOffer | undefined;
  expect(offer?.to, `${AC[4]}: maya's card of the signed approval ${handle} offers only carol, the other person on ${SURFACE.approvers}: ${JSON.stringify(offer)}`).toEqual(['carol']);
  const toBob = await handOn(w, w.maya, handle, 'bob');
  expect('error' in toBob, `${AC[4]}: maya's hand-on of ${handle} to bob, who isn't on ${SURFACE.approvers}, is refused: ${JSON.stringify(toBob)}`).toBe(true);
  expect(JSON.stringify(toBob.error), `${AC[4]}: the refusal names the approvers list`).toMatch(/approvers/i);
  const toCarol = await handOn(w, w.maya, handle, carol.name);
  expect('error' in toCarol, `${AC[4]}: maya's hand-on of ${handle} to carol, on ${SURFACE.approvers}, is accepted: ${JSON.stringify(toCarol)}`).toBe(false);
  const carolOpen = await reaching(w, carol, handle);
  expect(carolOpen.includes(handle), `${AC[4]}: ${handle} handed to carol is open in her Needs you: ${JSON.stringify(carolOpen)}`).toBe(true);
  expect(handedOf(await record(w), handle).map((e) => e.data?.to), `${AC[4]}: the record holds the one hand-on of ${handle}, to carol`).toEqual(['carol']);
});
