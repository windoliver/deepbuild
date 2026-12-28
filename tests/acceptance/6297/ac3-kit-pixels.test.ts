import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, binOf, blocked, none, prebuild } from '../535/helpers.ts';
import { AC } from './helpers.ts';
import { isPicture, kitFixtures, kitFrames, planted, playedFrames, redrawn, type Drawn } from './kit.ts';

prebuild(['full']);
const RECORD = new URL('base-pixels.json', import.meta.url);
const POINTS = /^parity\/data\/points\./;
function base(): { frames: Drawn; played: Drawn } {
  if (!existsSync(RECORD)) blocked('base-pixels.json, what the base commit draws, isn\'t recorded (README: Before)');
  const { frames, played } = JSON.parse(readFileSync(RECORD, 'utf8')) as { frames: Drawn; played: Drawn };
  expect([frames, played].map((drawn) => Object.values(drawn).some(isPicture)), 'the record holds pictures of both kinds').toEqual([true, true]);
  return { frames, played };
}

describe(`${AC[3]} the canvas kit's documents draw as they did`, () => {
  it(`${AC[3]} every document of the canvas kit draws the pixels the base commit drew, in the kit's own frame and at 0 and 0.5 s on the canvas`, () => {
    const before = base();
    const fixtures = kitFixtures(binOf());
    none(redrawn(before.frames, kitFrames(binOf(), fixtures)), 'documents the kit draws with other pixels');
    none(redrawn(before.played, playedFrames(binOf(), fixtures.filter((f) => isPicture(before.frames[f.name])))), 'documents the canvas draws with other pixels');
  }, TIMEOUT);

  it(`${AC[3]} a kit document drawn with its own planted mismatch is named by the same comparison`, () => {
    const before = base().played;
    const points = kitFixtures(binOf()).filter((f) => POINTS.test(f.name));
    expect(points.length, 'the kit holds the data module\'s points').toBe(1);
    const own = Object.fromEntries(Object.entries(before).filter(([name]) => POINTS.test(name)));
    const drawn = playedFrames(binOf(), points.map(planted));
    expect(Object.values(drawn).every(isPicture), `the planted document is drawn: ${JSON.stringify(drawn)}`).toBe(true);
    expect(redrawn(own, drawn).length, 'the comparison names each of its frames').toBe(Object.keys(drawn).length);
  }, TIMEOUT);
});
