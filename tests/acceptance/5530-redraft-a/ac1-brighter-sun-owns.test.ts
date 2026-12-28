import { describe, it } from 'vitest';
import { AC, drawAll, none, reportFailures, requireMetal, shadowFailures, sunA, sunB, useDir, useGpu } from './helpers.ts';

const bin = useGpu();
const dir = useDir();

describe(`${AC[1]} two shadowed suns on opposite sides of a post: the brighter owns the one shadow`, () => {
  it(`${AC[1]} with A at 100 lx and B at 400 lx, A first and then B first, B's shadow lies away from B without B's light and with B's edge, lights_over_budget names sun_a alone, and both suns light the unoccluded plane`, () => {
    requireMetal();
    const drawn = drawAll(bin(), dir(), [
      { name: 'a-first', suns: [sunA(100), sunB(400)] },
      { name: 'b-first', suns: [sunB(400), sunA(100)] },
    ]);
    none(drawn.flatMap((d) => [...reportFailures(d, 'sun_a'), ...shadowFailures(d, 'sun_b')]), 'sun_b owns the shadow and sun_a alone is reported');
  }, 3_600_000);
});
