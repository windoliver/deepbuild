import { describe, expect, it } from 'vitest';
import { DARK_SKY, TIMEOUT, none, sessionDoc, useDir, useGpu, type JsonObject } from '../1634/helpers.ts';
import { TWO_CUTOFFS, keptShare, twoCutoffs } from '../3257/chains.ts';
import { cutout, onReferenceMac, square, writeMap } from '../3257/helpers.ts';
import {
  AC, FRAME, OPAQUE, SHARE, countOf, draw, fenceCounts, headOn, ktx2BoxFence, ktx2Level, lookAt, off, onlyFrame, pixelAt, points, sharesOver,
  useBase, viewCall, writeAsset, type View,
} from './helpers.ts';

const bin = useGpu();
const base = useBase();
const dir = useDir();
const BY_HAND = [{ px: 128, level: 1, kept: 7 / 16 }, { px: 64, level: 2, kept: 0 }, { px: 32, level: 3, kept: 0 }];
const VIEWS: View[] = BY_HAND.map(({ px }) => ({ name: `the KTX2 fence at ${px} px`, pose: headOn(px) }));
const CUTOFFS = [0.5, 0.3] as const;

describe(`${AC[6]} a map that brings its own chain is tested the same way`, () => {
  it(`${AC[6]} a KTX2 fence with its own full box chain keeps 23.4% within 5 points at 128, 64 and 32 px, where one fixed cutoff keeps 43.75% and then none`, async () => {
    onReferenceMac();
    const { bytes, chain } = await ktx2BoxFence();
    const faults: string[] = [];
    for (const [l, level] of chain.entries()) {
      const got = await ktx2Level(bytes, l, level.w, level.h);
      let worst = 0;
      for (let i = 3; i < got.px.length; i += 4) worst = Math.max(worst, Math.abs(got.px[i]! - level.px[i]!));
      if (worst > 1) faults.push(`level ${l} of the KTX2 stores alphas up to ${worst} codes from the box chain's`);
      const hand = BY_HAND.find((h) => h.level === l);
      if (hand && keptShare(got, 0.5) !== hand.kept) faults.push(`level ${l} of the KTX2 keeps ${points(keptShare(got, 0.5))} at cutoff 0.5, not ${points(hand.kept)} as worked by hand`);
    }
    none(faults, 'the KTX2 fixture is the fence\'s full box chain');
    const map = writeAsset(dir(), 'fence.ktx2', bytes);
    const opaque = fenceCounts(bin(), dir(), null, VIEWS);
    const before = sharesOver(base(), dir(), map, VIEWS, opaque);
    console.log(`${AC[6]}: the merge base draws the KTX2 fence at ${BY_HAND.map((h, i) => `${h.px} px ${points(before[i]!)}`).join(', ')}`);
    expect(BY_HAND.filter((h, i) => off(before[i]!, h.kept, 0.05)).map((h) => `${h.px} px`), 'the merge base draws the file\'s own chain at its one fixed cutoff, as worked by hand').toEqual([]);
    const after = sharesOver(bin(), dir(), map, VIEWS, opaque);
    console.log(`${AC[6]}: this checkout draws it at ${BY_HAND.map((h, i) => `${h.px} px ${points(after[i]!)}`).join(', ')}`);
    none(BY_HAND.flatMap((h, i) => (off(after[i]!, SHARE, 0.05) ? [`at ${h.px} px the KTX2 fence keeps ${points(after[i]!)}, not ${points(SHARE)} within 5 points`] : [])), 'the KTX2 fence');
  }, TIMEOUT);

  it(`${AC[6]} one image at cutoffs 0.5 and 0.3 keeps each its own share within 5 points at 90 px`, () => {
    onReferenceMac();
    const out = dir();
    const image = writeMap(out, 'image', twoCutoffs());
    const dx = 64 * pixelAt(90);
    const doc = (mats: [JsonObject, JsonObject]): JsonObject => sessionDoc('two-cutoffs', FRAME, 'work_product', {
      cam: lookAt(headOn(90)), sky: DARK_SKY, mat_5: mats[0], mat_3: mats[1], at_5: square('mat_5', -dx), at_3: square('mat_3', dx),
    });
    const [masked, opaque] = draw(bin(), out, [
      viewCall(out, 'two-cutoffs', doc([cutout(image.sha, 0.5), cutout(image.sha, 0.3)]), [image], ['ids']),
      viewCall(out, 'two-opaque', doc([OPAQUE, OPAQUE]), [], ['ids']),
    ]).map((r, i) => onlyFrame(out, r, FRAME, i ? 'the two opaque squares' : 'the two squares'));
    const drawn = CUTOFFS.map((c) => {
      const id = c === 0.5 ? 'at_5' : 'at_3';
      return { c, share: countOf(masked!, id, `the square at cutoff ${c}`) / countOf(opaque!, id, `the opaque square in its place`) };
    });
    console.log(`${AC[6]}: at 90 px ${drawn.map((d) => `cutoff ${d.c} ${points(d.share)}`).join(', ')}`);
    none(drawn.flatMap((d) => (off(d.share, TWO_CUTOFFS[d.c], 0.05) ? [`the square at cutoff ${d.c} keeps ${points(d.share)} at 90 px, not its own ${points(TWO_CUTOFFS[d.c])} within 5 points`] : [])), 'one image at two cutoffs');
  }, TIMEOUT);
});
