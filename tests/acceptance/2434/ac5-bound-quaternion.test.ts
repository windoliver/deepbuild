import { describe, expect, it } from 'vitest';
import {
  CONTAINER_TIMEOUT, CRITERIA, ITEM_TURN, TIMEOUT, ask, baked, boundWorld, f32OfHex, none, onLane, onWasm32, prebuild, quaternionOfDegrees,
  referenceMac, start, startRotation, stateRotationBits,
} from './helpers.ts';

prebuild();

const ID = CRITERIA[5];
const TURN = `rot: [${ITEM_TURN.join(', ')}]`;
const WITHIN = 1e-6;
const bound = boundWorld();

function startsOnThisMac(): string[] {
  referenceMac();
  const [started, built] = ask([start(bound), baked(bound, 0, { read: [bound.body] })], { where: 'this Mac' });
  const bits = startRotation(started, bound.body, 'this Mac');
  expect(bits, 'the quaternion bits are those of the state the body is built in, as a bake reads it').toEqual(stateRotationBits(built, bound.body, 'this Mac: bake'));
  const want = quaternionOfDegrees(ITEM_TURN);
  const got = bits.map(f32OfHex);
  none(want.flatMap((x, i) => (Math.abs(x - got[i]!) <= WITHIN ? [] : [`component ${i} is ${got[i]}, not ${x}`])), `the quaternion is the item's turn, R = Rz·Ry·Rx of ${TURN} degrees, within ${WITHIN}`);
  return bits;
}

describe(`${ID} a body bound to an item at ${TURN} degrees starts at the same quaternion bits on the three targets`, () => {
  it(`${ID} the body bound to the item at ${TURN} degrees starts in the wasm32 build at the four quaternion bits it starts at on this Mac`, () => {
    const here = startsOnThisMac();
    const there = startRotation(onWasm32([start(bound)])[0], bound.body, 'wasm32');
    expect(there, `the body starts at ${here.join(' ')} on the Mac and ${there.join(' ')} in wasm32`).toEqual(here);
  }, TIMEOUT);

  it(`${ID} the body bound to the item at ${TURN} degrees starts on Linux x86_64 at the four quaternion bits it starts at on this Mac`, () => {
    const here = startsOnThisMac();
    const there = startRotation(onLane('linux/amd64', [start(bound)])[0], bound.body, 'Linux x86_64');
    expect(there, `the body starts at ${here.join(' ')} on the Mac and ${there.join(' ')} on Linux x86_64`).toEqual(here);
  }, CONTAINER_TIMEOUT);
});
