import { describe, expect, it } from 'vitest';
import { AC, OCCT, TIMEOUT, USD, hubOf, proof } from './helpers.ts';
import { USD_BREP_FIXTURES, boundFailures, fixtureRuns, installReal, onReferenceMac } from './real.ts';

describe(`${AC[2]} usd-brep's own .brep fixtures tessellate within the error and the volume bound with each tool on macOS, compared by these measures, never by bytes`, () => {
  for (const tool of [OCCT, USD]) {
    it(`${AC[2]} on macOS, the box, the plate with a hole and the cylinder, sphere and torus seams through ${tool} are within their error and volume bound`, async () => {
      onReferenceMac();
      const w = await hubOf(`real-mac-${tool}`);
      await installReal(w, tool);
      const runs = await fixtureRuns(w, tool, USD_BREP_FIXTURES);
      proof(`ac2-mac-${tool}.json`, runs);
      expect(runs.flatMap(({ name, m }) => boundFailures(m, `${name} through ${tool}`))).toEqual([]);
    }, TIMEOUT);
  }
});
