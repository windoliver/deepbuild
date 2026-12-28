import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { useBuild, useFolders } from '../../1938/helpers.ts';
import { CAMERA, material, sceneOf } from '../../434/export/helpers.ts';
import { FRAMES, RATE, SAMPLED_FRAMES, VERTICES, clothSequenceGlb, clothSourceAt, sampledTimes } from './cloth.ts';
import {
  AC, MADE_HERE, TIMEOUT, exportCall, exportedReplies, importedSamples, issuesText, nearestErrors, profileOutput, putInStore,
  type ImportedSample, type JsonObject, type Planted,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const MM = 0.001;

function clothDocument(sha: string): JsonObject {
  return sceneOf('cloth-436', {
    cam: CAMERA,
    sheet: material({ base_color: [0.7, 0.2, 0.2, 1], roughness: 0.7 }),
    cloth: { kind: 'mesh.sequence@1', params: { asset: sha, frame_rate: RATE, start: 0, interpolate: 'linear' }, material: 'sheet' },
  }, { assets: { cloth: { sha256: sha, kind: 'mesh', license: MADE_HERE } } });
}

interface Exported { reply: JsonObject; file: string }
function exportCloth(planted?: Planted): Exported {
  const evidence = folder();
  const scratch = folder();
  const sha = putInStore(evidence, clothSequenceGlb());
  const file = join(scratch, 'cloth-blender.glb');
  const [reply] = exportedReplies(show(), evidence, clothDocument(sha), [exportCall(join(scratch, 'cloth.glb'), {
    clips: { wave: { span: [0, FRAMES / RATE], sample: [RATE, 1], loop: false } },
    outputs: { cloth: { profile: 'blender', file } },
  })], planted);
  return { reply: reply!, file };
}

interface SampleError { frame: number; t: number; error: number; why: string }
function clothErrors(samples: ImportedSample[]): SampleError[] {
  return samples.map((s, k) => {
    const frame = SAMPLED_FRAMES[k]!;
    const cloths = s.objects.filter((o) => o.points.length === VERTICES);
    if (cloths.length !== 1) return { frame, t: s.t, error: Infinity, why: `the import holds ${cloths.length} meshes of ${VERTICES} vertices (${s.objects.map((o) => `${o.name}: ${o.points.length}`).join(', ')}), not one cloth` };
    const { worst, claimed } = nearestErrors(cloths[0]!.points, clothSourceAt(s.t));
    if (claimed !== VERTICES) return { frame, t: s.t, error: Infinity, why: `the imported vertices land on ${claimed} of the source's ${VERTICES} vertices` };
    return { frame, t: s.t, error: worst, why: `the farthest vertex is ${(worst * 1000).toFixed(3)} mm from the source` };
  });
}
const firstOff = (errors: SampleError[]): SampleError | undefined => errors.find((e) => !(e.error <= MM));
const said = (e: SampleError | undefined): string => (e ? `frame ${e.frame} (t = ${e.t.toFixed(6)} s): ${e.why}` : 'no sampled time is off the source');

describe(`${AC[14]} a 120-frame cloth bake exported as a sequence replays every vertex within 1 mm after import`, () => {
  it(`${AC[14]} the cloth sequence exported through the blender profile, imported headless by Blender through the private runner, puts every vertex within 1 mm of the source at 20 sampled times`, async () => {
    const { reply, file } = exportCloth();
    profileOutput(reply, 'cloth', 'blender', file);
    const errors = clothErrors(await importedSamples(file, sampledTimes(), RATE));
    expect(errors.length, 'Blender sampled the import at 20 times').toBe(20);
    expect(firstOff(errors), `every sampled time replays within 1 mm: ${said(firstOff(errors))}`).toBeUndefined();
  }, TIMEOUT);

  it(`${AC[14]} a planted export that drops every other frame fails, naming the frame`, async () => {
    const { reply, file } = exportCloth('sequence_drops_odd_frames');
    if (reply['outcome'] === 'failed') {
      expect(issuesText(reply), `the planted export's failure names a dropped frame: ${issuesText(reply).slice(0, 2000)}`).toMatch(/frame\D{0,4}\d*[13579]\b/);
      return;
    }
    profileOutput(reply, 'cloth', 'blender', file);
    const off = firstOff(clothErrors(await importedSamples(file, sampledTimes(), RATE)));
    expect(off?.frame, `the replay fails first at frame 7, the first dropped frame sampled: ${said(off)}`).toBe(7);
    expect(off!.error > MM, `frame 7 is off by more than 1 mm: ${said(off)}`).toBe(true);
  }, TIMEOUT);
});
