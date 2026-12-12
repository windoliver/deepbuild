import { describe, it } from 'vitest';
import { failsNaming, none, useDir, useShow } from '../433/helpers.ts';
import { useGpu } from '../1634/helpers.ts';
import {
  AC, EXPLICIT, FAR, SLOW, TWINS, exposureProblems, freshDir, lampsOf, onReferenceMac, packUnderTest, readReceivers, recordRanges,
  refusedAtInstall, showDocs, type Twin,
} from './helpers.ts';

const show = useShow();
const gpu = useGpu();
const dir = useDir();

function drawExplicit(twin?: Twin): string[] | undefined {
  const next = packUnderTest();
  const r = showDocs(show(), freshDir(dir(), twin ? 'twin' : 'show'), [next], [{ title: 'The explicit 6 m PointLight and SpotLight', pack: next, words: EXPLICIT }], twin);
  if (twin && refusedAtInstall(show(), dir(), next, r.row, twin)) return undefined;
  recordRanges(`${AC[2]} ${twin ?? `unreal@${next.version}`}`, r.replies[0]!, EXPLICIT);
  const lamps = lampsOf(r.replies[0]!, EXPLICIT);
  onReferenceMac();
  return exposureProblems(readReceivers(gpu(), dir(), lamps));
}

describe(`${AC[2]} an explicit 6 m light ends at 6 m whatever the exposure`, () => {
  it(`${AC[2]} at EV100 5.76 and 6.76 the explicit 6 m PointLight and SpotLight each read zero on a white receiver at 6 m and a positive direct contribution on axis at 3 m, with no ambient light`, () => {
    none(drawExplicit()!, 'the explicit 6 m lights at two exposures one stop apart');
  }, SLOW);

  for (const twin of TWINS) {
    it(`${AC[2]} the planted ${twin} lights the receivers at 6 m and fails, naming each light at 6 m, or is refused at the pack check`, () => {
      const failures = drawExplicit(twin);
      if (failures) failsNaming(failures, EXPLICIT.map((w) => `${w.id} at ${FAR} m`), `the planted ${twin}`);
    }, SLOW);
  }
});
