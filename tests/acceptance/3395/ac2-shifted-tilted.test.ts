import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, none, useDir, useGpu } from '../1634/helpers.ts';
import { fence } from '../3257/chains.ts';
import { onReferenceMac, writeMap } from '../3257/helpers.ts';
import { AC, SHARE, fenceCounts, headOn, off, points, sharesOver, tiltedBy, type Twin, type View } from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const SHIFTED: View[] = [128, 64, 32].flatMap((px) => [0.25, 0.5, -0.25, -0.5].map((q) => ({ name: `the square at ${px} px shifted ${q} px both ways`, pose: headOn(px, [q, q]) })));
const TILTED: View[] = [192, 96, 48].flatMap((px) => [45, 65].map((deg) => ({ name: `the square tilted ${deg}° at ${px} px`, pose: tiltedBy(px, deg) })));
const VIEWS = [...SHIFTED, ...TILTED];

function posedFaults(twin?: Twin): string[] {
  const map = writeMap(dir(), 'fence', fence());
  const opaque = fenceCounts(bin(), dir(), null, VIEWS);
  const shares = sharesOver(bin(), dir(), map, VIEWS, opaque, twin);
  console.log(`${AC[2]}${twin ? ` planted ${twin}` : ''}: ${VIEWS.map((v, i) => `${v.name} ${points(shares[i]!)} of ${opaque[i]} px`).join('; ')}`);
  return shares.flatMap((s, i) => (off(s, SHARE, 0.05) ? [`${VIEWS[i]!.name} keeps ${points(s)} of the ${opaque[i]} px an opaque square covers there, not ${points(SHARE)} within 5 points`] : []));
}

describe(`${AC[2]} the share holds off the texel grid and at a tilt`, () => {
  it(`${AC[2]} shifted a quarter and half a pixel at 128, 64 and 32 px and tilted 45° and 65° at 192, 96 and 48 px, the square keeps 23.4% within 5 points of what an opaque square covers`, () => {
    onReferenceMac();
    none(posedFaults(), 'the shifted and tilted squares');
  }, TIMEOUT);

  it(`${AC[2]} a planted spread whose g reads the sampled level fails at a tilt, naming it`, () => {
    onReferenceMac();
    failsNaming(posedFaults('mask_spread_by_level'), [/tilted (45|65)° at \d+ px/], 'the planted spread by level (mask_spread_by_level)');
  }, TIMEOUT);
});
