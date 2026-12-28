import { describe, expect, it } from 'vitest';
import {
  DARK_SKY, box, camera, failsNaming, firstFrame, inside, none, px, readIds, readLinear, readPng, requireMetal, runGpu, sessionDoc, unlit,
  useDir, useGpu, view3dCall, writeJson, type GpuPlanted, type JsonObject, type Linear,
} from './helpers.ts';
import { code, mips, project, roughLevel, roughRead, tapSpacing, type Pinhole, type Plane } from './reference.ts';

const ID = 'AC3 #428.1870c341';
const bin = useGpu();
const dir = useDir();

const SLAB_CAM: Pinhole = { position: [0, 0, 1.5], target: [0, 0, 0], fov: 30, size: [480, 320] };
const PANE_CAM: Pinhole = { position: [0, 0, 1.5], target: [0, 0, 0], fov: 40, size: [512, 512] };
const PANES = [{ id: 'frost_000', r: 0, y: 0.15 }, { id: 'frost_030', r: 0.3, y: 0 }, { id: 'frost_060', r: 0.6, y: -0.15 }];
const BARE_Y = 0.3;
const ATTENUATION = [0.5, 0.8, 1];
const glass = (extra: JsonObject): JsonObject => ({ kind: 'material@1', params: { base_color: [1, 1, 1, 1], metallic: 0, roughness: 0, transmission: 1, ior: 1.5, ...extra } });

function slabsDoc(): JsonObject {
  return sessionDoc('slabs-428', SLAB_CAM.size, {
    cam: camera(SLAB_CAM.position, SLAB_CAM.target, SLAB_CAM.fov), sky: DARK_SKY, white: unlit([1, 1, 1]), backdrop: box([4, 4, 0.01], [0, 0, -0.505], 'white'),
    glass_2cm: glass({ absorption: { thickness: 0.02, attenuation: { color: ATTENUATION, distance: 0.02 } } }),
    glass_4cm: glass({ absorption: { thickness: 0.04, attenuation: { color: ATTENUATION, distance: 0.02 } } }),
    slab_2cm: box([0.3, 0.3, 0.02], [-0.2, 0, 0.01], 'glass_2cm'), slab_4cm: box([0.3, 0.3, 0.04], [0.2, 0, 0.02], 'glass_4cm'),
  });
}
function panesDoc(withPanes: boolean): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: camera(PANE_CAM.position, PANE_CAM.target, PANE_CAM.fov), sky: DARK_SKY, black: unlit([0, 0, 0]), white: unlit([1, 1, 1]),
    left: box([2, 4, 0.01], [-1, 0, -0.505], 'black'), right: box([2, 4, 0.01], [1, 0, -0.505], 'white'),
  };
  if (withPanes) for (const p of PANES) { items[p.id] = glass({ roughness: p.r, absorption: { thickness: 0 } }); items[`pane_${p.id}`] = box([0.6, 0.12, 0.002], [0, p.y, 0], p.id); }
  return sessionDoc(withPanes ? 'panes-428' : 'panes-bare-428', PANE_CAM.size, items);
}

function edgeAcross(lin: Linear, cy: number, xs: [number, number]): { mid: number; width: number } {
  const prof: number[] = [];
  for (let x = xs[0]; x < xs[1]; x++) { let s = 0; for (let y = cy - 2; y <= cy + 2; y++) s += lin.at(x, y)[1]; prof.push(s / 5); }
  const white = prof.slice(-20).reduce((a, b) => a + b, 0) / 20;
  const cross = (f: number): number => { for (let i = 1; i < prof.length; i++) if (prof[i - 1]! < f * white && prof[i]! >= f * white) return xs[0] + i - 0.5 + (f * white - prof[i - 1]!) / (prof[i]! - prof[i - 1]!); return NaN; };
  return { mid: cross(0.5), width: cross(0.9) - cross(0.1) };
}

function slabFailures(out: string, frame: ReturnType<typeof firstFrame>, tag: string): string[] {
  const lin = readLinear(out, frame.linear, SLAB_CAM.size, 'the slabs');
  const ids = readIds(out, frame, 'the slabs: ids');
  const thin = inside(ids, 'slab_2cm', 3); const thick = inside(ids, 'slab_4cm', 3);
  expect(thin.length, 'the 2 cm slab shows 3 px inside its edges').toBeGreaterThan(1000);
  expect(thick.length, 'the 4 cm slab shows 3 px inside its edges').toBeGreaterThan(1000);
  const mean = [0, 1, 2].map((c) => thin.reduce((a, [x, y]) => a + lin.at(x, y)[c]!, 0) / thin.length);
  let off = 0; let worst = '';
  for (const [x, y] of thick) for (let c = 0; c < 3; c++) {
    const ratio = lin.at(x, y)[c]! / mean[c]!; const e = Math.abs(ratio / ATTENUATION[c]! - 1);
    if (!(e <= off)) { off = e; worst = `(${x}, ${y}) channel ${c}: ${ratio.toFixed(4)}, want ${ATTENUATION[c]}`; }
  }
  console.log(`${ID}${tag}: the 2 cm slab reads ${mean.map((v) => v.toFixed(4)).join(', ')}; 4 cm ÷ 2 cm worst ${(off * 100).toFixed(2)}% off at ${worst}`);
  return off <= 0.01 ? [] : [`glass_4cm: its pixels aren't [0.5, 0.8, 1] times glass_2cm's within 1%: ${(off * 100).toFixed(2)}% off at ${worst}`];
}

function paneFailures(out: string, panes: ReturnType<typeof firstFrame>, bare: ReturnType<typeof firstFrame>, tag: string): string[] {
  const [W, H] = PANE_CAM.size;
  const lin = readLinear(out, panes.linear, PANE_CAM.size, 'the panes');
  const final = readPng(out, panes.final, 'the panes: final');
  const ids = readIds(out, panes, 'the panes: ids');
  const copyLin = readLinear(out, bare.linear, PANE_CAM.size, 'the bare edge');
  const copy: Plane = { width: W, height: H, data: new Float64Array(W * H * 3) };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) copy.data.set(copyLin.at(x, y), (y * W + x) * 3);
  const chain = mips(copy);
  const span: [number, number] = [W / 2 - 120, W / 2 + 120];
  const bareEdge = edgeAcross(copyLin, Math.floor(project(PANE_CAM, [0, BARE_Y, 0])[1]), span);
  const failures: string[] = [];
  const edges = PANES.map((pane) => {
    const e = edgeAcross(lin, Math.floor(project(PANE_CAM, [0, pane.y, 0])[1]), span);
    const level = roughLevel(PANE_CAM.size, pane.r, 1.5);
    const pixels = inside(ids, `pane_${pane.id}`, 3);
    const far = pixels.filter(([x]) => x > W / 2 + 100);
    expect(far.length, `${pane.id}: pixels on its white side, far from the edge`).toBeGreaterThan(100);
    const k = [0, 1, 2].map((c) => far.reduce((a, [x, y]) => a + lin.at(x, y)[c]!, 0) / far.reduce((a, [x, y]) => a + copyLin.at(x, y)[c]!, 0));
    let worst = 0; let at = '';
    for (const [x, y] of pixels) {
      const ref = roughRead(chain, x + 0.5, y + 0.5, level);
      const drawn = px(final, x, y);
      for (let c = 0; c < 3; c++) {
        const want = code(k[c]! * ref[c]!); const d = Math.abs(drawn[c]! - want);
        if (!(d <= worst)) { worst = d; at = `(${x}, ${y}) channel ${c}: drawn ${drawn[c]}, reference ${want}`; }
      }
    }
    console.log(`${ID}${tag}: ${pane.id}: edge at ${e.mid.toFixed(2)} px, 10–90% over ${e.width.toFixed(2)} px (bare: ${bareEdge.mid.toFixed(2)}, ${bareEdge.width.toFixed(2)}); level ${level.toFixed(2)}, nine reads ${tapSpacing(level).toFixed(2)} px apart at level ${Math.max(level - 2, 0).toFixed(2)}; worst ${worst} code values off at ${at}`);
    if (!(worst <= 2)) failures.push(`${pane.id}: off the CPU reference of the mip blur (level ${level.toFixed(2)}: nine reads ${tapSpacing(level).toFixed(2)} px apart at level ${Math.max(level - 2, 0).toFixed(2)}) by ${worst} code values at ${at}`);
    return e;
  });
  if (!(Math.abs(edges[0]!.mid - bareEdge.mid) <= 1)) failures.push(`frost_000: its edge at ${edges[0]!.mid.toFixed(2)} px isn't within 1 px of the bare edge at ${bareEdge.mid.toFixed(2)} px`);
  if (!(edges[1]!.width > edges[0]!.width)) failures.push(`frost_030: its edge (${edges[1]!.width.toFixed(2)} px) isn't wider than frost_000's (${edges[0]!.width.toFixed(2)} px)`);
  if (!(edges[2]!.width > edges[1]!.width)) failures.push(`frost_060: its edge (${edges[2]!.width.toFixed(2)} px) isn't wider than frost_030's (${edges[1]!.width.toFixed(2)} px)`);
  return failures;
}

function thicknessAndRoughness(planted?: GpuPlanted): string[] {
  const out = dir();
  const tag = planted ? ` (--planted ${planted})` : '';
  const docs = [slabsDoc(), panesDoc(true), panesDoc(false)];
  const calls = docs.map((d, i) => view3dCall(writeJson(out, `doc-${i}`, d), i === 0 ? SLAB_CAM.size : PANE_CAM.size));
  const [slabs, panes, bare] = runGpu(bin(), out, calls, planted).map((r, i) => firstFrame(r, `doc ${i}${tag}`));
  return [...slabFailures(out, slabs!, tag), ...paneFailures(out, panes!, bare!, tag)];
}

describe(`${ID} thickness and roughness through transmission`, () => {
  it(`${ID} the 4 cm slab reads [0.5, 0.8, 1] times the 2 cm slab within 1%; panes of roughness 0, 0.3 and 0.6 widen a black-to-white edge in that order, roughness 0 within 1 px of the bare edge, each within 2 code values of the CPU reference of the nine-read mip blur; planted models that ignore thickness or roughness fail, naming the material`, () => {
    requireMetal();
    const drawn = thicknessAndRoughness();
    const thickness = thicknessAndRoughness('absorption_ignores_thickness');
    const roughness = thicknessAndRoughness('transmission_ignores_roughness');
    none(drawn, 'the slabs and the panes');
    failsNaming(thickness, ['glass_4cm'], '--planted absorption_ignores_thickness');
    failsNaming(roughness, ['frost_030', 'frost_060'], '--planted transmission_ignores_roughness');
  }, 3_600_000);
});
