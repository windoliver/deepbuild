import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  cleanup, driveBins, inconclusive, makeWorld, MIN, OPENING, PLANT, QUESTIONS, Replica, titleFailures, topAsk, windowFailures,
  type Titles, type World,
} from './helpers.ts';

afterAll(cleanup, 60_000); // deadline: bounds stopping what the suite started, by PID
let world: World;
beforeAll(async () => {
  await driveBins();
  world = await makeWorld();
}, 90 * MIN); // deadline: bounds the replica's builds and the world's hub start

async function titlesOf(plant?: string): Promise<Titles & { top: string | undefined }> {
  const r = await Replica.start(world.home, plant);
  try {
    await r.launch({ from: 'record_copy', size: [OPENING.width, OPENING.height] });
    await r.wait(1000);
    const s = (await r.see()).snapshot;
    const shape = windowFailures(s);
    if (shape.length) return { failures: shape, cut: 0, top: undefined };
    return { ...titleFailures(s, world.asks), top: topAsk(s, world.asks) };
  } finally {
    await r.stop();
  }
}

describe('C2 #5067.500e89bc a title cut to its room ends in an ellipsis, never clipped mid-letter', () => {
  it('C2 #5067.500e89bc: at 960×640 with the list 260 wide, each ask row whose title is cut draws it ending in an ellipsis, every glyph inside its title slot', async () => {
    expect(world.asks.map((a) => a.question).sort(), 'the world holds the taste call and the choice').toEqual([QUESTIONS.taste, QUESTIONS.choice].sort());
    const { failures, cut } = await titlesOf();
    expect(failures).toEqual([]);
    if (!cut) inconclusive('no ask row\'s title was cut at 260 wide, so nothing here showed how a cut title ends');
  }, 30 * MIN); // deadline: bounds one replica's launch and its read

  it('C2 #5067.500e89bc wrong program: a planted first ask row whose title is fitted to more room than its slot has fails, naming the row', async () => {
    const { failures, top } = await titlesOf(PLANT.titleClips);
    expect(top, 'the planted list draws the ask rows').toBeDefined();
    expect(failures.filter((f) => !f.startsWith(`row ${top} (`)), `the planted list draws every ask row but ${top} as shipped`).toEqual([]);
    expect(failures.join('\n'), 'the planted row clips its title mid-letter, and its failure names it').toMatch(new RegExp(`^row ${top} \\("[^"]+"\\) draws (no whole string in its title slot|its title "[^"]*" clipped mid-letter|"[^"]*" past its title slot's edge)`, 'm'));
  }, 30 * MIN); // deadline: bounds one replica's launch and its read
});
