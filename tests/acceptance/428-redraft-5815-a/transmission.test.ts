import { describe, expect, it } from 'vitest';
import {
  AC3, DARK_SKY, box, camera, failsNaming, firstFrame, inside, none, px, readIds, readLinear, readPng, requireMetal, runGpu, sessionDoc, unlit,
  useDir, useGpu, view3dCall, writeJson, type GpuPlanted, type JsonObject, type Linear,
} from './helpers.ts';
import { code, mipChainOf2x2Means, nineTapRoughRead, nineTapSpacingPx, project, roughLevel, type Pinhole, type Plane } from './reference.ts';

const bin = useGpu();
const dir = useDir();

const SLAB_CAM: Pinhole = { position: [0, 0, 1.5], target: [0, 0, 0], fov: 30, size: [480, 320] };
const PANE_CAM: Pinhole = { position: [0, 0, 1.5], target: [0, 0, 0], fov: 40, size: [512, 512] };
const PANES = [{ id: 'frost_000', roughness: 0, y: 0.15 }, { id: 'frost_030', roughness: 0.3, y: 0 }, { id: 'frost_060', roughness: 0.6, y: -0.15 }];
const BARE_Y = 0.3;
const IOR = 1.5;
const ATTENUATION = [0.5, 0.8, 1];
const glass = (extra: JsonObject): JsonObject => ({ kind: 'material@1', params: { base_color: [1, 1, 1, 1], metallic: 0, roughness: 0, transmission: 1, ior: IOR, ...extra } });

function slabsDoc(): JsonObject {
  return sessionDoc('slabs-428-redraft-a', SLAB_CAM.size, {
    cam: camera(SLAB_CAM.position, SLAB_CAM.target, SLAB_CAM.fov), sky: DARK_SKY, white: unlit([1, 1, 1]), backdrop: box([4, 4, 0.01], [0, 0, -0.505], 'white'),
    glass_2cm: glass({ absorption: { thickness: 0.02, attenuation: { color: ATTENUATION, distance: 0.02 } } }),
    glass_4cm: glass({ absorption: { thickness: 0.04, attenuation: { color: ATTENUATION, distance: 0.02 } } }),
    slab_2cm: box([0.3, 0.3, 0.02], [-0.2, 0, 0.01], 'glass_2cm'), slab_4cm: box([0.3, 0.3, 0.04], [0.2, 0, 0.02], 'glass_4cm'),
  });
}
function edgeDoc(withPanes: boolean): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: camera(PANE_CAM.position, PANE_CAM.target, PANE_CAM.fov), sky: DARK_SKY, black: unlit([0, 0, 0]), white: unlit([1, 1, 1]),
    left: box([2, 4, 0.01], [-1, 0, -0.505], 'black'), right: box([2, 4, 0.01], [1, 0, -0.505], 'white'),
  };
  if (withPanes) for (const p of PANES) { items[p.id] = glass({ roughness: p.roughness, absorption: { thickness: 0 } }); items[`pane_${p.id}`] = box([0.6, 0.12, 0.002], [0, p.y, 0], p.id); }
  return sessionDoc(withPanes ? 'panes-428-redraft-a' : 'bare-edge-428-redraft-a', PANE_CAM.size, items);
}

function edgeAlongRows(lin: Linear, cy: number, xs: [number, number]): { mid: number; width: number } {
  const profile: number[] = [];
  for (let x = xs[0]; x < xs[1]; x++) { let s = 0; for (let y = cy - 2; y <= cy + 2; y++) s += lin.at(x, y)[1]; profile.push(s / 5); }
  const white = profile.slice(-20).reduce((a, b) => a + b, 0) / 20;
  const crossing = (f: number): number => {
    for (let i = 1; i < profile.length; i++) if (profile[i - 1]! < f * white && profile[i]! >= f * white) return xs[0] + i - 0.5 + (f * white - profile[i - 1]!) / (profile[i]! - profile[i - 1]!);
    return NaN;
  };
  return { mid: crossing(0.5), width: crossing(0.9) - crossing(0.1) };
}

function slabsAndPanesFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const tag = `${AC3}${planted ? ` (--planted ${planted})` : ''}`;
  const docs = [slabsDoc(), edgeDoc(true), edgeDoc(false)];
  const sizes = [SLAB_CAM.size, PANE_CAM.size, PANE_CAM.size];
  const [slabs, panes, bare] = runGpu(bin(), out, docs.map((d, i) => view3dCall(writeJson(out, `doc-${i}`, d), sizes[i]!)), planted).map((r, i) => firstFrame(r, `doc ${i}`));
  const failures: string[] = [];

  const sl = readLinear(out, slabs!.linear, SLAB_CAM.size, 'the slabs');
  const sid = readIds(out, slabs!, 'the slabs: ids');
  const thin = inside(sid, 'slab_2cm', 3);
  const thick = inside(sid, 'slab_4cm', 3);
  expect(thin.length, 'the 2 cm slab shows 3 px inside its edges').toBeGreaterThan(1000);
  expect(thick.length, 'the 4 cm slab shows 3 px inside its edges').toBeGreaterThan(1000);
  const thinMean = [0, 1, 2].map((c) => thin.reduce((a, [x, y]) => a + sl.at(x, y)[c]!, 0) / thin.length);
  let slabOff = 0; let slabWorst = '';
  for (const [x, y] of thick) for (let c = 0; c < 3; c++) {
    const ratio = sl.at(x, y)[c]! / thinMean[c]!;
    const off = Math.abs(ratio / ATTENUATION[c]! - 1);
    if (off > slabOff) { slabOff = off; slabWorst = `(${x}, ${y}) channel ${c}: ${ratio.toFixed(4)}, want ${ATTENUATION[c]}`; }
  }
  console.log(`${tag}: the 2 cm slab reads ${thinMean.map((v) => v.toFixed(4)).join(', ')}; 4 cm ÷ 2 cm worst ${(slabOff * 100).toFixed(2)}% off at ${slabWorst}`);
  if (!(slabOff <= 0.01)) failures.push(`glass_4cm: its pixels aren't [0.5, 0.8, 1] times glass_2cm's within 1%: ${(slabOff * 100).toFixed(2)}% off at ${slabWorst}`);

  const [W, H] = PANE_CAM.size;
  const pl = readLinear(out, panes!.linear, PANE_CAM.size, 'the panes');
  const pf = readPng(out, panes!.final, 'the panes: final');
  const pid = readIds(out, panes!, 'the panes: ids');
  const bl = readLinear(out, bare!.linear, PANE_CAM.size, 'the bare edge');
  const copy: Plane = { width: W, height: H, data: new Float64Array(W * H * 3) };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) copy.data.set(bl.at(x, y), (y * W + x) * 3);
  const chain = mipChainOf2x2Means(copy);
  const span: [number, number] = [W / 2 - 120, W / 2 + 120];
  const bareEdge = edgeAlongRows(pl, Math.floor(project(PANE_CAM, [0, BARE_Y, 0])[1]), span);
  const edges = PANES.map((pane) => {
    const edge = edgeAlongRows(pl, Math.floor(project(PANE_CAM, [0, pane.y, 0])[1]), span);
    const pixels = inside(pid, `pane_${pane.id}`, 3);
    const far = pixels.filter(([x]) => x > W / 2 + 100);
    expect(far.length, `${pane.id}: pixels on its white side, far from the edge`).toBeGreaterThan(100);
    const transmittance = [0, 1, 2].map((c) => far.reduce((a, [x, y]) => a + pl.at(x, y)[c]!, 0) / far.reduce((a, [x, y]) => a + bl.at(x, y)[c]!, 0));
    const level = roughLevel(PANE_CAM.size, pane.roughness, IOR);
    let worst = 0; let at = '';
    for (const [x, y] of pixels) {
      const ref = nineTapRoughRead(chain, (x + 0.5) / W, (y + 0.5) / H, level);
      const drawn = px(pf, x, y);
      for (let c = 0; c < 3; c++) {
        const want = code(transmittance[c]! * ref[c]!);
        const d = Math.abs(drawn[c]! - want);
        if (d > worst) { worst = d; at = `(${x}, ${y}) channel ${c}: drawn ${drawn[c]}, reference ${want}`; }
      }
    }
    const blur = `L ${level.toFixed(2)}: nine taps ${nineTapSpacingPx(level).toFixed(2)} px apart, each at level ${Math.max(level - 2, 0).toFixed(2)}`;
    console.log(`${tag}: ${pane.id}: edge at ${edge.mid.toFixed(2)} px, 10–90% over ${edge.width.toFixed(2)} px (bare: ${bareEdge.mid.toFixed(2)}, ${bareEdge.width.toFixed(2)}); transmittance ${transmittance.map((v) => v.toFixed(4)).join(', ')}; worst ${worst} code values off the nine-tap reference (${blur}) over ${pixels.length} px`);
    if (worst > 2) failures.push(`${pane.id}: off the CPU reference of the nine-tap mip blur (${blur}) by ${worst} code values at ${at}`);
    return edge;
  });
  if (!(Math.abs(edges[0]!.mid - bareEdge.mid) <= 1)) failures.push(`frost_000: its edge at ${edges[0]!.mid.toFixed(2)} px isn't within 1 px of the edge with no pane at ${bareEdge.mid.toFixed(2)} px`);
  if (!(edges[1]!.width > edges[0]!.width)) failures.push(`frost_030: its edge (${edges[1]!.width.toFixed(2)} px) isn't wider than frost_000's (${edges[0]!.width.toFixed(2)} px)`);
  if (!(edges[2]!.width > edges[1]!.width)) failures.push(`frost_060: its edge (${edges[2]!.width.toFixed(2)} px) isn't wider than frost_030's (${edges[1]!.width.toFixed(2)} px)`);
  return failures;
}

describe(`${AC3} thickness and roughness through transmission`, () => {
  it(`${AC3} the 4 cm slab reads [0.5, 0.8, 1] times the 2 cm slab within 1%; panes of roughness 0, 0.3 and 0.6 widen a black-to-white edge in that order, the roughness 0 edge within 1 px of the edge with no pane, each pane within 2 code values of the CPU reference of the nine-tap mip blur`, () => {
    requireMetal();
    none(slabsAndPanesFailures(), 'the slabs and the panes');
  }, 3_600_000);

  it(`${AC3} a planted model that ignores thickness fails naming glass_4cm, and one that ignores roughness fails naming frost_030 and frost_060`, () => {
    requireMetal();
    failsNaming(slabsAndPanesFailures('absorption_ignores_thickness'), ['glass_4cm'], '--planted absorption_ignores_thickness');
    failsNaming(slabsAndPanesFailures('transmission_ignores_roughness'), ['frost_030', 'frost_060'], '--planted transmission_ignores_roughness');
  }, 3_600_000);
});
