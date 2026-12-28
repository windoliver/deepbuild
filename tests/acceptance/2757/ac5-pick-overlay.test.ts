import { describe, it } from 'vitest';
import { FOV, HD, LABEL, MAPPING, PICKED, drawing, grid, labelledGrid } from './fixtures.ts';
import { AC, arr, failsNaming, frameOf, linearPlane, none, obj, pickAt, requireMetal, runGpu, shown, useBin, useDir } from './helpers.ts';
import { glowsIn, pixelAt, type Pair } from './lens.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const AT = pixelAt(MAPPING, FOV, HD, PICKED.off, PICKED.spoke);
interface Read { pick: string | null; centroid: Pair; label: Pair }
function read(planted?: 'lens_overlay_by_flat_view'): Read {
  requireMetal();
  const out = dir();
  const [bare, labelled] = runGpu(gpu(), out, [
    drawing(out, grid({ mapping: MAPPING }), { clicks: [{ frame: 0, at: AT }] }), drawing(out, labelledGrid({ mapping: MAPPING }), { targets: ['final'], overlays: true }),
  ], planted);
  const away = (g: { centre: Pair }): number => Math.hypot(g.centre[0] - AT[0], g.centre[1] - AT[1]);
  const [point] = glowsIn(linearPlane(out, bare!, HD, 'the grid')).sort((a, b) => away(a) - away(b));
  if (!point) throw Error('the grid shows no point');
  const rows = arr(frameOf(labelled!, 'the labelled grid')['overlays'], 'the frame\'s overlays').map((o, i) => obj(o, `overlays[${i}]`));
  const at = rows.find((o) => o['id'] === LABEL)?.['at'];
  if (!Array.isArray(at)) throw Error(`the frame places no overlay ${LABEL}: ${shown(rows)}`);
  return { pick: pickAt(bare!, 'the grid'), centroid: point.centre, label: [Number(at[0]), Number(at[1])] };
}
const offCentroid = ({ label, centroid }: Read): number => Math.hypot(label[0] - centroid[0], label[1] - centroid[1]);
const strayLabel = (r: Read): string[] => (offCentroid(r) <= 1 ? [] : [`the overlay ${LABEL} sits ${offCentroid(r).toFixed(1)} px from the centroid of ${PICKED.id}, the point it's anchored to`]);

describe(`${AC[5]} a pick and an overlay at a point 30° off the axis`, () => {
  it(`${AC[5]} a pick where the point draws returns its ID, and the overlay anchored to it sits within 1 px of its centroid`, () => {
    const r = read();
    none([...(r.pick === PICKED.id ? [] : [`a pick at ${AT.map((v) => v.toFixed(1)).join(', ')} returns ${r.pick}, not ${PICKED.id}`]), ...strayLabel(r)], 'the pick and the overlay');
  });

  it(`${AC[5]} a planted overlay placed by the flat view sits 78.7 px away and fails, naming the overlay`, () => {
    const r = read('lens_overlay_by_flat_view');
    failsNaming(strayLabel(r), LABEL, 'an overlay placed by the flat view');
    none(Math.abs(offCentroid(r) - 78.7) <= 1 ? [] : [`it sits ${offCentroid(r).toFixed(1)} px away, not 78.7 px`], 'an overlay placed by the flat view');
  });
});
