import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  appBins, blocked, cleanup, driveBins, firstDrawn, firstFailures, makeWorld, MIN, OPENING, PLANT, QUESTIONS, RealApp, realFirstFailures,
  Replica, topAsk, windowFailures, type World,
} from './helpers.ts';

afterAll(cleanup, 60_000); // deadline: bounds stopping what the suite started, by PID
let world: World;
beforeAll(async () => {
  await driveBins();
  await appBins();
  world = await makeWorld();
}, 90 * MIN); // deadline: bounds the replica's and the app's builds and the world's hub start

async function firstOf(plant?: string): Promise<{ failures: string[]; top: string | undefined }> {
  const r = await Replica.start(world.home, plant);
  try {
    await r.launch({ from: 'record_copy', size: [OPENING.width, OPENING.height], frames: 'dirty' });
    const s = await firstDrawn(r, world.asks);
    return { failures: [...windowFailures(s), ...firstFailures(s, world.asks)], top: topAsk(s, world.asks) };
  } finally {
    await r.stop();
  }
}

describe('C1 #5067.d6e4bf84 the rows a window first draws have their kind and time', () => {
  it('C1 #5067.d6e4bf84: in the replica at 960×640, the first frame that draws the ask rows draws each one\'s kind word and time in slots with width that hold them', async () => {
    expect(world.asks.map((a) => a.question).sort(), 'the world holds the taste call and the choice').toEqual([QUESTIONS.taste, QUESTIONS.choice].sort());
    expect(await firstOf()).toMatchObject({ failures: [] });
  }, 30 * MIN); // deadline: bounds one replica's launch and its first frames

  it('C1 #5067.d6e4bf84 wrong program: a planted first ask row drawn with its kind word and time 0 wide fails, naming the row', async () => {
    const { failures, top } = await firstOf(PLANT.firstUnmeasured);
    expect(top, 'the planted list draws the ask rows').toBeDefined();
    expect(failures.filter((f) => !f.startsWith(`row ${top} (`)), `the planted list draws every ask row but ${top} as shipped`).toEqual([]);
    expect(failures.join('\n'), 'the planted row draws its kind word in a slot 0 wide, and its failure names it').toMatch(new RegExp(`^row ${top} \\("[^"]+"\\) at the first frame draws its kind word "[^"]+" in a slot 0 wide`, 'm'));
    expect(failures.join('\n'), 'the planted row draws its time in a slot 0 wide, and its failure names it').toMatch(new RegExp(`^row ${top} \\("[^"]+"\\) at the first frame draws its time "[^"]+" in a slot 0 wide`, 'm'));
  }, 30 * MIN); // deadline: bounds one replica's launch and its first frames

  it('C1 #5067.d6e4bf84: the real deep-app, launched at its default 960×640, has each ask row\'s kind word and time slot with width inside its row and the list in the first tree that holds the rows', async () => {
    const app = await RealApp.launch(world.home, (await appBins()).plain);
    try {
      const frame = await app.frame();
      expect(frame.slice(2).map((v) => Math.round(v)), 'a fresh home opens the window at its default size').toEqual([OPENING.width, OPENING.height]);
      const { failures, slots } = await realFirstFailures(app, world.asks);
      if (!slots) blocked('the real app\'s tree holds the ask rows but none of their slots (no <row>:title node), so it can\'t say whether a kind word or a time is drawn');
      expect(failures).toEqual([]);
    } finally {
      await app.stop();
    }
  }, 30 * MIN); // deadline: bounds one launch of the real app and the reads of its tree
});
