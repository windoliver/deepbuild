import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, none, useBuild, useFolders } from '../../1938/helpers.ts';
import { animationsOf, nodesOf, tracksOf, trs, worldAt, worstDifference, type M4 } from '../../434/motion/helpers.ts';
import {
  AC, CHEST_TEXTURES, CLIP, CLIP_SPAN_S, HINGE, LID_OPEN_DEG, SAMPLE_RATE, STAGE, brief, chestDocument, exportDocument, failsNaming, nodeNamed, receiptOf,
  reimport, subtreeOf, writtenBytes, type Planted,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();

function exportLidClip(planted?: Planted) {
  const store = folder();
  const usdz = join(store, STAGE.usdz);
  const gltf = {
    textures: CHEST_TEXTURES,
    clips: { [CLIP]: { channel: 'lid_hinge', span: [0, CLIP_SPAN_S], sample: [SAMPLE_RATE, 1] } },
    outputs: { ar: { profile: 'usdz', file: usdz } },
  };
  return { e: exportDocument(show(), store, chestDocument(store), gltf, planted), usdz };
}

function documentLidAt(t: number): M4 {
  const turn = ((LID_OPEN_DEG * Math.min(Math.max(t, 0), CLIP_SPAN_S)) / CLIP_SPAN_S) * (Math.PI / 180);
  return trs(HINGE, [Math.sin(turn / 2), 0, 0, Math.cos(turn / 2)], [1, 1, 1]);
}

describe(`${AC[16]} the chest's lid clip exports as time samples at the stage's rate`, () => {
  it(`${AC[16]} the 2 s lid clip re-imports from the usdz at a stage rate of 60 time codes a second, its 121 samples 1/60 s apart, and the lid's world transform matches the document's within 1e-5 at every sample`, () => {
    const { e, usdz } = exportLidClip();
    receiptOf(e, 'the chest with its lid clip');
    const { glb, report } = reimport(writtenBytes(usdz), STAGE.usdz);
    const failures: string[] = [];
    if (report['time_codes_per_second'] !== SAMPLE_RATE) failures.push(`the stage declares ${brief(report['time_codes_per_second'])} time codes a second, where the clip's samples are written ${SAMPLE_RATE} a second`);
    const lids = nodeNamed(glb, 'lid');
    expect(lids.length, 'the re-import holds a node named lid, the item\'s ID').toBeGreaterThan(0);
    const animation = animationsOf(glb)[0];
    expect(animation, 'the re-import holds the clip as an animation').toBeDefined();
    const lid = subtreeOf(glb, lids[0]!);
    const drawn = lid.find((n) => nodesOf(glb)[n]!['mesh'] !== undefined) ?? lids[0]!;
    const tracks = lid.flatMap((n) => Object.values(tracksOf(glb, animation!, n)));
    expect(tracks.length, 'the lid is animated').toBeGreaterThan(0);
    const times = tracks[0]!.input;
    const count = CLIP_SPAN_S * SAMPLE_RATE + 1;
    if (times.length !== count) failures.push(`the lid has ${times.length} samples, not ${count}, the last at ${times[times.length - 1]} s`);
    times.forEach((t, k) => {
      if (!(Math.abs(t - k / SAMPLE_RATE) <= 1e-6)) failures.push(`sample ${k} plays at ${t} s, not ${k}/${SAMPLE_RATE} s`);
      const d = worstDifference(worldAt(glb, drawn, animation, t), documentLidAt(t));
      if (!(d <= 1e-5)) failures.push(`at ${t} s the lid's world transform differs from the document's by ${d}`);
    });
    none(failures.slice(0, 40), `${AC[16]}: the lid clip`);
  }, TIMEOUT);

  it(`${AC[16]} a planted writer that declares 24 time codes a second over samples written 60 a second plays the clip 2.5 times slow and fails, naming the clip`, () => {
    failsNaming(exportLidClip('usd_rate_24').e, 'the chest under usd_rate_24', [CLIP]);
  }, TIMEOUT);
});
