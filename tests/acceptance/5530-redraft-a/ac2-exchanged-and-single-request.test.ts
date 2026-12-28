import { describe, it } from 'vitest';
import {
  AC, drawAll, none, repeatFailures, reportFailures, requireMetal, shadowFailures, silentFailures, sunA, sunB, useDir, useGpu,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();

describe(`${AC[2]} the shadow follows the illuminances and the request, and the notice comes once`, () => {
  it(`${AC[2]} with the illuminances exchanged, A at 400 lx and B at 100 lx in both item orders, A's shadow lies away from A without A's light and with A's edge, frame 0 names sun_b alone, and frames 1 and 2 of the unchanged view repeat no lights_over_budget`, () => {
    requireMetal();
    const drawn = drawAll(bin(), dir(), [
      { name: 'exchanged-a-first', suns: [sunA(400), sunB(100)] },
      { name: 'exchanged-b-first', suns: [sunB(100), sunA(400)] },
    ]);
    none(drawn.flatMap((d) => [...reportFailures(d, 'sun_b'), ...repeatFailures(d), ...shadowFailures(d, 'sun_a')]), 'sun_a owns the shadow, sun_b is named once');
  }, 3_600_000);

  it(`${AC[2]} with only B requesting a shadow and A first, A at 400 lx and B at 100 lx, B's shadow lies away from B without B's light and with B's edge, and no frame reports a light or a shadow dropped`, () => {
    requireMetal();
    const [drawn] = drawAll(bin(), dir(), [{ name: 'only-b-requests', suns: [sunA(400, false), sunB(100)] }]);
    none([...silentFailures(drawn!), ...shadowFailures(drawn!, 'sun_b')], 'sun_b casts its shadow and nothing is reported dropped');
  }, 3_600_000);
});
