import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { ktx2Uastc } from '../../423/helpers.ts';
import {
  DARK_SKY, PLAIN_LOOK, arr, failsNaming, isObject, none, obj, orthoCamera, requireMetal, sessionDoc, sha256, shown, sun, useDir, useGpu, view3dCall,
  writeJson, type JsonObject,
} from '../../428/helpers.ts';
import { AC, FIXTURE_LICENSE, importHolds, ktx2PanelGlb, probe, probeProblems, refusal, runGpu, type Planted } from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const MAPS = [
  { role: 'base color', slot: 'baseColorTexture', rgba: [200, 120, 80, 255], transfer: 'srgb', format: 'bc7-rgba-unorm-srgb' },
  { role: 'metallic-roughness', slot: 'metallicRoughnessTexture', rgba: [255, 140, 30, 255], transfer: 'linear', format: 'bc7-rgba-unorm' },
  { role: 'normal', slot: 'normalTexture', rgba: [128, 128, 255, 255], transfer: 'linear', format: 'bc5-rg-unorm' },
  { role: 'emission', slot: 'emissiveTexture', rgba: [40, 60, 90, 255], transfer: 'srgb', format: 'bc7-rgba-unorm-srgb' },
] as const;

function basisuGlb(cutImage: number | null): { bytes: Buffer; images: Buffer[] } {
  const images = MAPS.map((m, i) => {
    const full = ktx2Uastc(256, m.rgba, m.transfer);
    return i === cutImage ? full.subarray(0, full.length >> 1) : full;
  });
  const material: JsonObject = { name: 'basisu', pbrMetallicRoughness: {}, emissiveFactor: [1, 1, 1] };
  MAPS.forEach((m, i) => {
    if (m.slot === 'baseColorTexture' || m.slot === 'metallicRoughnessTexture') (material['pbrMetallicRoughness'] as JsonObject)[m.slot] = { index: i };
    else material[m.slot] = { index: i };
  });
  return { bytes: ktx2PanelGlb(material, images, []), images };
}

async function basisuProblems(out: string, planted?: Planted): Promise<string[]> {
  const whole = basisuGlb(null);
  const cut = basisuGlb(2);
  const [wholeSha, cutSha] = [sha256(whole.bytes), sha256(cut.bytes)];
  const [wholePath, cutPath] = [join(out, wholeSha), join(out, cutSha)];
  writeFileSync(wholePath, whole.bytes); writeFileSync(cutPath, cut.bytes);
  const { entries } = probe(bin(), out, { [wholeSha]: wholePath, [cutSha]: cutPath }, planted);
  const problems = [...probeProblems(entries[0]!, 'basisu.glb'), ...(await importHolds(whole.bytes, entries[0]!, { dropped: 0 })).map((h) => `asset.import: ${h}`)];
  const cutEntry = entries[1]!;
  if (cutEntry['code'] !== 'unreadable_image' || cutEntry['path'] !== '/images/2') {
    problems.push(`basisu.glb with image 2 cut short is not refused unreadable_image at /images/2: ${shown(cutEntry)}`);
  }
  const view = { target: [0, 0, 0] as [number, number, number], viewWidth: 1.4, size: [128, 128] as [number, number] };
  const doc = sessionDoc('basisu', view.size, { cam: orthoCamera(view), sky: DARK_SKY, sun: sun(Math.PI, [0, 0, 0]), asset: { kind: 'mesh.asset@1', params: { sha256: wholeSha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } } });
  const call = { ...view3dCall({ doc: writeJson(out, 'basisu', doc), look: PLAIN_LOOK, size: view.size, assets: { [wholeSha]: wholePath }, licenses: { [wholeSha]: FIXTURE_LICENSE } }), receipt: true };
  const [reply] = runGpu(bin(), out, [call], planted);
  const refused = refusal(reply!);
  if (refused) return [...problems, `basisu.glb's document is refused: ${refused}`];
  const maps = isObject(reply!['receipt']) ? arr(reply!['receipt']['maps'], 'receipt.maps').map((m, i) => obj(m, `receipt.maps[${i}]`)) : [];
  for (const [i, m] of MAPS.entries()) {
    const sha = sha256(whole.images[i]!);
    const got = maps.find((r) => r['sha256'] === sha);
    if (!got) problems.push(`basisu.glb's ${m.role} map (image ${i}, ${sha}) is not in the receipt's maps: ${shown(reply!['receipt'] ?? null)}`);
    else if (got['source'] !== 'ktx2' || got['format'] !== m.format || got['transcoded'] !== true) problems.push(`basisu.glb's ${m.role} map (image ${i}): the receipt names ${shown(got)}, not source ktx2, format ${m.format}, transcoded`);
  }
  return problems;
}

describe(`${AC[5]} a glTF requiring KHR_texture_basisu imports its UASTC maps transcoded by role`, () => {
  it(`${AC[5]} the four UASTC maps import with nothing refused, each transcoded to its role's format, and the file with one image cut short is refused naming that image`, async () => {
    requireMetal();
    none(await basisuProblems(dir()), 'basisu.glb');
  }, 3_600_000);

  it(`${AC[5]} planted basisu_unread refuses the first file with extension_required and fails, naming KHR_texture_basisu`, async () => {
    requireMetal();
    const problems = await basisuProblems(dir(), 'basisu_unread');
    failsNaming(problems.filter((p) => p.includes('extension_required')), ['KHR_texture_basisu'], 'basisu.glb under basisu_unread');
  }, 3_600_000);
});
