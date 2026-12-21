import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { none, useBuild, useFolders } from '../../1938/helpers.ts';
import { CLOTH_CLIP, CLOTH_FRAMES, CLOTH_RATE, clothBake, clothDocument, keepInStore, sequenceGlb } from './fixtures.ts';
import { AC, TIMEOUT, brief, exportCall, importedAt, presentCall, presented, presentedThenMorphTargetProfile, run, scenarioOf, writtenGlb, type JsonObject, type Planted } from './helpers.ts';
import { clothFailures } from './judges.ts';

const bin = useBuild();
const folder = useFolders();
const LIMIT_M = 0.001;
const ON_FRAMES = [1, 7, 18, 23, 40, 45, 62, 71, 88, 97, 110, 119];
const BETWEEN_FRAMES = [12.5, 30.25, 53.75, 67.5, 81.3, 94.5, 103.25, 115.5];
const SAMPLED = [...ON_FRAMES, ...BETWEEN_FRAMES];
const seconds = (frame: number): number => frame / CLOTH_RATE;

async function replayed(planted?: Planted): Promise<string[]> {
  const evidence = folder();
  const bake = clothBake();
  const file = join(evidence, 'cloth.played.glb');
  const document = clothDocument(keepInStore(evidence, sequenceGlb(bake)));
  const profile = presentedThenMorphTargetProfile(bin(), evidence, document, 'the cloth');
  const clips: JsonObject = { [CLOTH_CLIP]: { span: [0, CLOTH_FRAMES / CLOTH_RATE], sample: [CLOTH_RATE, 1] } };
  const calls = [presentCall(document), exportCall(join(evidence, 'cloth.glb'), { clips, outputs: { played: { profile, file } } })];
  const [shown, exported] = run(bin(), scenarioOf(evidence, calls, planted ? { planted } : {}));
  presented(shown, 'the cloth');
  if (planted && exported!['outcome'] === 'failed') return (Array.isArray(exported!['issues']) ? exported!['issues'] : []).map((i) => brief(i));
  return clothFailures(await importedAt(writtenGlb(exported, 'played', file), [0, ...SAMPLED.map(seconds)], CLOTH_RATE), SAMPLED, bake, LIMIT_M);
}

describe(`${AC[14]} a cloth bake exported as a mesh sequence`, () => {
  it(`${AC[14]} its ${CLOTH_FRAMES} frames replay every vertex within 1 mm of the source at ${SAMPLED.length} sampled times after import, ${ON_FRAMES.length} on stored frames and ${BETWEEN_FRAMES.length} between them`, async () => {
    none(await replayed(), 'the imported cloth against its bake');
  }, TIMEOUT);

  it(`${AC[14]} planted sequence_drops_every_other_frame, which writes frames 0, 2, 4 and so on alone, fails the same check, naming the frames it dropped`, async () => {
    const failures = await replayed('sequence_drops_every_other_frame');
    const named = [...new Set(failures.flatMap((f) => [...f.matchAll(/\bframe (\d+)\b/g)].map((m) => Number(m[1]))))].sort((a, b) => a - b);
    expect(named.length, `the check names a dropped frame:\n  ${failures.join('\n  ')}`).toBeGreaterThan(0);
    expect(named.filter((frame) => frame % 2 === 0), `and no frame it kept:\n  ${failures.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);
});
