import { describe, it } from 'vitest';
import { SIZE, brighterOutline, drawing, postOverPond } from './fixtures.ts';
import { AC, draw, namesPixel, none, requireMetal, useDir, useGpu } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const DRAWS = [drawing(postOverPond('still'), 'still'), drawing(postOverPond('waves'), 'waves')];

describe(`${AC[1]} the outline of a dark post in front of a dark pond over a white ground`, () => {
  it(`${AC[1]} no pixel along the post's outline is brighter than both the post and the water beside it, on still water and on waves`, () => {
    requireMetal();
    const [still, waves] = draw(gpu(), dir(), SIZE, DRAWS);
    none([...brighterOutline(still!, 'still'), ...brighterOutline(waves!, 'waves')], 'the post over the pond');
  });

  it(`${AC[1]} a planted shader that reads the resolved copy fails and names a pixel, on still water and on waves`, () => {
    requireMetal();
    const [still, waves] = draw(gpu(), dir(), SIZE, DRAWS, 'water_reads_resolved_bed');
    namesPixel(brighterOutline(still!, 'still'), 'the planted shader on still water');
    namesPixel(brighterOutline(waves!, 'waves'), 'the planted shader on waves');
  });
});
