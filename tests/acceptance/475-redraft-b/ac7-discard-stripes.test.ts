import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, arr, expectLight, failsNaming, fmt, frameAt, framesOf, isObject, linearRed, look, none, obj, patchMean, requireMetal, runWithRays, shown,
  useDir, useGpu, type JsonObject, type Plane, type Planted,
} from '../475/helpers.ts';
import { pixelOf, type OrthoView } from '../475/reference.ts';
import { STRIPED, stripedPlates, type Scene } from './scenes.ts';

const gpu = useGpu();
const dir = useDir();
const WIDTH_TOLERANCE = 0.005;

function viewCall(scene: Scene, view: OrthoView, rays?: 'off'): JsonObject {
  return { call: 'view3d', doc: scene.doc, assets: scene.assets, look: look(), size: view.size, class: 'export', frames: 1, capture: [0], targets: ['linear'], receipt: true, ...(rays ? { rays } : {}) };
}

function linearOf(out: string, reply: JsonObject, view: OrthoView, what: string): Plane {
  return linearRed(out, frameAt(framesOf(reply, what), 0, what), view.size, what);
}

function fullSun(plane: Plane, view: OrthoView, dx = 0): number {
  const reads = STRIPED.openSun.map(([x, y]) => { const [px, py] = pixelOf(view, x + dx, y); return patchMean(plane, px, py, 1); });
  return reads.reduce((s, r) => s + r, 0) / reads.length;
}

function darkRuns(plane: Plane, view: OrthoView, y: number, half: number): [number, number][] {
  const k = view.size[0] / view.width;
  const row = Math.round(pixelOf(view, 0, y)[1]);
  const xOf = (px: number): number => (px + 0.5 - view.size[0] / 2) / k + view.target[0];
  const crossings: number[] = [];
  for (let px = 0; px + 1 < view.size[0]; px++) {
    const a = plane.at(px, row) - half; const b = plane.at(px + 1, row) - half;
    if ((a < 0) !== (b < 0)) crossings.push(xOf(px) + a / (a - b) / k);
  }
  const startsDark = plane.at(0, row) < half;
  const edges = startsDark ? [xOf(0), ...crossings] : crossings;
  const runs: [number, number][] = [];
  for (let i = 0; i + 1 < edges.length; i += 2) runs.push([edges[i]!, edges[i + 1]!]);
  return runs.filter(([a, b]) => b > -0.5 && a < 0.5);
}

function drawStripes(planted?: Planted): { rays: Plane; mapped: Plane } {
  const out = dir();
  const scene = stripedPlates(out, false);
  const [on, off] = runWithRays(gpu(), out, [viewCall(scene, STRIPED.view), viewCall(scene, STRIPED.view, 'off')], planted);
  expectLight(on!, 'rays', 'the striped plate drawn with rays');
  expectLight(off!, 'without_history', 'the same frame drawn with rays off');
  return { rays: linearOf(out, on!, STRIPED.view, 'the striped plate with rays'), mapped: linearOf(out, off!, STRIPED.view, 'the striped plate with rays off') };
}

function stripeFailures({ rays, mapped }: { rays: Plane; mapped: Plane }): string[] {
  const view = STRIPED.view;
  const full = fullSun(rays, view);
  const failures: string[] = [];
  const read = (x: number, y: number): [number, number] => { const [px, py] = pixelOf(view, x, y); return [patchMean(rays, px, py, 1), patchMean(mapped, px, py, 1)]; };
  const at = (x: number, y: number): string => `x=${fmt(x)} m, y=${fmt(y)} m`;
  for (const y of STRIPED.rows) {
    for (const x of STRIPED.stripeCentres) {
      const [r, m] = read(x, y);
      if (!(r <= 0.01 * full)) failures.push(`the stripe centre at ${at(x, y)} takes direct sun with rays: ${fmt(r / full)} of the full sun, none wanted`);
      if (!(Math.abs(r - m) <= 0.01 * full)) failures.push(`the stripe centre at ${at(x, y)} reads ${fmt(r / full)} of the full sun with rays and ${fmt(m / full)} with rays off`);
    }
    for (const x of STRIPED.gapCentres) {
      const [r, m] = read(x, y);
      if (!(Math.abs(r - full) <= 0.01 * full)) failures.push(`the gap centre at ${at(x, y)} reads ${fmt(r / full)} of the full sun with rays, the full sun within 1% wanted`);
      if (!(Math.abs(r - m) <= 0.01 * full)) failures.push(`the gap centre at ${at(x, y)} reads ${fmt(r / full)} of the full sun with rays and ${fmt(m / full)} with rays off`);
    }
    const runs = darkRuns(rays, view, y, full / 2);
    if (runs.length !== STRIPED.stripeCentres.length) failures.push(`along y=${fmt(y)} m the plate's shadow with rays holds ${runs.length} stripes (${runs.map(([a, b]) => `${fmt(a)} to ${fmt(b)} m`).join(', ')}), four wanted`);
    else runs.forEach(([a, b], i) => {
      const want = STRIPED.stripeCentres[i]!;
      if (!(Math.abs((a + b) / 2 - want) <= WIDTH_TOLERANCE && Math.abs(b - a - STRIPED.stripeWidth) <= WIDTH_TOLERANCE)) {
        failures.push(`along y=${fmt(y)} m the stripe centred at x=${fmt(want)} m runs from ${fmt(a)} to ${fmt(b)} m with rays, ${fmt(STRIPED.stripeWidth)} m wide within ${WIDTH_TOLERANCE} m wanted`);
      }
    });
  }
  return failures;
}

describe(`${AC[7]} rays honor a material operator's discards`, () => {
  it(`${AC[7]} under a sun straight down with rays on, the 1 m plate 1 m up whose operator discards where fract(4 × u) < 0.5 casts four stripes 0.125 m wide, dark at their centres and full sun within 1% at the gaps' centres, matching the frame with rays off`, () => {
    requireMetal();
    none(stripeFailures(drawStripes()), 'the striped plate\'s shadow with rays');
  }, TIMEOUT);

  it(`${AC[7]} a second plate whose discard reads screen_uv keeps the sun's shadow map with rays on, and the receipt names that plate and the reason`, () => {
    requireMetal();
    const out = dir();
    const view = STRIPED.screenView;
    const scene = stripedPlates(out, true, view);
    const [on, off] = runWithRays(gpu(), out, [viewCall(scene, view), viewCall(scene, view, 'off')]);
    const receipt = obj(on!['receipt'], 'the two plates with rays: the receipt');
    const kept = arr(receipt['maps_kept'], 'the two plates with rays: receipt.maps_kept').filter(isObject);
    expect(kept.some((k) => k['light'] === 'sun' && k['item'] === 'screen_plate' && k['reason'] === 'discard_if_reads_view'), `the receipt names the sun's map kept for screen_plate, whose discard reads screen_uv: ${shown(receipt)}`).toBe(true);
    expect(kept.filter((k) => k['item'] === 'stripe_plate'), `the receipt keeps no map for stripe_plate, whose discard reads only its uv: ${shown(receipt)}`).toEqual([]);
    const rays = linearOf(out, on!, view, 'the two plates with rays');
    const mapped = linearOf(out, off!, view, 'the two plates with rays off');
    const full = fullSun(mapped, view, STRIPED.screenPlateAt[0]);
    const differ: string[] = [];
    for (const y of STRIPED.rows) for (const x of [...STRIPED.stripeCentres, ...STRIPED.gapCentres]) {
      const [px, py] = pixelOf(view, STRIPED.screenPlateAt[0] + x, y);
      const r = patchMean(rays, px, py, 1); const m = patchMean(mapped, px, py, 1);
      if (!(Math.abs(r - m) <= 0.01 * full)) differ.push(`under screen_plate at x=${fmt(x)} m, y=${fmt(y)} m from its centre the floor reads ${fmt(r / full)} of the full sun with rays and ${fmt(m / full)} with rays off`);
    }
    none(differ, 'screen_plate\'s shadow with rays on, drawn from the sun\'s map as with rays off');
  }, TIMEOUT);

  it(`${AC[7]} a planted candidate test that ignores discard_if casts a solid shadow and fails, naming the point`, () => {
    requireMetal();
    failsNaming(stripeFailures(drawStripes('candidate_ignores_discard')), ['the gap centre at x=0.0625 m, y=0 m'], 'candidate_ignores_discard');
  }, TIMEOUT);
});
