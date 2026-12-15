import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, ID, makeAskWorld, MIN, OPENING, pictureOf, PLANT, runAt, type Run, type World } from './helpers.ts';

afterAll(cleanup, 60_000);
let world: World;
beforeAll(async () => {
  world = await makeAskWorld();
}, 30 * MIN);
let clean: Promise<Run> | undefined;
const cleanRun = (): Promise<Run> => (clean ??= runAt(world, OPENING));

describe(`AC1 ${ID.whole} a taste card at the opening window draws its picture and arms`, () => {
  it(`AC1 ${ID.whole}: in a replica at 960x640, a taste ask with one picture draws that picture whole and the card arms after the arming interval`, async () => {
    expect((await cleanRun()).whole).toEqual([]);
  }, 30 * MIN);
});

describe(`AC2 ${ID.edge} the lane, the card's options and the box keep inside the opening window`, () => {
  it(`AC2 ${ID.edge}: at 960x640 no part of the lane, the card's options or the box is past the window's right edge`, async () => {
    expect((await cleanRun()).edge).toEqual([]);
  }, 30 * MIN);
});

describe(`AC3 ${ID.plant} a page that keeps the fixed-width lane fails AC1`, () => {
  it(`AC3 ${ID.plant}: a planted page that keeps the fixed-width lane fails the first criterion, naming the picture`, async () => {
    const run = await runAt(world, OPENING, PLANT.fixedLane);
    const sha = pictureOf(world);
    expect(run.whole.find((f) => f.includes(sha)), `the planted page (README, Plant: ${PLANT.fixedLane}) passed AC1: ${run.whole.join(' | ')}`).toBeDefined();
  }, 30 * MIN);
});
