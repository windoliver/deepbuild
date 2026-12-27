import { describe, expect, it } from 'vitest';
import { LATTICE, latticeShadow } from './fixtures.ts';
import { AC, TIMEOUT, failsNaming, filesIn, finalCall, fmt, framesOf, linearOf, none, realtimeCall, runTraced, shown, tilde, useDir, useGpu, type Picture } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const MATCH_IOU = 0.99;

function holeIou(a: Picture, b: Picture): number {
  let both = 0; let either = 0;
  for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
    const [inA, inB] = [a, b].map((p) => p.at(x, y, 0) > LATTICE.litRadiance / 2);
    if (inA && inB) both++;
    if (inA || inB) either++;
  }
  return either === 0 ? 0 : both / either;
}
const holesOff = (final: Picture, realtime: Picture): string[] => {
  const iou = holeIou(final, realtime);
  return iou >= MATCH_IOU ? [] : [`the shadow of lattice: the final's lit holes overlap the real-time frame's at an IoU of ${fmt(iou)}, under ${MATCH_IOU}`];
};

describe(`${AC[5]} a caster whose operator discards, in a final`, () => {
  it(`${AC[5]} a discard_if that reads a View step is refused before any frame renders, naming the part, while the real-time frame draws it`, () => {
    const drawn = dir(); const seen = latticeShadow(drawn, 'holes on the left of the screen');
    const [realtime] = runTraced(gpu(), drawn, [realtimeCall(seen)]);
    expect(framesOf(realtime!, 'the View-step caster in real time').length, 'the real-time call draws its frame').toBe(1);
    const out = dir(); const before = filesIn(out);
    const [reply] = runTraced(gpu(), out, [finalCall(seen, { samples: 16 })]);
    expect(typeof reply!['code'], `the final is refused: ${tilde(shown(reply))}`).toBe('string');
    expect(reply!['frames'], 'the refusal holds no frame').toBeUndefined();
    expect(shown(reply, 100_000), 'the refusal names the part').toContain('lattice');
    expect(filesIn(out).filter((f) => !before.includes(f) && /\.(png|f32)$/.test(f)), 'the refused final wrote no frame').toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} the same caster without the View step casts a shadow whose holes hold final.match's IoU of 0.99 against the real-time frame, and a caster with no holes does not, naming the part`, () => {
    const out = dir(); const [holes, solid] = [latticeShadow(out, 'holes'), latticeShadow(out, 'solid')];
    const [realtime, final, shut] = runTraced(gpu(), out, [realtimeCall(holes), finalCall(holes, { samples: 64 }), finalCall(solid, { samples: 64 })])
      .map((reply, k) => linearOf(out, reply, LATTICE.size, ['the holes in real time', 'the holes\' final', 'the solid caster\'s final'][k]!));
    none(holesOff(final!, realtime!), 'the caster\'s holes');
    failsNaming(holesOff(shut!, realtime!), 'lattice', 'a caster with no holes');
  }, TIMEOUT);
});
