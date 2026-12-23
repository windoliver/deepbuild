import { describe, it } from 'vitest';
import { SIZE, bedInPond, drawing, strayBedEdge } from './fixtures.ts';
import { AC, draw, namesPixel, none, requireMetal, useDir, useGpu } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const DRAWS = [drawing(bedInPond('still'), 'still'), drawing(bedInPond('waves'), 'waves')];

describe(`${AC[2]} the edge of a bed narrower than its pond`, () => {
  it(`${AC[2]} each pixel along the bed's edge lies between the water's color over the bed and beside it, on still water and on waves`, () => {
    requireMetal();
    const [still, waves] = draw(gpu(), dir(), SIZE, DRAWS);
    none([...strayBedEdge(still!, 'still'), ...strayBedEdge(waves!, 'waves')], 'the bed in the pond');
  });

  it(`${AC[2]} a planted shader that reads the resolved copy fails and names a pixel, on still water and on waves`, () => {
    requireMetal();
    const [still, waves] = draw(gpu(), dir(), SIZE, DRAWS, 'water_reads_resolved_bed');
    namesPixel(strayBedEdge(still!, 'still'), 'the planted shader on still water');
    namesPixel(strayBedEdge(waves!, 'waves'), 'the planted shader on waves');
  });
});
