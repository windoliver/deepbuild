import { describe, expect, it } from 'vitest';
import {
  AC, PALETTE, PLANTS, TIMEOUT, deliver, distinctColors, drawArgs, drawingWorld, frameAgainst, job, keyOf, passesPixelGrid, pixelHash,
  recorded1024, show, snapOf, type Outcome, type World,
} from './helpers.ts';

const EXPECTED_PIXELS = '877cb2c41cd9253bfbdb200d6ccba28449926f6348a004e6e82deaed22853c9d';
const RESULT_PIXELS = '06b71207bb33e55a8700dca72de08a10549a2c4f67d4413881817827ce76f8ba';
const PROMPT = 'a 64 px pixel-art map of rooms and props, top view';

async function snapRun(plant?: string): Promise<{ w: World; r: Outcome; failures: string[] }> {
  const fixture = recorded1024();
  expect([pixelHash(fixture.expected), pixelHash(fixture.result), distinctColors(fixture.result)], 'the fixture: the expected 64 × 64 frame, its 1,024 px result with 2 px soft edges, 300 distinct colors').toEqual([EXPECTED_PIXELS, RESULT_PIXELS, 300]);
  const w = await drawingWorld(plant);
  deliver(w, { [PROMPT]: fixture.bytes });
  const r = await job(w, drawArgs(PROMPT, [64, 64], 16, PALETTE));
  const failures = await frameAgainst(w, r, fixture.expected, 'the 64 × 64 drawing of the 1,024 px result');
  return { w, r, failures };
}

describe(`${AC[1]} a 1,024 px result for a 64 × 64 ask snaps to the expected frame`, () => {
  it(`${AC[1]} the recorded 1,024 × 1,024 result with 16 px blocks, edges 2 px soft and 300 distinct colors snaps to a 64 × 64 frame equal to the fixture's expected frame pixel for pixel, passes pixel.grid, and made_by records snap.block [16, 16] with its support`, async () => {
    const { w, r, failures } = await snapRun();
    const found = [...failures, ...(await passesPixelGrid(w, r, PALETTE, 16))];
    const snap = snapOf(r);
    const block = snap?.['block'];
    const support = snap?.['support'];
    const disagree = snap?.['disagree'];
    if (!Array.isArray(block) || block[0] !== 16 || block[1] !== 16) found.push(`made_by.snap.block is ${show(block)}, not [16, 16]: made_by.snap ${show(snap)}`);
    if (typeof support !== 'number' || support < 0.94 || support > 1) found.push(`made_by.snap.support is ${show(support)}, not the 0.94 to 1 a result holding the asked grid with 2 px soft edges measures`);
    if (typeof disagree !== 'number' || disagree <= 0 || disagree >= 0.5) found.push(`made_by.snap.disagree is ${show(disagree)}, not the share of source pixels whose soft edges disagree with their block, above 0 and under 0.5`);
    console.log(`${AC[1]}: made_by.snap ${show(snap)}`);
    expect(found, found.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} planted ${PLANTS.topLeft} takes each block's top left pixel, picks an edge color, and its stored frame differs from the expected frame, the failure naming the first pixel`, async () => {
    const fixture = recorded1024();
    const { failures } = await snapRun(PLANTS.topLeft);
    const named = failures.map((f) => /differs from the expected frame first at \((\d+), (\d+)\)/.exec(f)).find(Boolean);
    expect(named, `the planted job's frame differs from the expected frame, naming its first pixel: ${failures.join(' | ') || 'no failure'}`).toBeTruthy();
    const [x, y] = [Number(named![1]), Number(named![2])];
    const corner = keyOf(fixture.result, x * 16, y * 16);
    const palette = new Set(PALETTE.map((h) => parseInt(h.slice(1), 16)));
    expect(palette.has(corner), `the block (${x}, ${y})'s top left source pixel #${corner.toString(16).padStart(6, '0')} is a soft edge color, no color of the palette`).toBe(false);
  }, TIMEOUT);
});
