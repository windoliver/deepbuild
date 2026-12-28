import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SQUARES_PAGE, squareAt, squaresDoc } from './fixtures.ts';
import { AC, COLORS, LOOK, TIMEOUT, TRANSLUCENT_KEY_BORDERS, ZOOM_BUCKETS, accepted, answers, apart, none, picture, pixel, pixelAt, plantedFails, putShapes, show, strokesOf, useDir, useRender } from './helpers.ts';
import { SHARED_ARC, shapeBytes, twoSquares } from './shapes.ts';

const render = useRender();
const dir = useDir();

function strokeFailures(sha: string, planted?: string): string[] {
  const doc = squaresDoc(sha, { borders: TRANSLUCENT_KEY_BORDERS });
  const replies = answers(render(), 'geometry', ZOOM_BUCKETS.map((zoom) => ({ doc, item: 'land', t: 0, look: LOOK, view: { zoom }, store: dir(), ...(planted ? { planted } : {}) })));
  return replies.flatMap((reply, i) => {
    const strokes = strokesOf(accepted(reply, `the squares' geometry at zoom ${ZOOM_BUCKETS[i]}`), `the squares at zoom ${ZOOM_BUCKETS[i]}`);
    return [0, 1, 2].flatMap((arc) => {
      const drawn = strokes.filter((s) => s.arc === arc).length;
      return drawn === 1 ? [] : [`at zoom ${ZOOM_BUCKETS[i]} arc ${arc} draws ${drawn} strokes, want 1`];
    });
  });
}

describe(`${AC[4]} two unit squares that share one edge`, () => {
  it(`${AC[4]} with antialiasing off, eight zoom buckets leave no background pixel inside the squares' union`, () => {
    const sha = putShapes(dir(), shapeBytes(twoSquares({ wobble: true })));
    const outs = ZOOM_BUCKETS.map((zoom) => join(dir(), `squares-${zoom}.png`));
    const replies = answers(render(), 'raster', ZOOM_BUCKETS.map((zoom, i) => ({ out: outs[i]!, doc: squaresDoc(sha), look: LOOK, t: 0, view: { zoom }, antialias: false, store: dir() })));
    const [west, north] = squareAt([0, 1]), [east, south] = squareAt([2, 0]);
    const failures: string[] = [];
    ZOOM_BUCKETS.forEach((zoom, i) => {
      accepted(replies[i], `the squares' raster at zoom ${zoom}`);
      const im = picture(outs[i]!);
      expect([im.width, im.height], `the raster at zoom ${zoom}`).toEqual(SQUARES_PAGE.map((v) => v * zoom));
      let union = 0;
      const holes: string[] = [];
      for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) {
        const [px, py] = [(x + 0.5) / zoom, (y + 0.5) / zoom];
        if (px <= west + 0.01 || px >= east - 0.01 || py <= north + 0.01 || py >= south - 0.01) continue;
        union++;
        const c = pixel(im, x, y);
        if (apart(c, COLORS.term_blue) > 1 && apart(c, COLORS.term_yellow) > 1) holes.push(`(${x}, ${y}) is ${show(c)}`);
      }
      if (union < 0.8 * 64 * 32 * zoom * zoom) failures.push(`at zoom ${zoom} only ${union} pixels lie inside the union`);
      if (holes.length) failures.push(`at zoom ${zoom} ${holes.length} of the union's ${union} pixels show neither square: ${holes.slice(0, 4).join('; ')}`);
    });
    none(failures, 'the shared edge stays closed');
  }, TIMEOUT);

  it(`${AC[4]} the shared edge draws one stroke, and a layer that strokes each region's own ring draws it twice and fails, naming arc 0`, () => {
    expect(SHARED_ARC, 'the fixture\'s shared arc').toBe(0);
    const sha = putShapes(dir(), shapeBytes(twoSquares({ wobble: false, realms: ['A', 'A'] })));
    none(strokeFailures(sha), 'one stroke per arc');

    const zoom = 8;
    const out = join(dir(), 'stroked.png');
    const doc = squaresDoc(sha, { borders: TRANSLUCENT_KEY_BORDERS });
    accepted(answers(render(), 'raster', [{ out, doc, look: LOOK, t: 0, view: { zoom }, antialias: false, store: dir() }])[0], 'the stroked squares\' raster');
    const im = picture(out);
    const [sharedX, middleY] = squareAt([1, 0.5]);
    const on = (dx: number, x: number): ReturnType<typeof pixelAt> => pixelAt(im, [(x + dx) * zoom, middleY * zoom]);
    const once = on(1, squareAt([0, 0])[0]);
    expect(apart(once, COLORS.term_blue), 'the outer arc\'s translucent stroke tints the fill under it').toBeGreaterThan(20);
    expect(apart(once, COLORS.ink), 'the outer arc\'s translucent stroke leaves the fill showing').toBeGreaterThan(20);
    expect([on(-1, sharedX), on(1, sharedX)], 'the shared arc\'s translucent stroke is laid once, as the outer arc\'s is').toEqual([once, once]);

    plantedFails(strokeFailures(sha, 'strokes_each_ring'), 'arc 0 draws 2 strokes', 'strokes_each_ring');
  }, TIMEOUT);
});
