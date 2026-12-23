import { describe, expect, it } from 'vitest';
import { importIds } from '../423-redraft-5806-b/helpers.ts';
import {
  AC, ASSET, DARK_SKY, FURNACE_SKY, PLAIN_LOOK, SAMPLE_VIEWS, SPHERE_CAM, drawSpheres, frameAt, framesOf, furnaceBackground, furnaceOver, importOf, insideAt, khronos,
  lobeFieldProblems, none, orthoCamera, px, readIds, readLinear, readPng, requireMetal, runGpu, sampleDoc, sampleLights, sceneAsset, sessionDoc, sphereDoc, sun, useDir,
  useGpu, view3dCall, writeJson, type Drawn, type Fetched, type Ids, type JsonObject,
} from '../428/helpers.ts';
import {
  decodePng, deg, dot, gltfMaterial, hitSphere, imageBytes, lum, pixelRay, sampleReference, towardSun, traceable, worlds,
  type Image, type Ortho, type Rgb, type Texture, type V3,
} from '../428/reference.ts';
import { greenUp, onePixelOneTriangle, sphereReference } from './reference.ts';

const ID = AC[1];
const bin = useGpu();
const dir = useDir();

const UPPER_LEFT: V3 = [-30, -30, 0];
const ROUGH_ONE_STRENGTH_ZERO = 42;

interface Tally { judged: number; over: number; worst: number; at: string }
function tallyOf(pixels: { x: number; y: number; value: Rgb }[], drawnAt: (x: number, y: number) => Rgb, floor: number): Tally {
  const tally: Tally = { judged: 0, over: 0, worst: 0, at: '' };
  for (const { x, y, value } of pixels) {
    const channels = [0, 1, 2].filter((c) => value[c]! >= floor);
    if (channels.length === 0) continue;
    const drawn = drawnAt(x, y);
    const off = Math.max(...channels.map((c) => Math.abs(drawn[c]! / value[c]! - 1)));
    tally.judged++;
    if (!(off <= 0.01)) tally.over++;
    if (!(off <= tally.worst)) { tally.worst = off; tally.at = `(${x}, ${y}) reads ${drawn.map((c) => c.toPrecision(5)).join(', ')}, the reference ${value.map((c) => c.toPrecision(5)).join(', ')}`; }
  }
  return tally;
}
function tallyProblems(name: string, t: Tally, needed: number): string[] {
  console.log(`${ID}: ${name}: ${t.judged} px judged, ${t.over} over 1%, worst ${(t.worst * 100).toFixed(2)}%`);
  return [
    ...(t.judged < needed ? [`${name}: only ${t.judged} px could be judged, of the ${needed} it needs`] : []),
    ...(t.over > 0 ? [`${name}: ${t.over} of ${t.judged} px differ from the CPU reference by over 1%; worst ${(t.worst * 100).toFixed(2)}%: ${t.at}`] : []),
  ];
}

function sampleProblems(out: string, f: Fetched, name: 'SheenChair' | 'DiffuseTransmissionTest'): string[] {
  const setup = SAMPLE_VIEWS[name]; const { view } = setup;
  const g = f.gltf; const tr = traceable(g); const ids = importIds(g);
  const [reply] = runGpu(bin(), out, [view3dCall({
    doc: writeJson(out, name, sampleDoc(f, setup)), look: PLAIN_LOOK, size: view.size, targets: ['linear', 'ids'], imports: true, assets: f.assets, uris: f.uris, licenses: f.licenses,
  })]);
  const frame = frameAt(framesOf(reply!, name), 0, name);
  const linear = readLinear(out, frame.linear, view.size, `${name}: linear`); const shown = readIds(out, frame, `${name}: ids`);
  const textures = new Map<number, Texture>();
  for (const { baseTexture, normalTexture } of setup.judged.map((i) => gltfMaterial(g, i))) {
    if (baseTexture) textures.set(baseTexture.image, { image: decodePng(imageBytes(g, baseTexture.image)), srgb: true });
    if (normalTexture) textures.set(normalTexture.image, { image: greenUp(decodePng(imageBytes(g, normalTexture.image))), srgb: false });
  }
  const pixels = sampleReference(tr, { view, lights: sampleLights(g, setup), backdrop: [], backdropColor: () => [0, 0, 0], textures, judged: new Set(setup.judged) }, onePixelOneTriangle(tr, view))
    .filter((p) => p.judged && insideAt(shown, `${ASSET}#${ids.get(p.node)}`, p.x, p.y, 2));
  return [
    ...lobeFieldProblems(g, importOf(reply!, ASSET, name), name),
    ...setup.required.flatMap((material) => tallyProblems(`${name} material ${material} (${gltfMaterial(g, material).name})`, tallyOf(pixels.filter((p) => p.material === material), linear.at, 0.02), 50)),
  ];
}

function roughOneColumnProblems(final: Image, ids: Ids, pickOf: (node: number) => string): string[] {
  const problems: string[] = [];
  for (let k = 1; k <= 6; k++) {
    let compared = 0; let worst = 0; let at = '';
    for (let y = 0; y < ids.height; y++) for (let x = 0; x < ids.width; x++) {
      const above = y - 160 * k;
      if (ids.at(x, y) !== pickOf(ROUGH_ONE_STRENGTH_ZERO) || ids.at(x, above) !== pickOf(ROUGH_ONE_STRENGTH_ZERO + k)) continue;
      const a = px(final, x, y); const b = px(final, x, above);
      const off = Math.max(...[0, 1, 2].map((c) => Math.abs(a[c]! - b[c]!)));
      compared++;
      if (off > worst) { worst = off; at = `(${x}, ${y}) ${a.join('/')} against (${x}, ${above}) ${b.join('/')}`; }
    }
    const name = `AnisotropyStrengthTest material ${ROUGH_ONE_STRENGTH_ZERO + k} (roughness 1, strength ${k}/6)`;
    if (compared < 1000) problems.push(`${name}: shares only ${compared} pixels with the strength 0 sphere ${160 * k} px below it`);
    else if (worst > 1) problems.push(`${name}: differs from the strength 0 sphere by ${worst} code values, at ${at}`);
  }
  return problems;
}

function strengthTestProblems(out: string, f: Fetched): string[] {
  const g = f.gltf; const tr = traceable(g); const places = worlds(g); const ids = importIds(g);
  const pickOf = (node: number): string => `${ASSET}#${ids.get(node)}`;
  const spheres = [...new Map(tr.tris.map((t) => [t.node, t.material]))].filter(([, material]) => tr.materials.get(material)!.lobes.anisotropy);
  expect(spheres.length, 'AnisotropyStrengthTest has 49 anisotropic spheres').toBe(49);
  const views = spheres.map(([node]): Ortho => { const c = places.get(node)!; return { target: [c[0][3], c[1][3], c[2][3]], viewWidth: 0.9, size: [384, 384] }; });
  const sample = { look: PLAIN_LOOK, assets: f.assets, uris: f.uris, licenses: f.licenses };
  const grid = SAMPLE_VIEWS.AnisotropyStrengthTest;
  const [whole, ...alone] = runGpu(bin(), out, [
    view3dCall({ ...sample, doc: writeJson(out, 'grid', sampleDoc(f, grid)), size: grid.view.size, targets: ['final', 'ids'], imports: true }),
    ...views.map((view, k) => view3dCall({
      ...sample, size: view.size, targets: ['linear', 'ids'],
      doc: writeJson(out, `sphere-${k}`, sessionDoc(`sphere-${k}`, view.size, { cam: orthoCamera(view), sky: DARK_SKY, [ASSET]: sceneAsset(f.sha), sun: sun(1, UPPER_LEFT) })),
    })),
  ]);
  const gridFrame = frameAt(framesOf(whole!, 'the grid'), 0, 'the grid');
  const problems = [
    ...lobeFieldProblems(g, importOf(whole!, ASSET, 'AnisotropyStrengthTest'), 'AnisotropyStrengthTest'),
    ...roughOneColumnProblems(readPng(out, gridFrame.final, 'the grid: final'), readIds(out, gridFrame, 'the grid: ids'), pickOf),
  ];
  for (const [k, [node, material]] of spheres.entries()) {
    const view = views[k]!; const { lobes } = tr.materials.get(material)!;
    const name = `AnisotropyStrengthTest material ${material} (roughness ${lobes.roughness.toFixed(3)}, strength ${lobes.anisotropy!.strength.toFixed(3)})`;
    const frame = frameAt(framesOf(alone[k]!, name), 0, name);
    const linear = readLinear(out, frame.linear, view.size, `${name}: linear`); const shown = readIds(out, frame, `${name}: ids`);
    const pixels = sphereReference(tr, view, lobes, towardSun(UPPER_LEFT), (x, y) => insideAt(shown, pickOf(node), x, y, 2));
    const peak = pixels.reduce((most, p) => Math.max(most, ...p.value), 0);
    problems.push(...tallyProblems(name, tallyOf(pixels, linear.at, 0.05 * peak), lobes.roughness > 0 ? 150 : 0));
  }
  return problems;
}

function runsThroughMirrorPoint(d: Drawn): { along: number; across: number } {
  const [cx, cy] = [SPHERE_CAM.size[0] / 2, SPHERE_CAM.size[1] / 2];
  const half = lum(d.linear.at(cx, cy)) / 2;
  const reach = (dx: number, dy: number): number => {
    let n = 0;
    while (d.ids.at(cx + dx * (n + 1), cy + dy * (n + 1)) === 'ball' && lum(d.linear.at(cx + dx * (n + 1), cy + dy * (n + 1))) > half) n++;
    return n;
  };
  return { along: 1 + reach(1, 0) + reach(-1, 0), across: 1 + reach(0, 1) + reach(0, -1) };
}

function darkAngleProblems(d: Drawn, toward: V3, want: number): string[] {
  const y = SPHERE_CAM.size[1] / 2;
  const row: { angle: number; light: number }[] = [];
  for (let x = 0; x < SPHERE_CAM.size[0]; x++) {
    const p = hitSphere(SPHERE_CAM.position, pixelRay(SPHERE_CAM, x, y), [0, 0, 0], 1);
    if (p && insideAt(d.ids, 'ball', x, y, 1)) row.push({ angle: deg(Math.acos(Math.max(-1, Math.min(1, dot(p, toward))))), light: lum(d.linear.at(x, y)) });
  }
  row.sort((a, b) => a.angle - b.angle);
  const dark = 0.002 * Math.max(...row.map((r) => r.light));
  const first = row.findIndex((r) => r.light < dark);
  if (first <= 0) return [`${d.name}: no dark side along the centre row (${row.length} pixels)`];
  const angle = (row[first - 1]!.angle + row[first]!.angle) / 2;
  console.log(`${ID}: ${d.name} goes dark ${angle.toFixed(2)}° from its light`);
  return [
    ...(Math.abs(angle - want) <= 1 ? [] : [`${d.name}: goes dark ${angle.toFixed(2)}° from its light, not ${want}° within 1°`]),
    ...(row.slice(first).some((r) => r.light >= dark) ? [`${d.name}: lit again past ${angle.toFixed(1)}°, where it goes dark`] : []),
  ];
}

describe(`${ID} sheen, anisotropy and translucency`, () => {
  it(`${ID} SheenChair, AnisotropyStrengthTest and DiffuseTransmissionTest, fetched by hash and never committed, import their lobes and render within 1% of the CPU reference, a stretched lobe's lost light read from the round lobe the design names; the roughness 1 column equals its strength 0 sphere within 1 code value`, async () => {
    requireMetal();
    const out = dir();
    none([
      ...sampleProblems(out, await khronos('SheenChair', out), 'SheenChair'),
      ...strengthTestProblems(out, await khronos('AnisotropyStrengthTest', out)),
      ...sampleProblems(out, await khronos('DiffuseTransmissionTest', out), 'DiffuseTransmissionTest'),
    ], 'the three samples against their files and the CPU reference');
  }, 3_600_000);

  it(`${ID} at roughness 0.2 and strength 1 the highlight is at least 3 times longer along the tangent than across it; wrap 0.5 goes dark at 120° and wrap 0 at 90°, within 1°; each lobe at full strength stays at or under 1 in the white furnace`, () => {
    requireMetal();
    const white = { base_color: [1, 1, 1, 1], metallic: 0 };
    const metal = { base_color: [1, 1, 1, 1], metallic: 1, anisotropy: { strength: 1 } };
    const wrapped = (wrap: number): JsonObject => ({ ...white, roughness: 1, specular_level: 0, translucency: { kind: 'wrap', amount: 1, wrap } });
    const full: Record<string, (roughness: number) => JsonObject> = {
      sheen: (roughness) => ({ ...white, roughness, sheen: { weight: 1, color: [1, 1, 1, 1], roughness } }),
      anisotropy: (roughness) => ({ ...metal, roughness }),
      thin: (roughness) => ({ ...white, roughness, translucency: { kind: 'thin', amount: 1, color: [1, 1, 1, 1] } }),
      wrap: (roughness) => ({ ...white, roughness, translucency: { kind: 'wrap', amount: 1, wrap: 1, color: [1, 1, 1, 1] } }),
    };
    const furnace = Object.entries(full).flatMap(([lobe, at]) => [0, 0.25, 0.5, 0.75, 1].map((roughness) => {
      const name = `${lobe}_${String(roughness * 100).padStart(3, '0')}`;
      return { name, doc: sphereDoc(name, at(roughness), FURNACE_SKY, null) };
    }));
    const [brushed, wrapHalf, wrapNone, ...lobes] = drawSpheres(bin(), dir(), [
      { name: 'brushed', doc: sphereDoc('brushed', { ...metal, roughness: 0.2 }, DARK_SKY, sun(Math.PI, [0, 0, 0])) },
      { name: 'wrap_half', doc: sphereDoc('wrap_half', wrapped(0.5), DARK_SKY, sun(Math.PI, [0, 90, 0])) },
      { name: 'wrap_none', doc: sphereDoc('wrap_none', wrapped(0), DARK_SKY, sun(Math.PI, [0, 90, 0])) },
      ...furnace,
    ]);
    const { along, across } = runsThroughMirrorPoint(brushed!);
    console.log(`${ID}: the roughness 0.2, strength 1 highlight runs ${along} px along the tangent and ${across} px across it`);
    none([
      ...(across > 1 && along >= 3 * across ? [] : [`brushed: the highlight runs ${along} px along the tangent and ${across} px across it, under 3 times`]),
      ...darkAngleProblems(wrapHalf!, [1, 0, 0], 120),
      ...darkAngleProblems(wrapNone!, [1, 0, 0], 90),
      ...lobes.flatMap((d) => [...furnaceBackground(d), ...furnaceOver(d)]),
    ], 'the stretched highlight, the wrap angles and the white furnace');
  }, 3_600_000);
});
