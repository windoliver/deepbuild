import { expect, it } from 'vitest';
import { BEFORE, fixtureCalls, hashesOf } from './before.ts';
import { AC, TIMEOUT, shippedReply } from './helpers.ts';

it(`${AC[5]} the slot, the block and both L shapes give the bytes they gave before, from the module that ships with asset.game`, () => {
  expect(hashesOf(fixtureCalls().map(shippedReply))).toEqual(BEFORE);
}, TIMEOUT);
