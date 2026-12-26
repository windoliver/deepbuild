import { expect, it } from 'vitest';
import { errorsOf, show } from '../927/helpers.ts';
import { AC, TIMEOUT, hullRefusals, shippedReply } from './helpers.ts';
import { BAR, HULL, ROD, SHAPE, decomposed, typedByHand } from './rod.ts';

it(`${AC[4]} a rod 1 m long and 0.5 mm thick, whose hull the backend drops, is refused at check naming the shape and the hull, and a bar 5 cm thick is admitted`, () => {
  const reply = shippedReply(decomposed(ROD));
  expect(hullRefusals(reply, HULL), `an issue naming ${HULL}: ${show(reply)}`).not.toEqual([]);
  expect(errorsOf(shippedReply(decomposed(BAR)), 'the bar')).toEqual([]);
}, TIMEOUT);

it(`${AC[4]} the rod's points typed by hand as a convex shape are refused at check naming the shape, and the bar's are admitted`, () => {
  const reply = shippedReply(typedByHand(ROD));
  expect(hullRefusals(reply, SHAPE), `an issue naming ${SHAPE}: ${show(reply)}`).not.toEqual([]);
  expect(errorsOf(shippedReply(typedByHand(BAR)), 'the bar')).toEqual([]);
}, TIMEOUT);
