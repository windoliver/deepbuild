import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { encodePng, ktx2Uastc } from '../../423/helpers.ts';
import {
  DARK_SKY, PLAIN_LOOK, arr, box, isObject, material, none, obj, orthoCamera, requireMetal, sessionDoc, sha256, shown, sun, useDir, useGpu, view3dCall,
  writeJson, type JsonObject,
} from '../../428/helpers.ts';
import { AC, FIXTURE_LICENSE, ktx2PanelGlb, refusal, runGpu } from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const CAP = 64 * 1024 * 1024;
const SIDE = 2048;
const MIPPED = (SIDE * SIDE * 4) / 3;
const LOBES = [
  { ext: 'KHR_materials_clearcoat', key: 'clearcoatNormalTexture', body: { clearcoatFactor: 1 }, rgba: [128, 128, 255, 255], transfer: 'linear', format: 'bc5-rg-unorm', bytes: 1 },
  { ext: 'KHR_materials_sheen', key: 'sheenColorTexture', body: { sheenColorFactor: [1, 1, 1] }, rgba: [200, 150, 120, 255], transfer: 'srgb', format: 'bc7-rgba-unorm-srgb', bytes: 1 },
  { ext: 'KHR_materials_specular', key: 'specularColorTexture', body: { specularFactor: 1 }, rgba: [230, 210, 180, 255], transfer: 'srgb', format: 'bc7-rgba-unorm-srgb', bytes: 1 },
  { ext: 'KHR_materials_anisotropy', key: 'anisotropyTexture', body: { anisotropyStrength: 0.5 }, rgba: [255, 128, 255, 255], transfer: 'linear', format: 'bc7-rgba-unorm', bytes: 1 },
  { ext: 'KHR_materials_iridescence', key: 'iridescenceThicknessTexture', body: { iridescenceFactor: 1, iridescenceThicknessMinimum: 100, iridescenceThicknessMaximum: 400 }, rgba: [0, 160, 0, 255], transfer: 'linear', format: 'bc4-r-unorm', bytes: 0.5 },
  { ext: 'KHR_materials_volume', key: 'thicknessTexture', body: { thicknessFactor: 0.01 }, rgba: [0, 200, 0, 255], transfer: 'linear', format: 'bc4-r-unorm', bytes: 0.5 },
] as const;

function lobeGlb(): { bytes: Buffer; shas: string[] } {
  const images = LOBES.map((l) => ktx2Uastc(SIDE, l.rgba, l.transfer));
  const extensions: JsonObject = { KHR_materials_transmission: { transmissionFactor: 1 } };
  LOBES.forEach((l, i) => { extensions[l.ext] = { ...(l.body as unknown as JsonObject), [l.key]: { index: i } }; });
  const mat: JsonObject = { name: 'six_lobe_textures', pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.5 }, extensions };
  return { bytes: ktx2PanelGlb(mat, images, Object.keys(extensions)), shas: images.map((b) => sha256(b)) };
}

function capProblems(out: string): string[] {
  const lobe = lobeGlb();
  const glbSha = sha256(lobe.bytes);
  const assets: Record<string, string> = { [glbSha]: join(out, glbSha) };
  writeFileSync(assets[glbSha]!, lobe.bytes);
  const fillers = [[90, 140, 200], [200, 90, 140]].map((c) => {
    const png = encodePng(SIDE, SIDE, () => [...c, 255]);
    const sha = sha256(png);
    assets[sha] = join(out, `${sha}.png`);
    writeFileSync(assets[sha]!, png);
    return sha;
  });
  const lobeBytes = LOBES.reduce((s, l) => s + l.bytes * MIPPED, 0);
  const view = { target: [0, 0, 0] as [number, number, number], viewWidth: 6, size: [128, 128] as [number, number] };
  const doc = (n: number): JsonObject => {
    const items: Record<string, JsonObject> = {
      cam: orthoCamera(view), sky: DARK_SKY, sun: sun(Math.PI, [0, 0, 0]),
      asset: { kind: 'mesh.asset@1', params: { sha256: glbSha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
    };
    fillers.slice(0, n).forEach((sha, k) => { items[`filler_mat_${k}`] = material({ maps: { base_color: sha } }); items[`filler_${k}`] = box([1, 1, 0.01], [1.5 + 1.2 * k, 0, 0], `filler_mat_${k}`); });
    return sessionDoc(`cap-${n}`, view.size, items);
  };
  const call = (n: number): JsonObject => ({ ...view3dCall({ doc: writeJson(out, `cap-${n}`, doc(n)), look: PLAIN_LOOK, size: view.size, assets, licenses: { [glbSha]: FIXTURE_LICENSE } }), receipt: true });
  const [under, over] = runGpu(bin(), out, [call(1), call(2)]);
  const problems: string[] = [];
  const underWant = lobeBytes + 4 * MIPPED;
  const refusedUnder = refusal(under!);
  if (refusedUnder) problems.push(`the material with six 2,048 px lobe textures and one 2,048 px PNG map (${(underWant / 1e6).toFixed(1)} MB, under the ${CAP} B cap) is refused: ${refusedUnder}, ${shown(under!['decoded_bytes'] ?? null)} B`);
  else {
    const receipt = isObject(under!['receipt']) ? under!['receipt'] : {};
    const decoded = Number(receipt['decoded_bytes']);
    if (!(Math.abs(decoded - underWant) <= 0.01 * underWant)) problems.push(`the receipt counts ${shown(receipt['decoded_bytes'] ?? null)} B decoded, not ${Math.round(underWant)} B (the six lobe textures in their roles' formats, ${(lobeBytes / 1e6).toFixed(1)} MB, and one PNG map, ${((4 * MIPPED) / 1e6).toFixed(1)} MB) within 1%`);
    const maps = Array.isArray(receipt['maps']) ? arr(receipt['maps'], 'receipt.maps').map((m, i) => obj(m, `receipt.maps[${i}]`)) : [];
    LOBES.forEach((l, i) => {
      const got = maps.find((m) => m['sha256'] === lobe.shas[i]);
      if (!got || got['format'] !== l.format) problems.push(`${l.ext}/${l.key} (${lobe.shas[i]}): the receipt names ${shown(got ?? null)}, not format ${l.format}`);
    });
    console.log(`${AC[18]}: under the cap: ${decoded} B decoded, the six lobe textures counting ${Math.round(lobeBytes)} B`);
  }
  const overWant = lobeBytes + 8 * MIPPED;
  if (over!['code'] !== 'over_budget') problems.push(`the same material with two 2,048 px PNG maps (${(overWant / 1e6).toFixed(1)} MB, past the cap) is not refused over_budget: ${shown(refusal(over!) ?? over!['receipt'] ?? null)}`);
  else {
    const decoded = Number(over!['decoded_bytes']);
    if (!(Math.abs(decoded - overWant) <= 0.01 * overWant)) problems.push(`the over_budget refusal counts ${shown(over!['decoded_bytes'] ?? null)} B, not ${Math.round(overWant)} B within 1%`);
    const named = Array.isArray(over!['textures']) ? over!['textures'] : [];
    LOBES.forEach((l, i) => { if (!named.includes(lobe.shas[i]!)) problems.push(`the over_budget refusal's textures don't name ${l.ext}/${l.key} (${lobe.shas[i]}): ${shown(over!['textures'] ?? null)}`); });
  }
  return problems;
}

describe(`${AC[18]} the decoded-image cap counts lobe textures in their roles' block formats`, () => {
  it(`${AC[18]} a material with six 2,048 px lobe textures counts them in BC4, BC5 or BC7 by role and is refused only past the 64 MB cap, naming the textures`, () => {
    requireMetal();
    none(capProblems(dir()), 'the decoded-image cap');
  }, 3_600_000);
});
