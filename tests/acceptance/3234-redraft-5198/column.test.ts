import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { armedEarly, askOf, cleanup, columnReadings, columnRun, ID, makeWorld, MIN, OPENING, PLANT, wholeFailures, type ColumnRun, type World } from './helpers.ts';

afterAll(cleanup, 60_000);
let world: World;
beforeAll(async () => {
  world = await makeWorld([{ key: 'checkout', title: 'Checkout header', asks: [{ key: 'header', question: 'Which header for the checkout page?', pictures: [[320, 200]] }] }]);
}, 30 * MIN);

const runs = new Map<string, Promise<ColumnRun>>();
function runWith(plant?: string): Promise<ColumnRun> {
  const key = plant ?? 'none';
  if (!runs.has(key)) runs.set(key, columnRun(world, askOf(world, 'header'), OPENING, plant));
  return runs.get(key)!;
}
const inZeroColumn = (run: ColumnRun): string => `with ${PLANT.fixedLane} at 960x640 the picture's node must lie inside a column 0 pt wide (#5148); no sample of ${run.card} has one`;

describe(`AC1 ${ID.column} the redrafted drawnIn reads a picture in a 0-pt column as not drawn whole`, () => {
  it(`AC1 ${ID.column}: #3234's redrafted drawnIn reads a picture inside a 0-pt-wide column as not drawn whole`, async () => {
    const run = await runWith(PLANT.fixedLane);
    expect(run.zeroWide.length, inZeroColumn(run)).toBeGreaterThan(0);
    expect(columnReadings(run, run.pixels)).toEqual([]);
  }, 30 * MIN);

  it(`AC1 ${ID.column} wrong program: the first draft's drawnIn, reading the tree alone, reads the same picture as drawn whole and fails, naming it`, async () => {
    const run = await runWith(PLANT.fixedLane);
    expect(run.zeroWide.length, inZeroColumn(run)).toBeGreaterThan(0);
    expect(columnReadings(run, run.tree).join('\n'), `the first draft's judge must read ${run.sha} drawn whole in the 0-pt column`).toContain(run.sha);
  }, 30 * MIN);
});

describe(`AC2 ${ID.planted} a page that draws its picture into a 0-pt column and arms anyway fails #3234's AC1`, () => {
  it(`AC2 ${ID.planted}: a planted page that draws the evidence into a 0-pt column and arms its card anyway fails #3234's shown criterion (AC1 ${ID.fold}), naming the picture`, async () => {
    const run = await runWith(PLANT.zeroColumnArms);
    const premise = [
      ...(run.zeroWide.length ? [] : [`${run.card} draws ${run.sha} in no column 0 pt wide`]),
      ...(run.armedAt === undefined ? [`${run.card}'s accepting option never armed`] : []),
      ...(run.armedAt !== undefined && armedEarly(run.tree, run.armedAt, run.card).length ? [`the first draft's judge already catches ${run.card}: ${armedEarly(run.tree, run.armedAt, run.card).join(' ')}`] : []),
    ];
    expect(premise, `the planted page (README, Plants: ${PLANT.zeroColumnArms}) is the one the criterion names: its picture in a 0-pt column, its card armed, the first draft's judge passing it`).toEqual([]);
    expect(armedEarly(run.pixels, run.armedAt, run.card).join('\n'), `#3234's AC1 judge, redrafted, must fail the planted page naming ${run.sha}`).toContain(run.sha);
  }, 30 * MIN);
});

describe(`#5148's criteria, judged by the drive's frame`, () => {
  it(`AC1 ${ID.whole} and AC3 ${ID.suites}: in a replica at 960x640, a taste ask with one picture draws that picture whole and the card arms after the arming interval`, async () => {
    expect(wholeFailures(await runWith())).toEqual([]);
  }, 30 * MIN);

  it(`AC2 ${ID.edge} and AC3 ${ID.suites}: at 960x640 no part of the lane, the card's options or the box is past the window's right edge`, async () => {
    expect((await runWith()).edge).toEqual([]);
  }, 30 * MIN);

  it(`AC3 ${ID.fixedLane} and AC3 ${ID.suites}: a planted page that keeps the fixed-width lane fails the first criterion, naming the picture`, async () => {
    const run = await runWith(PLANT.fixedLane);
    expect(wholeFailures(run).find((f) => f.includes(run.sha)), `the planted page (README, Plants: ${PLANT.fixedLane}) passed #5148's AC1: ${wholeFailures(run).join(' | ')}`).toBeDefined();
  }, 30 * MIN);
});
