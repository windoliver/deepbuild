import { afterEach, expect, it } from 'vitest';
import {
  AC, addCarol, approversAtBaseAndACommitOnTop, cardAs, cleanup, handedOf, handOn, installApprovalTagGuard, PersonSession, reaching, record, signedApprovalAsk, SURFACE, world,
  type HandOnOffer,
} from './helpers.ts';

afterEach(cleanup, 120_000);

it(`${AC[4]} a signed approval can be handed only to a person on the approvers list, and a hand-on to anyone else is refused, naming the list`, async () => {
  const w = await world();
  installApprovalTagGuard(w);
  const carol = await addCarol(w);
  approversAtBaseAndACommitOnTop(w, ['maya', 'carol']);
  const session = await PersonSession.open(w, w.maya);
  const handle = await signedApprovalAsk(w, session);
  const open = await reaching(w, w.maya, handle);
  if (!open.includes(handle)) throw Error(`BLOCKED: the signed approval ${handle} never reached maya, first on ${SURFACE.approvers}: ${JSON.stringify(open)}`);
  const offer = (await cardAs(w, w.maya, handle)).hand_on as HandOnOffer | undefined;
  expect(offer?.to, `${AC[4]}: maya's card of the signed approval ${handle} offers only carol, the other person on ${SURFACE.approvers}: ${JSON.stringify(offer)}`).toEqual(['carol']);
  const toBob = await handOn(w, w.maya, handle, 'bob');
  expect('error' in toBob, `${AC[4]}: maya's hand-on of ${handle} to bob, who isn't on ${SURFACE.approvers}, is refused: ${JSON.stringify(toBob)}`).toBe(true);
  expect(JSON.stringify(toBob.error), `${AC[4]}: the refusal of the hand-on to bob names the approvers list`).toMatch(/approvers/i);
  const toCarol = await handOn(w, w.maya, handle, carol.name);
  expect('error' in toCarol, `${AC[4]}: maya's hand-on of ${handle} to carol, on ${SURFACE.approvers}, is accepted: ${JSON.stringify(toCarol)}`).toBe(false);
  const carolOpen = await reaching(w, carol, handle);
  expect(carolOpen.includes(handle), `${AC[4]}: ${handle} handed to carol is open in her Needs you: ${JSON.stringify(carolOpen)}`).toBe(true);
  expect(handedOf(await record(w), handle).map((e) => e.data?.to), `${AC[4]}: the record holds the one hand-on of ${handle}, to carol`).toEqual(['carol']);
});
