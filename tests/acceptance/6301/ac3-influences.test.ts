import { describe, it } from 'vitest';
import { TIMEOUT, none, useBin, useDir, type JsonObject } from '../526/gpu/helpers.ts';
import { admitted, probeEach, putFile } from '../526/import/helpers.ts';
import { AC } from './criteria.ts';
import { fiveNamedAcrossSets, fiveNamedInOneSet, post } from './fixtures.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();

const influencesOf = (entry: JsonObject): number | undefined => (entry as { probe?: { mesh?: { max_influences?: number } } }).probe?.mesh?.max_influences;

describe(`${AC[3]} a vertex that names five joints with one of them twice`, () => {
  it(`${AC[3]} the probe imports a post whose vertices fill five slots with four joints, the repeat in JOINTS_1 or in JOINTS_0, and counts four influences`, () => {
    const posts = [['the post with its repeat in JOINTS_1', fiveNamedAcrossSets], ['the post with its repeat in JOINTS_0', fiveNamedInOneSet]] as const;
    const entries = probeEach(gpu(), dir(), posts.map(([, rows]) => putFile(dir(), post(rows))));
    none(posts.flatMap(([what], i) => {
      const refused = admitted(entries[i]!, what);
      const counted = influencesOf(entries[i]!);
      return refused.length > 0 || counted === 4 ? refused : [`${what}: the probe counts ${counted} influences, not 4`];
    }), 'five slots that name four joints');
  }, TIMEOUT);
});
