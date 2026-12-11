import { describe, it } from 'vitest';
import { none, useDir, useGpu } from '../../423/helpers.ts';
import { bonesGlb, fourInfluencesGlb, sixInfluencesGlb } from './fixtures.ts';
import { AC, TIMEOUT, admitted, probeEach, putFile, refusedByLimit } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[3]} an asset with more than 4 influences or 256 bones is refused naming the count`, () => {
  it(`${AC[3]} a vertex with 6 nonzero influences across JOINTS_0 and JOINTS_1 is refused skin_influences naming 6, and a vertex with 4 imports`, () => {
    const [six, four] = probeEach(gpu(), dir(), [putFile(dir(), sixInfluencesGlb()), putFile(dir(), fourInfluencesGlb())]);
    none([...refusedByLimit(six!, 'skin_influences', 6, 'the skin with a six-influence vertex'), ...admitted(four!, 'the skin with a four-influence vertex')], 'the influence limit');
  }, TIMEOUT);

  it(`${AC[3]} a skin of 300 joints is refused skin_bones naming 300, and a skin of 256 joints imports`, () => {
    const [many, most] = probeEach(gpu(), dir(), [putFile(dir(), bonesGlb(300)), putFile(dir(), bonesGlb(256))]);
    none([...refusedByLimit(many!, 'skin_bones', 300, 'the 300-joint skin'), ...admitted(most!, 'the 256-joint skin')], 'the bone limit');
  }, TIMEOUT);
});
